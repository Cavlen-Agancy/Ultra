import { createReadStream, promises as fs } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, join } from 'node:path'
import sharp from 'sharp'
import { getSessionUser } from '../../utils/auth'
import { resolveUploadPath, storageRoot } from '../../utils/storage'

const MIME: Record<string, string> = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.png': 'image/png',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
}

// Existing uploads (hero, banners, logo) were stored uncompressed. Serve a
// cached WebP copy to browsers that accept it, generated on first request into
// storage/.cache. The original files and the database are never touched.
const OPTIMIZABLE = new Set(['.jpg', '.jpeg', '.jfif', '.png'])
const MIN_OPTIMIZE_BYTES = 60 * 1024

async function optimizedCopy(full: string, size: number, mtimeMs: number): Promise<{ path: string, size: number } | null> {
  try {
    const dir = join(storageRoot(), '.cache')
    const key = createHash('sha1').update(`${full}:${size}:${mtimeMs}`).digest('hex')
    const target = join(dir, `${key}.webp`)
    try {
      const st = await fs.stat(target)
      return st.size > 0 ? { path: target, size: st.size } : null
    }
    catch { /* not generated yet */ }
    const buffer = await sharp(full).rotate().resize({ width: 1920, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer()
    if (buffer.length >= size) {
      // Not smaller: remember that with an empty marker file.
      await fs.mkdir(dir, { recursive: true })
      await fs.writeFile(target, '')
      return null
    }
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(target, buffer)
    return { path: target, size: buffer.length }
  }
  catch {
    return null
  }
}

export default defineEventHandler(async (event) => {
  const parts = (getRouterParam(event, 'path') || '').split('/').filter(Boolean)
  if (parts.includes('..') || parts.includes('.')) throw createError({ statusCode: 400, statusMessage: 'Invalid path' })

  const full = resolveUploadPath(parts)
  if (!full) throw createError({ statusCode: 400, statusMessage: 'Invalid path' })
  try {
    const stat = await fs.stat(full)
    if (!stat.isFile()) throw new Error('not a file')
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }

  // Inactive product media stays admin-only.
  const productId = parts[0] === 'products' ? parts[1] : null
  if (productId) {
    try {
      const product = await prisma.product.findUnique({
        where: { id: productId },
        select: { isActive: true },
      })
      const active = product?.isActive ?? false

      let isAdmin = false
      try {
        const user = await getSessionUser(event)
        isAdmin = !!user && (user.isSuper || user.permissions.includes('products.view'))
      } catch {
        isAdmin = false
      }

      if (!active && !isAdmin) throw createError({ statusCode: 404, statusMessage: 'Not found' })
    } catch (error: any) {
      if (error?.statusCode) throw error
      // Fail closed: if the product lookup failed, do not serve product media.
      throw createError({ statusCode: 404, statusMessage: 'Not found' })
    }
  }

  let ext = full.slice(full.lastIndexOf('.')).toLowerCase()
  let servePath = full
  let serveSize = (await fs.stat(full)).size
  const st = await fs.stat(full)

  const accept = String(getRequestHeader(event, 'accept') || '')
  if (OPTIMIZABLE.has(ext) && st.size > MIN_OPTIMIZE_BYTES && accept.includes('image/webp') && !basename(full).startsWith('favicon-')) {
    const opt = await optimizedCopy(full, st.size, st.mtimeMs)
    if (opt) {
      servePath = opt.path
      serveSize = opt.size
      ext = '.webp'
    }
    setHeader(event, 'vary', 'Accept')
  }

  setHeader(event, 'content-type', MIME[ext] || 'application/octet-stream')
  // File names carry a timestamp or UUID, so a given URL never changes content.
  setHeader(event, 'cache-control', 'public, max-age=2592000, immutable')
  setHeader(event, 'x-content-type-options', 'nosniff')
  setHeader(event, 'accept-ranges', 'bytes')

  // Byte ranges, so video can seek.
  const range = String(getRequestHeader(event, 'range') || '')
  const m = /^bytes=(\d*)-(\d*)$/.exec(range)
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : serveSize - Number(m[2])
    let end = m[1] && m[2] ? Number(m[2]) : serveSize - 1
    start = Math.max(0, start)
    end = Math.min(serveSize - 1, end)
    if (start > end || start >= serveSize) {
      setResponseStatus(event, 416)
      setHeader(event, 'content-range', `bytes */${serveSize}`)
      return ''
    }
    setResponseStatus(event, 206)
    setHeader(event, 'content-range', `bytes ${start}-${end}/${serveSize}`)
    setHeader(event, 'content-length', end - start + 1)
    return sendStream(event, createReadStream(servePath, { start, end }))
  }

  setHeader(event, 'content-length', serveSize)
  return sendStream(event, createReadStream(servePath))
})
