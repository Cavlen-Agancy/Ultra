import { z } from 'zod'
import { COLOR_DUPLICATE_MESSAGE, colorNameCounts } from '../../../../../shared/colors'
import { MAX_OPTIONS, MAX_VALUES_PER_OPTION, MAX_VARIANTS, makeComboKey } from '../../../../../shared/variants'
import { logAudit } from '../../../../utils/audit'
import { parseBody } from '../../../../utils/validate'
import { syncProductFromVariants } from '../../../../utils/variants'
import { syncSimSpecs } from '../../../../utils/sim-specs'
import { isSimTypeOption } from '../../../../../shared/sim-types'

const idSchema = z.string().regex(/^[A-Za-z0-9_-]{6,40}$/)
const money = z.union([z.number(), z.string()]).nullish().transform(v => (v === '' || v === null || v === undefined ? null : Number(v)))
  .refine(v => v === null || (Number.isFinite(v) && v >= 0 && v < 100000000), 'Invalid amount')

const bodySchema = z.object({
  options: z.array(z.object({
    id: idSchema,
    nameAr: z.string().trim().min(1).max(60),
    nameEn: z.string().trim().min(1).max(60),
    values: z.array(z.object({
      id: idSchema,
      valueAr: z.string().trim().min(1).max(80),
      valueEn: z.string().trim().min(1).max(80),
      colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullish(),
    })).min(1).max(MAX_VALUES_PER_OPTION),
  })).max(MAX_OPTIONS),
  variants: z.array(z.object({
    id: idSchema,
    valueIds: z.array(idSchema).min(1).max(MAX_OPTIONS),
    sku: z.string().trim().max(60).nullish(),
    price: money,
    compareAtPrice: money,
    costPrice: money,
    stock: z.coerce.number().int().min(0).max(1000000).default(0),
    isActive: z.boolean().default(true),
    priceOnRequest: z.boolean().default(false),
  })).max(MAX_VARIANTS),
})

export default defineEventHandler(async (event) => {
  const actor = await requirePermission(event, 'products.edit')
  const productId = getRouterParam(event, 'id') || ''
  const body = await parseBody(event, bodySchema)

  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      nameAr: true,
      nameEn: true,
      options: { include: { values: true } },
    },
  })
  if (!product) throw createError({ statusCode: 404, statusMessage: 'Product not found' })

  // Structural validation: one value per option, unique combinations, known ids.
  const valueToOption = new Map<string, string>()
  const optionIds = new Set<string>()
  for (const o of body.options) {
    if (optionIds.has(o.id)) throw createError({ statusCode: 400, statusMessage: 'Duplicate option id' })
    optionIds.add(o.id)
    for (const v of o.values) {
      if (valueToOption.has(v.id)) throw createError({ statusCode: 400, statusMessage: 'Duplicate value id' })
      valueToOption.set(v.id, o.id)
    }
  }
  if (!body.options.length && body.variants.length) throw createError({ statusCode: 400, statusMessage: 'Variants need at least one option' })
  const seenCombos = new Set<string>()
  const seenIds = new Set<string>()
  for (const v of body.variants) {
    if (seenIds.has(v.id)) throw createError({ statusCode: 400, statusMessage: 'Duplicate variant id' })
    seenIds.add(v.id)
    const optionsUsed = new Set(v.valueIds.map(id => valueToOption.get(id)))
    if (optionsUsed.has(undefined) || optionsUsed.size !== v.valueIds.length || optionsUsed.size !== body.options.length) {
      throw createError({ statusCode: 400, statusMessage: 'Each variant needs exactly one value for every option' })
    }
    const key = makeComboKey(v.valueIds)
    if (seenCombos.has(key)) throw createError({ statusCode: 400, statusMessage: 'Duplicate combination' })
    seenCombos.add(key)
    if (!v.priceOnRequest && v.isActive && v.price === null) {
      throw createError({ statusCode: 400, statusMessage: 'Active variants need a price or "price on request"' })
    }
    if (v.price !== null && v.compareAtPrice !== null && v.compareAtPrice <= v.price) {
      throw createError({ statusCode: 400, statusMessage: 'Compare-at price must be greater than price' })
    }
  }

  // A colour is added once. Compare against what is stored so a product that
  // already carries the same colour name (older data) can still be saved.
  const storedCounts = colorNameCounts(product.options)
  for (const [name, count] of colorNameCounts(body.options)) {
    if (count > (storedCounts.get(name) || 0)) {
      throw createError({ statusCode: 409, statusMessage: COLOR_DUPLICATE_MESSAGE })
    }
  }

  // New ids are client generated: refuse ones that belong to another product.
  const [foreignOpt, foreignVal, foreignVar] = await Promise.all([
    prisma.productOption.findMany({ where: { id: { in: [...optionIds] }, NOT: { productId } }, select: { id: true } }),
    prisma.productOptionValue.findMany({ where: { id: { in: [...valueToOption.keys()] }, option: { NOT: { productId } } }, select: { id: true } }),
    prisma.productVariant.findMany({ where: { id: { in: [...seenIds] }, NOT: { productId } }, select: { id: true } }),
  ])
  if (foreignOpt.length || foreignVal.length || foreignVar.length) throw createError({ statusCode: 400, statusMessage: 'Invalid ids' })

  await prisma.$transaction(async (tx) => {
    // Remove what is gone (variants first, then values, then options).
    await tx.productVariant.deleteMany({ where: { productId, id: { notIn: [...seenIds] } } })
    await tx.productOptionValue.deleteMany({ where: { option: { productId }, id: { notIn: [...valueToOption.keys()] } } })
    await tx.productOption.deleteMany({ where: { productId, id: { notIn: [...optionIds] } } })
    let oi = 0
    for (const o of body.options) {
      await tx.productOption.upsert({
        where: { id: o.id },
        update: { nameAr: o.nameAr, nameEn: o.nameEn, sortOrder: oi },
        create: { id: o.id, productId, nameAr: o.nameAr, nameEn: o.nameEn, sortOrder: oi },
      })
      let vi = 0
      for (const v of o.values) {
        await tx.productOptionValue.upsert({
          where: { id: v.id },
          update: { valueAr: v.valueAr, valueEn: v.valueEn, colorHex: v.colorHex || null, sortOrder: vi },
          create: { id: v.id, optionId: o.id, valueAr: v.valueAr, valueEn: v.valueEn, colorHex: v.colorHex || null, sortOrder: vi },
        })
        vi++
      }
      oi++
    }
    // Combination keys change when values are edited: clear them first to avoid unique clashes mid-update.
    let si = 0
    for (const v of body.variants) {
      const data = {
        sku: v.sku || null,
        comboKey: makeComboKey(v.valueIds),
        optionValueIds: v.valueIds,
        price: v.priceOnRequest ? null : v.price,
        compareAtPrice: v.priceOnRequest ? null : v.compareAtPrice,
        costPrice: v.costPrice,
        stock: v.stock,
        isActive: v.isActive,
        priceOnRequest: v.priceOnRequest,
        sortOrder: si++,
      }
      await tx.productVariant.upsert({
        where: { id: v.id },
        update: data,
        create: { id: v.id, productId, ...data },
      })
    }
    await syncProductFromVariants(tx, productId)
    // Storefront filters read specs, so mirror the SIM type option into them.
    await syncSimSpecs(tx, productId, product.options.some(o => isSimTypeOption(o)))
  }, { timeout: 30000 })

  await logAudit({
    entityType: 'product',
    entityId: productId,
    entityName: `${product.nameAr} / ${product.nameEn}`,
    action: 'updated',
    details: `عدّل الخيارات والتركيبات (${body.variants.length})`,
    user: actor,
  })
  return { ok: true, variantCount: body.variants.length }
})
