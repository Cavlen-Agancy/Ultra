import { z } from 'zod'
import { COLOR_DUPLICATE_MESSAGE, colorNameTaken, colorOptions } from '../../../../../shared/colors'
import { logAudit } from '../../../../utils/audit'
import { parseBody } from '../../../../utils/validate'

const bodySchema = z.object({
  nameAr: z.string().trim().min(1).max(80),
  nameEn: z.string().trim().max(80).nullish(),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullish(),
})

/**
 * Add one colour to a product from the images step. Colours live as values of a
 * colour option, so a colour added here shows up in the options editor too.
 * Only for products sold without combinations: those add colours there.
 */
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
      options: { orderBy: { sortOrder: 'asc' }, include: { values: { orderBy: { sortOrder: 'asc' } } } },
      _count: { select: { variants: true } },
    },
  })
  if (!product) throw createError({ statusCode: 404, statusMessage: 'Product not found' })
  if (product._count.variants > 0) {
    throw createError({ statusCode: 400, statusMessage: 'المنتج ده ليه تركيبات، ضيف اللون من صفحة الخيارات' })
  }
  if (colorNameTaken(product.options, body.nameAr, body.nameEn)) {
    throw createError({ statusCode: 409, statusMessage: COLOR_DUPLICATE_MESSAGE })
  }

  const nameEn = body.nameEn?.trim() || body.nameAr
  const existingColor = colorOptions(product.options)[0]
  let optionId: string
  if (existingColor) {
    optionId = existingColor.id
    await prisma.productOptionValue.create({
      data: {
        optionId,
        valueAr: body.nameAr,
        valueEn: nameEn,
        colorHex: body.colorHex || null,
        sortOrder: existingColor.values.length,
      },
    })
  }
  else {
    const created = await prisma.productOption.create({
      data: {
        productId,
        nameAr: 'اللون',
        nameEn: 'Color',
        sortOrder: product.options.length,
        values: {
          create: [{ valueAr: body.nameAr, valueEn: nameEn, colorHex: body.colorHex || null, sortOrder: 0 }],
        },
      },
      select: { id: true },
    })
    optionId = created.id
  }

  const [option, values] = await Promise.all([
    prisma.productOption.findUnique({ where: { id: optionId }, select: { id: true, nameAr: true, nameEn: true } }),
    prisma.productOptionValue.findMany({ where: { optionId }, orderBy: { sortOrder: 'asc' } }),
  ])

  await logAudit({
    entityType: 'product',
    entityId: productId,
    entityName: `${product.nameAr} / ${product.nameEn}`,
    action: 'updated',
    details: `أضاف لون ${body.nameAr}`,
    user: actor,
  })

  return { option, values }
})
