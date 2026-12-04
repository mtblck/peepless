import { defineConfig } from 'vite'

// The drop-in script (src/auto.ts) as one minified file, for static sites.
export default defineConfig({
  root: import.meta.dirname,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'es2020',
    lib: { entry: 'src/auto.ts', formats: ['iife'], name: 'peeplessAuto', fileName: () => 'peepless.js' },
  },
})
