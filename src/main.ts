/**
 * `@m3ui-vue/electron/main`: the main-process half. `m3WindowOptions()` gives the BrowserWindow options for the mode
 * you pick, `setupM3Window()` wires that window to MTitleBar (its state, its buttons, the native overlay's colors) and
 * to `useElectronWindow()` (native theme, accent color, taskbar progress and badge, attention), remembers its bounds
 * and sends outside links to the browser.
 *
 * ```ts
 * const m3 = { controls: 'native' } as const
 * const win = new BrowserWindow({ width: 1100, height: 720, ...m3WindowOptions(m3), webPreferences: { preload } })
 * setupM3Window(win, m3)
 * ```
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, Menu, nativeTheme, screen, shell, systemPreferences, type BrowserWindowConstructorOptions, type IpcMainEvent, type IpcMainInvokeEvent, type MenuItemConstructorOptions, type Rectangle, type WebContents } from 'electron'
import { DEFAULT_TITLE_BAR_HEIGHT, IPC, type M3NativeMenu, type M3NativeMenuItem, type M3Controls, type M3NativeTheme, type M3OverlayColors, type M3WindowAction, type M3WindowInfo, type M3WindowState } from './shared'
import { registerSplashIpc } from './splash'

export type { M3Controls, M3NativeTheme, M3OverlayColors, M3SplashUpdate, M3WindowAction, M3WindowInfo, M3WindowState } from './shared'
export { createSplash, rememberSplashColors, type M3Splash, type M3SplashColors, type M3SplashIndicator, type M3SplashOptions, type M3SplashPreset } from './splash'

export interface M3WindowOptions {
  /** `'native'` (default): the system's buttons, recolored from the theme. `'custom'`: frameless, MTitleBar draws them */
  controls?: M3Controls
  /** Title bar height in px (default 40) */
  titleBarHeight?: number
  /**
   * The native buttons' colors before the page has loaded (MTitleBar sends the real ones from the theme as soon as
   * it mounts). Defaults to the M3 baseline light surface
   */
  overlay?: Partial<M3OverlayColors>
  /**
   * Reopen the window with the size, position and maximized state it closed with (kept in the app's userData
   * folder). `true`, or a name per window when the app has several. Spread `m3WindowOptions()` after your own
   * width/height so the remembered ones win
   */
  rememberBounds?: boolean | string
  /**
   * Open http(s) and mailto links that would leave the app (`target="_blank"`, `window.open`, a link to another
   * site) in the system browser instead of a new Electron window. Default true
   */
  externalLinks?: boolean
}

interface Resolved {
  controls: M3Controls
  titleBarHeight: number
  overlay: M3OverlayColors
  bounds: string | null
  externalLinks: boolean
}

const BASELINE: M3OverlayColors = { color: '#fef7ff', symbolColor: '#49454f' }

function resolve(o: M3WindowOptions = {}): Resolved {
  return {
    controls: o.controls === 'custom' ? 'custom' : 'native',
    titleBarHeight: Math.max(24, Math.round(o.titleBarHeight ?? DEFAULT_TITLE_BAR_HEIGHT)),
    overlay: { ...BASELINE, ...o.overlay },
    bounds: o.rememberBounds ? `m3-window${typeof o.rememberBounds === 'string' ? `-${o.rememberBounds.replace(/[^\w-]/g, '_')}` : ''}.json` : null,
    externalLinks: o.externalLinks !== false,
  }
}

// ── Remembered bounds ───────────────────────────────────────────────────────────────────────────────────────────
interface Saved extends Rectangle { maximized: boolean }
const boundsFile = (name: string) => join(app.getPath('userData'), name)

function readBounds(name: string): Saved | null {
  try {
    const b = JSON.parse(readFileSync(boundsFile(name), 'utf8')) as Saved
    if (![b.x, b.y, b.width, b.height].every(Number.isFinite)) return null
    return b
  } catch {
    return null
  }
}

/** The saved bounds, without the position when no screen shows enough of the window anymore (a monitor unplugged) */
function restoredBounds(name: string): Partial<Rectangle> & { maximized?: boolean } {
  const b = readBounds(name)
  if (!b) return {}
  const visible = screen.getAllDisplays().some(({ workArea: a }) =>
    Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x) >= 100 && Math.min(b.y + 40, a.y + a.height) - Math.max(b.y, a.y) >= 20)
  return visible ? b : { width: b.width, height: b.height, maximized: b.maximized }
}

/** The BrowserWindow options for a mode: spread them into `new BrowserWindow({ ... })` */
export function m3WindowOptions(options: M3WindowOptions = {}): BrowserWindowConstructorOptions {
  const o = resolve(options)
  let saved: BrowserWindowConstructorOptions = {}
  if (o.bounds) {
    const { x, y, width, height } = restoredBounds(o.bounds)
    saved = { ...(width ? { width, height } : {}), ...(x != null ? { x, y } : {}) }
  }
  if (o.controls === 'custom') return { ...saved, frame: false }
  const mac = process.platform === 'darwin'
  return {
    ...saved,
    titleBarStyle: 'hidden',
    // macOS keeps its traffic lights (`true` only turns on the overlay's CSS env() area); elsewhere the system's
    // buttons are drawn over the page in these colors, at the bar's height
    titleBarOverlay: mac ? true : { ...o.overlay, height: o.titleBarHeight },
    // Traffic lights (12px, 20px apart) centered in the bar
    ...(mac ? { trafficLightPosition: { x: 14, y: Math.round((o.titleBarHeight - 16) / 2) } } : {}),
  }
}

// One handler per channel for the whole app; each message finds its window's settings by the sender
const windows = new Map<number, { win: BrowserWindow; o: Resolved; overlay: string }>()
let registered = false

const accent = (): string | null => {
  try {
    const c = process.platform === 'win32' || process.platform === 'darwin' ? systemPreferences.getAccentColor() : ''
    return /^[0-9a-f]{6}/i.test(c) ? `#${c.slice(0, 6).toLowerCase()}` : null
  } catch {
    return null
  }
}

const stateOf = (win: BrowserWindow): M3WindowState => ({
  maximized: win.isMaximized(),
  fullscreen: win.isFullScreen(),
  focused: win.isFocused(),
})

function entry(sender: WebContents) {
  return windows.get(sender.id)
}

function register() {
  if (registered) return
  registered = true
  ipcMain.handle(IPC.info, (e: IpcMainInvokeEvent): M3WindowInfo | null => {
    const w = entry(e.sender)
    if (!w) return null
    return { controls: w.o.controls, platform: process.platform, titleBarHeight: w.o.titleBarHeight, state: stateOf(w.win), accentColor: accent() }
  })
  ipcMain.on(IPC.action, (e: IpcMainEvent, action: M3WindowAction) => {
    const w = entry(e.sender)
    if (!w || w.win.isDestroyed()) return
    if (action === 'minimize') w.win.minimize()
    else if (action === 'toggle-maximize') {
      if (w.win.isFullScreen()) w.win.setFullScreen(false)
      else if (w.win.isMaximized()) w.win.unmaximize()
      else w.win.maximize()
    } else if (action === 'close') w.win.close()
  })
  ipcMain.on(IPC.overlay, (e: IpcMainEvent, colors: M3OverlayColors) => {
    const w = entry(e.sender)
    if (!w || w.win.isDestroyed() || w.o.controls !== 'native' || process.platform === 'darwin') return
    if (!isHex(colors?.color) || !isHex(colors?.symbolColor)) return
    // The renderer sends every frame of a theme transition: skip what wouldn't change anything
    const key = `${colors.color}|${colors.symbolColor}`
    if (key === w.overlay) return
    w.overlay = key
    w.win.setTitleBarOverlay({ color: colors.color, symbolColor: colors.symbolColor, height: w.o.titleBarHeight })
  })
  // The app's theme choice drives the native UI too (dialogs, context menus, scrollbars, macOS's frame). The
  // choice, not the result: 'system' must stay 'system', or prefers-color-scheme would follow the app back
  ipcMain.on(IPC.theme, (e: IpcMainEvent, theme: M3NativeTheme) => {
    if (!entry(e.sender) || !['light', 'dark', 'system'].includes(theme)) return
    if (nativeTheme.themeSource !== theme) nativeTheme.themeSource = theme
  })
  ipcMain.on(IPC.progress, (e: IpcMainEvent, value: number | 'indeterminate' | null) => {
    const w = entry(e.sender)
    if (!w || w.win.isDestroyed()) return
    if (value === 'indeterminate') w.win.setProgressBar(2, { mode: 'indeterminate' })
    else if (typeof value === 'number' && Number.isFinite(value)) w.win.setProgressBar(Math.min(1, Math.max(0, value)))
    else w.win.setProgressBar(-1)
  })
  ipcMain.on(IPC.badge, (e: IpcMainEvent, count: number) => {
    if (!entry(e.sender)) return
    app.setBadgeCount(Math.max(0, Math.floor(Number(count) || 0)))
  })
  ipcMain.on(IPC.attention, (e: IpcMainEvent) => {
    const w = entry(e.sender)
    if (!w || w.win.isDestroyed() || w.win.isFocused()) return
    if (process.platform === 'darwin') app.dock?.bounce('informational')
    else {
      w.win.flashFrame(true)
      w.win.once('focus', () => { if (!w.win.isDestroyed()) w.win.flashFrame(false) })
    }
  })
  // The page's menus in macOS's menu bar (native controls: the page has no bar of its own for them there). The app
  // menu comes first, and a standard Edit menu unless the page has one: it's what makes ⌘C/⌘V work in the page
  ipcMain.on(IPC.menu, (e: IpcMainEvent, menus: M3NativeMenu[] | null) => {
    if (!entry(e.sender) || process.platform !== 'darwin') return
    original ??= { menu: Menu.getApplicationMenu() }
    if (!Array.isArray(menus)) return Menu.setApplicationMenu(original.menu)
    const sender = e.sender
    const click = (id: number) => () => { if (!sender.isDestroyed()) sender.send(IPC.menuClick, id) }
    const item = (i: M3NativeMenuItem): MenuItemConstructorOptions =>
      i.type === 'separator' ? { type: 'separator' }
        : i.type === 'submenu' ? { label: i.label, enabled: i.enabled, submenu: i.items.map(item) }
          : { type: i.type, label: i.label, enabled: i.enabled, checked: i.checked, accelerator: i.accelerator, click: click(i.id) }
    const own = menus.map((m): MenuItemConstructorOptions => ({ label: m.label, enabled: m.enabled, submenu: m.items.map(item) }))
    const edit = menus.some((m) => EDIT.test(m.label.trim())) ? [] : [{ role: 'editMenu' } as const]
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, ...edit, ...own]))
  })
  // Accent color changes (Windows sends them; macOS asks for a relaunch of most apps anyway)
  const sendAccent = () => { for (const { win } of windows.values()) if (!win.isDestroyed()) win.webContents.send(IPC.accent, accent()) }
  systemPreferences.on?.('accent-color-changed', sendAccent)
}

const EXTERNAL = /^(https?|mailto):/i
// An Edit menu of the page's own, in the languages the library ships
const EDIT = /^(edit|editar|édition|edition|bearbeiten|modifica|編集|编辑|編輯|편집|تحرير|edycja)$/i
// The application menu before the page's first menus, put back when they go
let original: { menu: Menu | null } | undefined

const isHex = (c: unknown): c is string => typeof c === 'string' && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c)

/**
 * Connects `win` to MTitleBar: answers its questions, runs its buttons, sends it the window's state and recolors the
 * native buttons with the theme. Pass the same options as to `m3WindowOptions()`. Returns a function that undoes it
 * (it's undone on its own when the window closes).
 */
export function setupM3Window(win: BrowserWindow, options: M3WindowOptions = {}): () => void {
  register()
  // The page remembers its theme's colors for the next launch's bootsplash, splash or not this time
  registerSplashIpc()
  const o = resolve(options)
  const id = win.webContents.id
  windows.set(id, { win, o, overlay: '' })
  const send = () => { if (!win.isDestroyed()) win.webContents.send(IPC.state, stateOf(win)) }
  const events = ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'focus', 'blur', 'restore'] as const
  for (const ev of events) win.on(ev as 'maximize', send)

  // Bounds: the size it had before being maximized (getNormalBounds), saved after moves and resizes settle
  let save = () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  const later = () => { clearTimeout(timer); timer = setTimeout(save, 400) }
  if (o.bounds) {
    const name = o.bounds
    if (readBounds(name)?.maximized) win.maximize()
    save = () => {
      if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return
      try {
        writeFileSync(boundsFile(name), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }))
      } catch { /* a read-only profile: nothing to remember */ }
    }
    for (const ev of ['resize', 'move', 'maximize', 'unmaximize'] as const) win.on(ev as 'resize', later)
    win.on('close', () => { clearTimeout(timer); save() })
  }

  // Links that leave the app open in the browser
  if (o.externalLinks) {
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (EXTERNAL.test(url)) void shell.openExternal(url)
      return { action: 'deny' }
    })
    win.webContents.on('will-navigate', (e, url) => {
      const here = win.webContents.getURL()
      let other = false
      try { other = new URL(url).origin !== new URL(here).origin } catch { /* about:blank and the like */ }
      if (EXTERNAL.test(url) && other) {
        e.preventDefault()
        void shell.openExternal(url)
      }
    })
  }

  const dispose = () => {
    windows.delete(id)
    clearTimeout(timer)
    if (!win.isDestroyed()) {
      for (const ev of events) win.off(ev as 'maximize', send)
      for (const ev of ['resize', 'move', 'maximize', 'unmaximize'] as const) win.off(ev as 'resize', later)
    }
  }
  win.once('closed', () => { windows.delete(id); clearTimeout(timer) })
  return dispose
}
