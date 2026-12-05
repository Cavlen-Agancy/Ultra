import type { Prisma } from '@prisma/client'
import { isSimTypeKey, isSimTypeOption, simSpecRows } from '../../shared/sim-types'

/**
 * Keep the "SIM type" spec rows (what the storefront filters read) in step with the
 * product's SIM type option. Only touches SIM type rows, and only for a product that
 * has the SIM type option (or just removed it, `hadOption`). Everything else is left alone.
 */
export async function syncSimSpecs(tx: Prisma.TransactionClient, productId: string, hadOption = false) {
  const [options, variants] = await Promise.all([
    tx.productOption.findMany({ where: { productId }, include: { values: { orderBy: { sortOrder: 'asc' } } } }),
    tx.productVariant.findMany({ where: { productId }, select: { optionValueIds: true, isActive: true } }),
  ])
  const sim = options.find(o => isSimTypeOption(o))
  if (!sim && !hadOption) return
  const existing = await tx.productAttribute.findMany({ where: { productId }, select: { id: true, keyAr: true, keyEn: true } })
  const old = existing.filter(a => isSimTypeKey(a)).map(a => a.id)
  if (old.length) await tx.productAttribute.deleteMany({ where: { id: { in: old } } })
  if (!sim) return
  // Only SIM types that can actually be bought (an active combination uses them).
  const used = new Set(variants.filter(v => v.isActive).flatMap(v => v.optionValueIds))
  const values = variants.length ? sim.values.filter(v => used.has(v.id)) : sim.values
  const rows = simSpecRows(values)
  if (rows.length) await tx.productAttribute.createMany({ data: rows.map(r => ({ ...r, productId })) })
}
