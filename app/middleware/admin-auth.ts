// Re-verify the session on client navigation at most once a minute instead of on
// every navigation: each re-check is a full API round trip and it blocks the
// page's own data requests behind it.
const SESSION_RECHECK_MS = 60_000
let lastVerifiedAt = 0

export default defineNuxtRouteMiddleware(async (to) => {
  const localePath = useLocalePath()
  const { data, error, refresh } = await useAdminSession()

  if (import.meta.client && Date.now() - lastVerifiedAt > SESSION_RECHECK_MS) {
    await refresh()
    lastVerifiedAt = Date.now()
  }

  if (error.value || !data.value?.user) {
    return navigateTo(localePath('/admin/login'))
  }

  // Route-level permission gate: pages declare the exact permission they need
  // via `definePageMeta({ requiredPermission: 'products.create' })`.
  // This is defense-in-depth alongside button visibility + API enforcement.
  const required = to.meta.requiredPermission as string | string[] | undefined
  if (required) {
    const needed = Array.isArray(required) ? required : [required]
    const perms = data.value.user.permissions || []
    const isSuper = data.value.user.isSuper
    if (!isSuper && !needed.some(p => perms.includes(p))) {
      return navigateTo(localePath('/admin'))
    }
  }
})
