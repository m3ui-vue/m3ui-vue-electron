# @m3ui-vue/electron

<p>
  <a href="https://www.npmjs.com/package/@m3ui-vue/electron"><img src="https://img.shields.io/npm/v/@m3ui-vue/electron?color=blue" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/@m3ui-vue/electron"><img src="https://img.shields.io/npm/l/@m3ui-vue/electron" alt="license"></a>
</p>

Electron integration for [m3ui-vue](https://m3ui.dev), the Material Design 3 component library for Vue 3 + Tailwind
CSS v4: a Material 3 title bar for your window, with the system's own window buttons or M3 ones, themed live from the
M3 tokens (dark mode and palette changes included).

> **0.x.** The API may still change between minor versions.

## Install

```bash
pnpm add @m3ui-vue/electron @m3ui-vue/m3ui-vue
```

Electron 33 or later. The package has three parts, one per Electron process.

### 1. Main process

```ts
import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { m3WindowOptions, setupM3Window, type M3WindowOptions } from '@m3ui-vue/electron/main'

const m3: M3WindowOptions = { controls: 'native' } // or 'custom'

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1100,
    height: 720,
    ...m3WindowOptions(m3),
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.mjs') },
  })
  setupM3Window(win, m3)
  win.loadURL(/* … */)
})
```

| Option | Default | |
|---|---|---|
| `controls` | `'native'` | `'native'`: the system draws the window buttons over the bar (Windows 11 snap layouts, macOS traffic lights, your Linux desktop's buttons) and they're recolored with the theme. `'custom'`: a frameless window, MTitleBar draws the buttons |
| `titleBarHeight` | `40` | Height of the bar (and of the native buttons) |
| `overlay` | baseline light | Native button colors before the page loads; the bar sends the real ones once it mounts |

### 2. Preload

```ts
import { exposeM3UI } from '@m3ui-vue/electron/preload'

exposeM3UI() // window.m3ui
```

With a bundler for the preload (electron-vite, Electron Forge's Vite plugin…) that's all. A sandboxed preload can't
`require` npm packages at runtime: if yours isn't bundled, copy `node_modules/@m3ui-vue/electron/dist/preload.cjs`,
which only needs `electron`.

### 3. Renderer

```ts
// main.css, after the library's own imports
@import '@m3ui-vue/electron/styles';
```

```vue
<script setup lang="ts">
import { MTitleBar } from '@m3ui-vue/electron'
</script>

<template>
  <div class="flex h-screen flex-col">
    <MTitleBar title="My app" color="surface-container">
      <template #start><MIcon name="deployed_code" /></template>
      <template #end><MIconButton icon="search" size="xs" /></template>
    </MTitleBar>
    <main class="min-h-0 flex-1 overflow-auto"><!-- … --></main>
  </div>
</template>
```

The bar drags the window, and double-clicking it maximizes. Buttons, links and fields inside it stay clickable; mark
anything else that should be with `data-no-drag`.

| Prop | Default | |
|---|---|---|
| `title` | | Window title (or the default slot) |
| `color` | `'surface'` | An M3 role or any CSS color |
| `titleAlign` | `'start'` | `'start'` or `'center'` |
| `buttons` | all three | `custom` only: which of `'minimize'`, `'maximize'`, `'close'` |
| `side` | `'auto'` | `custom` only: `'start'`, `'end'`, or `'auto'` (start on macOS) |
| `look` | `'auto'` | `custom` only: `'m3'` icon buttons, `'traffic-lights'`, or `'auto'` (by platform) |

Slots: `default` (title), `start`, `end`, and `controls` to draw the buttons yourself
(`{ minimize, toggleMaximize, close, maximized, focused }`).

Outside Electron the bar renders without buttons, so the same app also runs in a browser.

### `useElectronWindow()`

The window's mode and state, reactive, and its actions, for anything besides the bar:

```ts
const { isElectron, ready, controls, platform, isMac, maximized, fullscreen, focused, minimize, toggleMaximize, close } = useElectronWindow()
```

## Playground

```bash
pnpm install
pnpm -C playground dev          # native controls
pnpm -C playground dev:custom   # frameless, custom controls
```

## License

MIT
