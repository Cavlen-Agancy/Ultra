export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug')

  const product = await prisma.product.findFirst({
    where: {
      isActive: true,
      OR: [
        { slug: slug || '' },
        { id: slug || '' },
      ],
    },
    include: {
      categories: {
        include: {
          category: { select: { id: true, slug: true, nameAr: true, nameEn: true } },
        },
      },
      category: { select: { id: true, slug: true, nameAr: true, nameEn: true } },
      images: { orderBy: { sortOrder: 'asc' } },
      attributes: true,
      seo: true,
      video: true,
      documents: { orderBy: { sortOrder: 'asc' } },
      options: { orderBy: { sortOrder: 'asc' }, include: { values: { orderBy: { sortOrder: 'asc' } } } },
      variants: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } },
    },
  })

  if (!product || !product.isActive) {
    throw createError({ statusCode: 404, statusMessage: 'Product not found' })
  }

  const sharedCategory = Array.isArray(product.categories) && product.categories.length > 0
    ? (product.categories[0] as any).category
    : product.category
  // Internal fields (purchase cost, reorder threshold) must never reach the public API.
  const { costPrice: _cost, minStock: _min, ...publicProduct } = product
  // Variants: never expose cost; expose availability and the price (null when priced on request).
  const variants = ((publicProduct as any).variants || []).map((v: any) => ({
    id: v.id,
    sku: v.sku,
    optionValueIds: v.optionValueIds,
    price: v.priceOnRequest ? null : v.price,
    compareAtPrice: v.priceOnRequest ? null : v.compareAtPrice,
    stock: v.stock,
    priceOnRequest: v.priceOnRequest,
  }))
  const productResponse = {
    ...publicProduct,
    variants,
    category: sharedCategory,
  }

  // Force serialization hint (not optimized).
  return { product: productResponse as any }
})