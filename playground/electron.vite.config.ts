import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

// The package straight from ../src, so edits reload live (main/preload restart Electron, the renderer hot-reloads)
const src = resolve(import.meta.dirname, '../src')
const alias = [
  { find: /^@m3ui-vue\/electron\/main$/, replacement: `${src}/main.ts` },
  { find: /^@m3ui-vue\/electron\/preload$/, replacement: `${src}/preload.ts` },
  { find: /^@m3ui-vue\/electron$/, replacement: `${src}/index.ts` },
]

export default defineConfig({
  main: { resolve: { alias } },
  preload: { resolve: { alias } },
  renderer: { resolve: { alias }, plugins: [vue(), tailwindcss()] },
})
