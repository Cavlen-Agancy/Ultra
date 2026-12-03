import { z } from 'zod'
import { syncProductFromVariants } from '../../../../utils/variants'
import { orderStatusSchema, parseBody, refundReasonSchema } from '../../../../utils/validate'

const orderStatusUpdateSchema = z.object({
  status: orderStatusSchema.shape.status,
  refundReason: refundReasonSchema.nullish(),
})

export default defineEventHandler(async (event) => {
  const actor = await requirePermission(event, 'orders.manage')
  const id = getRouterParam(event, 'id')
  const { status, refundReason } = await parseBody(event, orderStatusUpdateSchema)

  const existing = await prisma.order.findUnique({
    where: { id: id || '' },
    include: { items: { select: { productId: true, variantId: true, quantity: true, productNameSnapshot: true } } },
  })
  if (!existing) throw createError({ statusCode: 404, statusMessage: 'Order not found' })

  // A refund is only meaningful with a reason code.
  if (status === 'Refunded' && !refundReason) {
    throw createError({ statusCode: 400, message: 'refundReason is required when marking an order as Refunded' })
  }

  if (existing.status === status) return { order: existing, stockDeducted: existing.stockDeducted }

  // First-time transition to Delivered deducts item quantities from product stock.
  const shouldDeduct = status === 'Delivered' && existing.status !== 'Delivered' && !existing.stockDeducted

  // Cancelling or refunding an order whose stock was already deducted puts it back.
  const shouldRestock = (status === 'Cancelled' || status === 'Refunded') && existing.stockDeducted

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.order.update({
      where: { id: existing.id },
      // NOTE: `refundReason` requires the pending migration (Order.refundReason column).
      // Do not mark orders Refunded until the migration is applied.
      data: {
        status,
        ...(shouldDeduct ? { stockDeducted: true } : {}),
        ...(shouldRestock ? { stockDeducted: false } : {}),
        ...(status === 'Refunded' ? { refundReason } : {}),
        ...(existing.status === 'Refunded' && status !== 'Refunded' ? { refundReason: null } : {}),
      },
    })
    await tx.orderStatusHistory.create({
      data: {
        orderId: existing.id,
        status,
        changedByUserId: actor.userId,
      },
    })
    if (shouldRestock) {
      for (const item of existing.items) {
        if (!item.productId) continue
        if (item.variantId) {
          await tx.productVariant.updateMany({ where: { id: item.variantId }, data: { stock: { increment: item.quantity } } })
          await syncProductFromVariants(tx, item.productId)
        }
        else {
          await tx.product.updateMany({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          })
        }
        await tx.stockMovement.create({
          data: {
            productId: item.productId,
            quantity: item.quantity,
            costPrice: null,
            reason: 'return',
            userId: actor.userId,
            userName: actor.name,
          },
        })
      }
    }
    if (shouldDeduct) {
      for (const item of existing.items) {
        if (!item.productId) continue
        const prod = await tx.product.findUnique({
          where: { id: item.productId },
          select: { costPrice: true },
        })
        if (item.variantId) {
          await tx.productVariant.updateMany({ where: { id: item.variantId }, data: { stock: { decrement: item.quantity } } })
          await tx.$executeRaw`UPDATE "ProductVariant" SET stock = 0 WHERE stock < 0 AND id = ${item.variantId}`
          await syncProductFromVariants(tx, item.productId)
        }
        else {
          await tx.product.updateMany({
            where: { id: item.productId },
            data: { stock: { decrement: item.quantity } },
          })
        }
        await tx.stockMovement.create({
          data: {
            productId: item.productId,
            quantity: -item.quantity,
            costPrice: prod?.costPrice ?? null,
            reason: 'delivery',
            userId: actor.userId,
            userName: actor.name,
          },
        })
      }
      // Clamp any negative stock back to zero (oversell protection for display).
      await tx.$executeRaw`UPDATE "Product" SET stock = 0 WHERE stock < 0 AND id IN (SELECT "productId" FROM "OrderItem" WHERE "orderId" = ${existing.id})`
    }
    return updated
  })

  return { order: result, stockDeducted: shouldRestock ? false : (shouldDeduct || existing.stockDeducted) }
})
