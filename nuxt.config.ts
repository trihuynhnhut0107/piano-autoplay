// https://nuxt.com/docs/api/configuration/nuxt-config
// SPA: the app is all Web Audio + DOM (Tone.js, drag & drop), nothing to server-render.
// The server side is only the /api/fetch proxy.
export default defineNuxtConfig({
  modules: ['@nuxt/fonts', '@nuxt/icon/module', '@nuxtjs/i18n'],
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  ssr: false,
  css: ['~/assets/main.css'],
  // Lyrics are Vietnamese: the font must ship the vietnamese subset.
  fonts: {
    defaults: { weights: [400, 500, 600, 700], subsets: ['latin', 'latin-ext', 'vietnamese'] },
  },
  // the piano samples never change
  routeRules: {
    '/salamander/**': { headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } },
  },
  icon: { serverBundle: 'local' },
  // English + Vietnamese UI. No URL routes in this app, so no locale prefixes; the browser language
  // picks the first locale and the switcher's choice is kept in a cookie.
  i18n: {
    strategy: 'no_prefix',
    defaultLocale: 'en',
    locales: [
      { code: 'en', language: 'en-US', name: 'English', file: 'en.json' },
      { code: 'vi', language: 'vi-VN', name: 'Tiếng Việt', file: 'vi.json' },
    ],
    detectBrowserLanguage: { useCookie: true, cookieKey: 'i18n_locale', fallbackLocale: 'en' },
  },
  app: {
    head: {
      title: 'Piano Autoplay',
      meta: [{ name: 'color-scheme', content: 'dark light' }],
    },
  },
});
