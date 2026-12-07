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

// electron-vite leaves dependencies external in main and preload (loaded from node_modules at runtime, i.e. the
// package's last dist/ build): bundle this one so the alias above applies there too
const build = { externalizeDeps: { exclude: ['@m3ui-vue/electron'] } }

export default defineConfig({
  main: { resolve: { alias }, build },
  preload: { resolve: { alias }, build },
  // One copy of the library and Vue: ../src would otherwise import them from the repo root (the package's own dev
  // dependency, often an older release) and the page would run two (missing exports, two theme states)
  renderer: { resolve: { alias, dedupe: ['@m3ui-vue/m3ui-vue', 'vue'] }, plugins: [vue(), tailwindcss()] },
})
