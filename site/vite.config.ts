import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { BASE, pageInputs, pages, SITE } from './build/pages.ts'

// vite preview serves the production headers from vercel.json, so the CSP is checked locally too.
const vercel = JSON.parse(readFileSync(resolve(SITE, 'vercel.json'), 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] }
const headers = Object.fromEntries(vercel.headers.find((h) => h.source === '/(.*)')!.headers.map((h) => [h.key, h.value]))

export default defineConfig({
  root: resolve(SITE, 'pages'),
  base: BASE,
  publicDir: resolve(SITE, 'public'),
  plugins: [pages()],
  build: {
    // Files live at /tools/peepless/ on the site's own domain too, so the portfolio can proxy the path as is.
    outDir: resolve(SITE, 'dist/tools/peepless'),
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: { input: pageInputs() },
  },
  server: { fs: { allow: [resolve(SITE, '..')] } },
  preview: { headers },
})
