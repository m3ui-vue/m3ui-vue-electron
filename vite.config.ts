import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Three entries: the renderer (Vue components, ESM only), and main + preload, which run in Electron's Node side and
// also ship as CommonJS (a sandboxed preload is CommonJS once bundled; older main processes may be too)
export default defineConfig({
  plugins: [vue()],
  build: {
    lib: {
      entry: {
        index: resolve(import.meta.dirname, 'src/index.ts'),
        main: resolve(import.meta.dirname, 'src/main.ts'),
        preload: resolve(import.meta.dirname, 'src/preload.ts'),
        // The bootsplash page alone (no Electron): to preview it, or serve it from another shell
        'splash-html': resolve(import.meta.dirname, 'src/splashHtml.ts'),
      },
      formats: ['es', 'cjs'],
      fileName: (format, name) => `${name}.${format === 'es' ? 'js' : 'cjs'}`,
    },
    rollupOptions: {
      external: ['vue', 'electron', /^@m3ui-vue\/m3ui-vue/, /^node:/],
      output: { assetFileNames: 'styles.css' },
    },
    cssCodeSplit: false,
    sourcemap: true,
  },
})
