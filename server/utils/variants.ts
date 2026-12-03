import type { Prisma } from '@prisma/client'

/**
 * Keep Product.price / stock / hasVariants in sync with its variants so lists,
 * filters and sorting keep working without knowing about variants.
 * price = lowest active fixed price ("from" price); stock = total active stock.
 */
export async function syncProductFromVariants(tx: Prisma.TransactionClient, productId: string) {
  const [optionCount, variants] = await Promise.all([
    tx.productOption.count({ where: { productId } }),
    tx.productVariant.findMany({ where: { productId }, select: { price: true, compareAtPrice: true, costPrice: true, stock: true, isActive: true, priceOnRequest: true } }),
  ])
  const hasVariants = optionCount > 0 && variants.length > 0
  if (!hasVariants) {
    await tx.product.update({ where: { id: productId }, data: { hasVariants: false } })
    return
  }
  const active = variants.filter(v => v.isActive)
  const priced = active.filter(v => !v.priceOnRequest && v.price !== null)
  const cheapest = priced.sort((a, b) => Number(a.price) - Number(b.price))[0]
  const stock = active.reduce((sum, v) => sum + (v.priceOnRequest ? 0 : v.stock), 0)
  await tx.product.update({
    where: { id: productId },
    data: {
      hasVariants: true,
      price: cheapest ? cheapest.price! : 0,
      compareAtPrice: cheapest?.compareAtPrice ?? null,
      costPrice: cheapest?.costPrice ?? null,
      stock,
    },
  })
}
