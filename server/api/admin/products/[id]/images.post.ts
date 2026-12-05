import { logAudit } from '../../../../utils/audit'

export default defineEventHandler(async (event) => {
  const actor = await requirePermission(event, 'products.edit')
  const id = getRouterParam(event, 'id')
  const existing = await prisma.product.findUnique({
    where: { id: id || '' },
    include: { images: true },
  })
  if (!existing) throw createError({ statusCode: 404, statusMessage: 'Product not found' })

  const form = await readMultipartFormData(event)
  const files = (form || []).filter(p => p.name === 'images' && p.filename && p.type && p.data?.length)
  if (!files.length) throw createError({ statusCode: 400, statusMessage: 'No images provided' })

  // Optional colour this batch belongs to (a value of one of the product's options).
  const colorField = (form || []).find(p => p.name === 'colorValueId' && p.data?.length)
  const rawColor = colorField ? colorField.data.toString().trim() : ''
  let colorValueId: string | null = null
  if (rawColor) {
    const value = await prisma.productOptionValue.findFirst({
      where: { id: rawColor, option: { productId: existing.id } },
      select: { id: true },
    })
    if (!value) throw createError({ statusCode: 400, statusMessage: 'Invalid colour' })
    colorValueId = value.id
  }

  const saved: { path: string, sortOrder: number, isCover: boolean, colorValueId: string | null }[] = []
  const startOrder = existing.images.length
  for (const [index, file] of files.entries()) {
    const path = await saveProductImage(existing.id, file.data, file.type ?? 'image/jpeg')
    saved.push({
      path,
      sortOrder: startOrder + index,
      isCover: existing.images.length === 0 && index === 0,
      colorValueId,
    })
  }
  await prisma.productImage.createMany({ data: saved.map(s => ({ ...s, productId: existing.id })) })

  const images = await prisma.productImage.findMany({
    where: { productId: existing.id },
    orderBy: { sortOrder: 'asc' },
  })
  await logAudit({
    entityType: 'product',
    entityId: existing.id,
    entityName: `${existing.nameAr} / ${existing.nameEn}`,
    action: 'media',
    details: colorValueId ? 'غيّر صور لون' : 'غيّر الصور',
    user: actor,
  })
  return { images }
})
