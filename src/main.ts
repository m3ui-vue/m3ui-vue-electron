/**
 * `@m3ui-vue/electron/main`: the main-process half. `m3WindowOptions()` gives the BrowserWindow options for the mode
 * you pick, `setupM3Window()` wires that window to MTitleBar (its state, its buttons, the native overlay's colors).
 *
 * ```ts
 * const m3 = { controls: 'native' } as const
 * const win = new BrowserWindow({ width: 1100, height: 720, ...m3WindowOptions(m3), webPreferences: { preload } })
 * setupM3Window(win, m3)
 * ```
 */
import { BrowserWindow, ipcMain, type BrowserWindowConstructorOptions, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { DEFAULT_TITLE_BAR_HEIGHT, IPC, type M3Controls, type M3OverlayColors, type M3WindowAction, type M3WindowInfo, type M3WindowState } from './shared'

export type { M3Controls, M3OverlayColors, M3WindowAction, M3WindowInfo, M3WindowState } from './shared'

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
}

interface Resolved {
  controls: M3Controls
  titleBarHeight: number
  overlay: M3OverlayColors
}

const BASELINE: M3OverlayColors = { color: '#fef7ff', symbolColor: '#49454f' }

function resolve(o: M3WindowOptions = {}): Resolved {
  return {
    controls: o.controls === 'custom' ? 'custom' : 'native',
    titleBarHeight: Math.max(24, Math.round(o.titleBarHeight ?? DEFAULT_TITLE_BAR_HEIGHT)),
    overlay: { ...BASELINE, ...o.overlay },
  }
}

/** The BrowserWindow options for a mode: spread them into `new BrowserWindow({ ... })` */
export function m3WindowOptions(options: M3WindowOptions = {}): BrowserWindowConstructorOptions {
  const o = resolve(options)
  if (o.controls === 'custom') return { frame: false }
  const mac = process.platform === 'darwin'
  return {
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
    return { controls: w.o.controls, platform: process.platform, titleBarHeight: w.o.titleBarHeight, state: stateOf(w.win) }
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
}

const isHex = (c: unknown): c is string => typeof c === 'string' && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c)

/**
 * Connects `win` to MTitleBar: answers its questions, runs its buttons, sends it the window's state and recolors the
 * native buttons with the theme. Pass the same options as to `m3WindowOptions()`. Returns a function that undoes it
 * (it's undone on its own when the window closes).
 */
export function setupM3Window(win: BrowserWindow, options: M3WindowOptions = {}): () => void {
  register()
  const o = resolve(options)
  const id = win.webContents.id
  windows.set(id, { win, o, overlay: '' })
  const send = () => { if (!win.isDestroyed()) win.webContents.send(IPC.state, stateOf(win)) }
  const events = ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'focus', 'blur', 'restore'] as const
  for (const ev of events) win.on(ev as 'maximize', send)
  const dispose = () => {
    windows.delete(id)
    if (!win.isDestroyed()) for (const ev of events) win.off(ev as 'maximize', send)
  }
  win.once('closed', () => windows.delete(id))
  return dispose
}
