import { z } from 'zod'
import { parseBody } from '../../../../../utils/validate'

const bodySchema = z.object({
  // null / empty clears the colour so the photo is shown for every colour.
  colorValueId: z.string().trim().max(40).nullish(),
})

/** Move one product photo to a colour, or back to the general gallery. */
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'products.edit')
  const productId = getRouterParam(event, 'id') || ''
  const imageId = getRouterParam(event, 'imageId') || ''
  const body = await parseBody(event, bodySchema)

  const image = await prisma.productImage.findFirst({ where: { id: imageId, productId }, select: { id: true } })
  if (!image) throw createError({ statusCode: 404, statusMessage: 'Image not found' })

  const rawColor = body.colorValueId?.trim() || ''
  let colorValueId: string | null = null
  if (rawColor) {
    const value = await prisma.productOptionValue.findFirst({
      where: { id: rawColor, option: { productId } },
      select: { id: true },
    })
    if (!value) throw createError({ statusCode: 400, statusMessage: 'Invalid colour' })
    colorValueId = value.id
  }

  const updated = await prisma.productImage.update({ where: { id: image.id }, data: { colorValueId } })
  return { ok: true, image: { id: updated.id, colorValueId: updated.colorValueId } }
})
