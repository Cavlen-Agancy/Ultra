import type { H3Event } from 'h3'

// Simple in-memory sliding-window rate limiter (per process).
// Acceptable until Redis is introduced; each instance tracks its own counters.
const hits = new Map<string, number[]>()

// The app sits behind Nginx Proxy Manager, which overwrites X-Real-IP with the
// real peer address and APPENDS that address to X-Forwarded-For. Anything the
// client itself puts at the start of X-Forwarded-For is untrusted, so we never
// use the first entry: prefer X-Real-IP, then the LAST X-Forwarded-For entry
// (the one the proxy added), then the socket address.
export function clientIp(event: H3Event): string {
  try {
    const real = String(getRequestHeader(event, 'x-real-ip') || '').trim()
    if (real) return real
    const xff = String(getRequestHeader(event, 'x-forwarded-for') || '')
      .split(',').map(v => v.trim()).filter(Boolean)
    if (xff.length) return xff[xff.length - 1]!
    return event.node?.req?.socket?.remoteAddress || 'unknown'
  }
  catch {
    return 'unknown'
  }
}

export function rateLimit(event: H3Event, opts: { key: string, limit: number, windowSec: number }): void {
  const now = Date.now()
  const windowMs = Number(opts.windowSec) * 1000
  const mapKey = `${opts.key}:${clientIp(event)}`
  const prev = hits.get(mapKey) || []
  const fresh = prev.filter(ts => now - ts < windowMs)
  if (fresh.length >= opts.limit) {
    const retryAfter = Math.max(1, Math.ceil(((fresh[0] ?? now) + windowMs - now) / 1000))
    event.node.res.setHeader('Retry-After', String(retryAfter))
    throw createError({ statusCode: 429, statusMessage: 'Too many requests. Please try again later.' })
  }
  fresh.push(now)
  hits.set(mapKey, fresh)
  // Opportunistic cleanup to bound memory.
  if (hits.size > 5000) {
    const cutoff = now - windowMs
    for (const [k, v] of hits) {
      const kept = v.filter(ts => ts > cutoff)
      if (!kept.length) hits.delete(k)
      else hits.set(k, kept)
    }
  }
}
