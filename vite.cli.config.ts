import { defineConfig } from 'vite'

// The CLI (npx peepless report | doctor) as one self-contained Node file, apart from the
// browser client and peepless/server so it can't add to either.
export default defineConfig({
  root: import.meta.dirname,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'node18',
    minify: false,
    lib: { entry: 'src/cli.ts', formats: ['es'], fileName: () => 'cli.js' },
    rollupOptions: { external: [/^node:/], output: { banner: '#!/usr/bin/env node' } },
  },
})
