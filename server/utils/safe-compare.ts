import { timingSafeEqual } from 'node:crypto'

/** Constant-time string comparison (different lengths return false). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  if (x.length !== y.length) return false
  return timingSafeEqual(x, y)
}
