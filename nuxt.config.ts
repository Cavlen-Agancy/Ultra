// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  nitro: {
    // Pre-compress static assets (gzip + brotli) at build time; served with Content-Encoding.
    compressPublicAssets: { gzip: true, brotli: true },
  },

  routeRules: {
    '/**': {
      headers: {
        'x-content-type-options': 'nosniff',
        'x-frame-options': 'SAMEORIGIN',
        'referrer-policy': 'strict-origin-when-cross-origin',
        'strict-transport-security': 'max-age=31536000',
        'content-security-policy': "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
        'permissions-policy': 'camera=(), microphone=(), geolocation=()',
      },
    },
    '/banner1.jpeg': { headers: { 'cache-control': 'public, max-age=604800' } },
    '/logo.png': { headers: { 'cache-control': 'public, max-age=604800' } },
  },

  vite: {
    server: {
      // Allow Cloudflare Quick Tunnel hostnames in dev (public demo URLs).
      // Vite blocks unknown Host headers by default; this wildcard covers
      // all *.trycloudflare.com tunnels. Dev-server only.
      allowedHosts: ['.trycloudflare.com'],
    },
  },

  css: ['~/assets/css/main.css'],

  runtimeConfig: {
    // Server-only. Min 32 chars; enforced in server/utils/auth.ts.
    sessionPassword: '',
    public: {
      // Firebase web config (public keys only). Overridden by
      // NUXT_PUBLIC_FIREBASE_* env vars. Empty = push disabled (graceful).
      firebaseApiKey: '',
      firebaseAuthDomain: '',
      firebaseMessagingSenderId: '',
      firebaseAppId: '',
      firebaseVapidKey: '',
      // Canonical public site URL (e.g. https://ultra.example.com).
      // Used for Meta domain verification display + CAPI event_source_url.
      siteUrl: 'https://ultra.2.24.50.216.sslip.io',
    },
  },

  modules: [
    '@nuxtjs/tailwindcss',
    '@nuxtjs/color-mode',
    '@nuxtjs/i18n',
    '@pinia/nuxt',
    '@pinia-plugin-persistedstate/nuxt',
  ],

  colorMode: {
    classSuffix: '',
    // الدليل: الفاتح 60% → الافتراضي light، والداكن متاح بالتبديل.
    preference: 'light',
    fallback: 'light',
    storageKey: 'ultra-color-mode',
  },

  i18n: {
    vueI18n: './i18n.config.ts',
    locales: [
      { code: 'ar', language: 'ar-SA', name: 'العربية', dir: 'rtl' },
      { code: 'en', language: 'en-US', name: 'English', dir: 'ltr' },
    ],
    defaultLocale: 'ar',
    baseUrl: process.env.NUXT_PUBLIC_SITE_URL || 'https://ultra.2.24.50.216.sslip.io',
    strategy: 'prefix_except_default',
    // The storefront always opens in Arabic; no automatic browser-language redirect.
    detectBrowserLanguage: false,
  },
})
