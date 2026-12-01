/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

// `loadEnv` is required: Vite exposes `.env*` values to the app via
// `import.meta.env`, but NOT to this config file via `process.env`.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.VITE_ERP_URL || 'http://localhost:8000'

  // In development ERPNext is reached through this proxy so the browser sees
  // same-origin requests and Frappe's `sid` session cookie sticks
  // (SameSite=Lax + HttpOnly make a cross-origin cookie impossible).
  // `cookieDomainRewrite: ''` strips any upstream `Domain=` so the cookie
  // binds to localhost. In production the Cloudflare Pages Functions under
  // ./functions do exactly the same job.
  const rule = { target, changeOrigin: true, cookieDomainRewrite: '', secure: true }

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: 5175,
      proxy: {
        '/api': rule,
        '/files': rule, // public attachments + user avatars
        '/private': rule, // session-gated attachments
        // '/assets' is deliberately NOT proxied: it is Vite's own namespace.
      },
    },
    build: {
      sourcemap: false,
      chunkSizeWarningLimit: 1500,
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      css: false,
      include: ['src/**/*.{test,spec}.{ts,tsx}'],
    },
  }
})
