import { defineConfig } from 'vite'

// The ES modules: the client for bundled apps, and the server handler.
export default defineConfig({
  root: import.meta.dirname,
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2020',
    minify: false,
    lib: { entry: { index: 'src/index.ts', server: 'src/server.ts', testing: 'src/testing.ts' }, formats: ['es'], fileName: (_f, name) => `${name}.js` },
  },
})
