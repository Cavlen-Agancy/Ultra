import { randomBytes } from 'node:crypto'
import { normalizeCurrency } from '../../../shared/currency'
import { clientIp } from '../../utils/rate-limit'
import { normalizePhone, orderCreateSchema, parseBody } from '../../utils/validate'

export default defineEventHandler(async (event) => {
  // Rate limited by server/middleware/rate-limit.ts (10 req/min).
  const body = await parseBody(event, orderCreateSchema)
  if (!body.customer || !body.items || !Array.isArray(body.items) || !body.items.length) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid order payload' })
  }

  const { name, phone, governorate, address, email } = body.customer
  if (!name || !phone || !governorate) {
    throw createError({ statusCode: 400, statusMessage: 'Name, phone, and governorate are required' })
  }
  const unifiedPhone = normalizePhone(phone)

  const paymentMethod = body.paymentMethod === 'ONLINE' ? 'ONLINE' : 'COD'

  const settings = await prisma.siteSettings.findFirst()
  const currency = normalizeCurrency(settings?.defaultCurrency)
  if (paymentMethod === 'COD' && !settings?.paymentCodEnabled) {
    throw createError({ statusCode: 400, statusMessage: 'COD payment is disabled' })
  }
  if (paymentMethod === 'ONLINE' && !settings?.paymentOnlineEnabled) {
    throw createError({ statusCode: 400, statusMessage: 'Online payment is disabled' })
  }

  const productIds = [...new Set(body.items.map((i: any) => String(i.productId)))]
  const dbProducts = await prisma.product.findMany({
    where: { id: { in: productIds }, isActive: true },
    select: {
      id: true,
      price: true,
      nameEn: true,
      costPrice: true,
      stock: true,
    },
  })
  
  if (dbProducts.length !== productIds.length) {
    throw createError({ statusCode: 400, statusMessage: 'One or more products are inactive or unavailable' })
  }

  const productMap = new Map(dbProducts.map(p => [p.id, p]))

  // Stock check. Stock is only deducted when an order is Delivered, so
  // quantities in open orders (not yet delivered) are already promised.
  const wanted = new Map<string, number>()
  for (const item of body.items) {
    wanted.set(String(item.productId), (wanted.get(String(item.productId)) || 0) + Number(item.quantity))
  }
  const reserved = await prisma.orderItem.groupBy({
    by: ['productId'],
    where: {
      productId: { in: productIds },
      order: { status: { in: ['Pending', 'Processing', 'Shipped'] }, stockDeducted: false },
    },
    _sum: { quantity: true },
  })
  const reservedMap = new Map(reserved.map(r => [r.productId as string, r._sum.quantity || 0]))
  for (const [pid, qty] of wanted) {
    const p = productMap.get(pid)!
    const available = Math.max(0, p.stock - (reservedMap.get(pid) || 0))
    if (qty > available) {
      throw createError({
        statusCode: 409,
        statusMessage: available > 0
          ? `Only ${available} left in stock for ${p.nameEn}`
          : `${p.nameEn} is out of stock`,
      })
    }
  }

  let totalAmount = 0
  const orderItems = []

  for (const item of body.items) {
    const pId = String(item.productId)
    const qty = Number(item.quantity)
    if (!Number.isFinite(qty) || qty <= 0) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid quantity' })
    }
    const dbP = productMap.get(pId)!
    const subtotal = Number(dbP.price) * qty
    totalAmount += subtotal
    orderItems.push({
      productId: dbP.id,
      productNameSnapshot: dbP.nameEn,
      productPriceSnapshot: dbP.price,
      productCostSnapshot: (dbP as any).costPrice ?? null,
      quantity: qty,
      subtotal,
    })
  }

  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const randomStr = randomBytes(3).toString('hex').toUpperCase()
  const orderNumber = `UL-${dateStr}-${randomStr}`

  const order = await prisma.order.create({
    data: {
      orderNumber,
      customerName: String(name).trim(),
      customerPhone: unifiedPhone,
      customerEmail: email ? String(email).trim() : null,
      customerAddress: address ? String(address).trim() : null,
      customerGovernorat: String(governorate).trim(),
      totalAmount,
      paymentMethod,
      // Payment state is persisted at creation, independently of provider
      // responses. Operational order status stays "Pending".
      paymentStatus: paymentMethod === 'ONLINE' ? 'pending' : 'not_applicable',
      items: { create: orderItems },
      statusHistory: { create: [{ status: 'Pending' }] },
    },
  })

  await notifyAdmins({
    type: 'new_order',
    relatedEntityId: order.id,
    url: `/admin/orders/${order.id}`,
    titleEn: `New order ${orderNumber}`,
    titleAr: `طلب جديد ${orderNumber}`,
    bodyEn: `${order.customerName} · ${totalAmount} ${currency} · ${paymentMethod}`,
    bodyAr: `${order.customerName} · ${totalAmount} ${currency} · ${paymentMethod}`,
  })

  // Online orders send Purchase only once payment is confirmed (see confirmPayment).
  if (paymentMethod !== 'ONLINE') await sendMetaCapiEvent({
    eventName: 'Purchase',
    eventId: orderNumber,
    email: order.customerEmail,
    phone: order.customerPhone,
    clientIp: clientIp(event),
    clientUa: getRequestHeader(event, 'user-agent') || undefined,
    value: totalAmount,
    currency,
  })

  // Auto-generate invoice for the new order (best-effort, never fails checkout).
  try {
    const { createInvoiceFromOrder } = await import('../../utils/invoices')
    await createInvoiceFromOrder(order.id)
  }
  catch (err) {
    console.error('[order invoice creation error]', err)
  }

  // Issue a short-lived access token for this order's confirmation/PII reads.
  const { issueAccessToken } = await import('../../utils/access-tokens')
  const accessToken = await issueAccessToken('order', order.id)

  // ONLINE payment: create the gateway charge server-side. Do not silently
  // fall back to COD; charge creation failures must surface to checkout.
  if (paymentMethod === 'ONLINE') {
    const { createOnlinePaymentUrl } = await import('../../utils/payments')
    const paymentUrl = await createOnlinePaymentUrl({
      id: order.id,
      orderNumber,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      customerEmail: order.customerEmail,
      totalAmount,
      accessToken,
    })
    return { orderNumber, totalAmount, accessToken, paymentUrl }
  }

  return { orderNumber, totalAmount, accessToken }
})
