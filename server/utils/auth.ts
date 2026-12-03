import type { H3Event } from 'h3'
import { ALL_PERMISSIONS } from '../../shared/permissions'

export interface SessionUser {
  userId: string
  email: string
  name: string
  isSuper: boolean
  permissions: string[]
}

function isHttpsRequest(event: H3Event): boolean {
  const proto = getRequestHeader(event, 'x-forwarded-proto')
  if (proto) {
    return proto.split(',')[0].trim().toLowerCase() === 'https'
  }
  const req = event.node?.req
  return Boolean(
    (req?.socket as any)?.encrypted ||
    (req?.connection as any)?.encrypted ||
    req?.headers?.['x-forwarded-ssl'] === 'on'
  )
}

const SESSION_REMEMBER_SECONDS = 60 * 60 * 24 * 30 // "Remember me": 30 days
const SESSION_DEFAULT_SECONDS = 60 * 60 * 24 // without it: browser-session cookie, hard cap 24h

function sessionConfig(event: H3Event, remember = false) {
  const config = useRuntimeConfig(event)
  const password = config.sessionPassword as string | undefined
  if (!password || password.length < 32) {
    throw createError({ statusCode: 500, statusMessage: 'Session misconfigured' })
  }
  const isHttps = isHttpsRequest(event)
  return {
    name: 'ultra_admin_session',
    password,
    // Seal/read TTL is the longest allowed lifetime; the 24h cap for sessions
    // without "remember me" is enforced in getSessionUser from loginAt.
    maxAge: SESSION_REMEMBER_SECONDS,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production' && isHttps,
      sameSite: 'lax' as const,
      // "Remember me": persistent cookie. Otherwise a browser-session cookie (no expiry).
      maxAge: remember ? SESSION_REMEMBER_SECONDS : undefined,
      expires: remember ? new Date(Date.now() + SESSION_REMEMBER_SECONDS * 1000) : undefined,
      path: '/',
    },
  }
}

export async function getSessionUser(event: H3Event): Promise<SessionUser | null> {
  const session = await useSession<SessionUser>(event, sessionConfig(event))
  if (!session.data.userId) return null
  // Sessions created without "remember me" last at most 24h (older sessions have no loginAt and are left alone).
  const d = session.data as Record<string, unknown>
  if (d.remember === false && typeof d.loginAt === 'number' && Date.now() - d.loginAt > SESSION_DEFAULT_SECONDS * 1000) {
    await clearSession(event, sessionConfig(event))
    return null
  }
  // Re-validate against DB on every authenticated request: deactivated users
  // lose access immediately even before their cookie expires.
  const user = await prisma.adminUser.findUnique({
    where: { id: session.data.userId },
    include: { permissions: true },
  })
  if (!user || !user.isActive) {
    await clearSession(event, sessionConfig(event))
    return null
  }
  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    isSuper: user.isSuper,
    permissions: user.isSuper
      ? [...ALL_PERMISSIONS]
      : user.permissions.map(p => p.permission),
  }
}

export async function requireAuth(event: H3Event): Promise<SessionUser> {
  const user = await getSessionUser(event)
  if (!user) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
  return user
}

export async function requirePermission(event: H3Event, permission: string): Promise<SessionUser> {
  const user = await requireAuth(event)
  if (!user.permissions.includes(permission)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }
  return user
}

export async function createSession(event: H3Event, user: SessionUser, remember = false): Promise<void> {
  const session = await useSession<SessionUser>(event, sessionConfig(event, remember))
  await session.update({ ...user, remember, loginAt: Date.now() } as any)
}

export async function destroySession(event: H3Event): Promise<void> {
  await clearSession(event, sessionConfig(event))
}
