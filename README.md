# @m3ui-vue/electron

<p>
  <a href="https://www.npmjs.com/package/@m3ui-vue/electron"><img src="https://img.shields.io/npm/v/@m3ui-vue/electron?color=blue" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/@m3ui-vue/electron"><img src="https://img.shields.io/npm/l/@m3ui-vue/electron" alt="license"></a>
</p>

Electron integration for [m3ui-vue](https://m3ui.dev), the Material Design 3 component library for Vue 3 + Tailwind
CSS v4: a Material 3 title bar for your window (app icon, menus, the system's own window buttons or M3 ones, themed
live from the M3 tokens), plus the desktop details users expect: remembered window size, outside links in the browser,
the app's theme in native dialogs, taskbar progress, badges and the system accent color.

**Full guide: [m3ui.dev/integrations/electron](https://m3ui.dev/integrations/electron).**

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

const m3: M3WindowOptions = { controls: 'native', rememberBounds: true } // or controls: 'custom'

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1100, // first launch; the remembered size wins after that
    height: 720,
    ...m3WindowOptions(m3), // after width/height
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
| `rememberBounds` | `false` | Reopen with the size, position and maximized state it closed with (JSON in `userData`). A string names the file, for apps with several windows. A position on a monitor that's gone is dropped, the size kept |
| `externalLinks` | `true` | `http(s)`/`mailto` links that would open a new window or leave your origin open in the system browser |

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
    <MTitleBar title="My app" :icon="icon" :menus="menus" color="surface-container" @menu-select="onMenu">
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
| `icon` | | App icon: an image (path, import, URL, data: URL; shown at 20px) or a Material Symbol name |
| `menus` | | `MenuBarMenu[]` (File, Edit…), rendered by the library's `MMenuBar`: icons, shortcut hints, checks, dividers, submenus. Each item's `onSelect` runs, and `menu-select` gets every chosen item. With `native` controls on macOS they go to the menu bar at the top of the screen instead (after the app menu, and a standard Edit menu unless yours is called Edit); there the shortcuts are bound, so don't bind those keys yourself. Elsewhere native mode has no system title bar to hold a menu, so they stay in the bar |
| `menusPosition` | `'inline'` | `'inline'`: menus in the bar after the icon. `'below'`: a row of their own under it (classic) |
| `syncNativeTheme` | `true` | Keep Electron's `nativeTheme` (dialogs, context menus, scrollbars, macOS frame) on the app's `useTheme()` choice |
| `color` | `'surface'` | An M3 role or any CSS color |
| `titleAlign` | `'start'` | `'start'` or `'center'` |
| `buttons` | all three | `custom` only: which of `'minimize'`, `'maximize'`, `'close'` |
| `side` | `'auto'` | `custom` only: `'start'`, `'end'`, or `'auto'` (start on macOS) |
| `look` | `'auto'` | `custom` only: `'m3'` icon buttons, `'traffic-lights'`, or `'auto'` (by platform) |

Slots: `default` (title), `icon`, `start` (after the icon and menus), `end`, and `controls` to draw the buttons yourself
(`{ minimize, toggleMaximize, close, maximized, focused }`).

Outside Electron the bar renders without buttons, so the same app also runs in a browser.

### `useElectronWindow()`

The window's mode and state, reactive, and its actions, for anything besides the bar:

```ts
const win = useElectronWindow()
// refs: isElectron, ready, controls, platform, isMac, titleBarHeight, maximized, fullscreen, focused, accentColor
win.minimize(); win.toggleMaximize(); win.close()
win.setProgress(0.4)              // taskbar / dock progress, 0–1; 'indeterminate'; null removes it
win.setBadge(3)                   // dock / launcher badge (macOS, Linux Unity launchers); 0 clears it
win.requestAttention()            // flash the taskbar / bounce the dock while unfocused
win.setTheme('dark')              // nativeTheme by hand (MTitleBar already follows useTheme())
win.setOverlay({ color, symbolColor }) // recolor the native buttons, for a bar of your own
```

**The system accent color is opt-in.** `accentColor` (Windows and macOS; `null` on Linux) is only exposed: your
palette stays yours unless you seed it yourself:

```ts
const { setSeed } = useColorPalette()
watchEffect(() => win.accentColor.value && setSeed(win.accentColor.value))
```

| Feature | Platforms |
|---|---|
| Native buttons recolored | Windows, Linux (macOS traffic lights have fixed colors) |
| Native theme | all |
| Accent color | Windows (live), macOS |
| Taskbar progress | Windows, macOS, Linux Unity launchers |
| Badge | macOS, Linux Unity launchers |
| Attention | all |

## Playground

```bash
pnpm install
pnpm -C playground dev          # native controls
pnpm -C playground dev:custom   # frameless, custom controls
```

## License

MIT
