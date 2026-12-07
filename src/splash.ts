/**
 * The bootsplash, main-process side: a small frameless window shown at once while the app starts (a loading bar and a
 * status line, as Discord's launcher), handing over to the app's window when it's ready.
 *
 * ```ts
 * const splash = createSplash({ title: 'Acme', logo: join(__dirname, 'icon.png') })
 * const win = new BrowserWindow({ show: false, ...m3WindowOptions(m3), webPreferences: { preload } })
 * splash.progress(0.3, 'Loading your workspace…')
 * win.loadURL(url)
 * splash.handoff(win) // shows `win` when it's ready, then the splash fades out
 * ```
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { app, BrowserWindow, ipcMain, nativeTheme, type IpcMainEvent } from 'electron'
import { IPC, type M3SplashUpdate } from './shared'
import { SPLASH_BASELINE, SPLASH_LOGO_SIZES, SPLASH_PRESETS, SPLASH_SIZES, isSafeColor, splashHtml, type M3SplashColors, type M3SplashIndicator, type M3SplashPreset } from './splashHtml'

export type { M3SplashColors, M3SplashIndicator, M3SplashPreset } from './splashHtml'

export interface M3SplashOptions {
  /**
   * The layout: `'classic'` (default: logo, name, bar, status on the surface), `'banner'` (landscape on the primary
   * container, logo beside a large name), `'minimal'` (the logo and a short bar), `'immersive'` (the whole window in
   * the primary color), `'spotlight'` (the logo under a breathing glow), `'split'` (a primary pane with the logo beside
   * the name), `'expressive'` (the logo on a turning M3 Expressive shape) or `'aurora'` (blurred color fields behind a
   * large name). Each has its own window and logo size; `width`, `height` and `logoSize` change them
   */
  preset?: M3SplashPreset
  /** `'wavy'` (default: M3 Expressive's wavy indicator) or `'linear'` (the flat one) */
  indicator?: M3SplashIndicator
  /** The app's name (under the logo; the accessible label in `minimal`) */
  title?: string
  /**
   * The logo: a file path (png, svg, jpg, webp, ico), a data: URL, or an http(s) URL. Without one, the title's
   * initial in a circle
   */
  logo?: string
  /** The logo's size in px. Default per preset (96 classic, 72 banner, 112 minimal and immersive, 88 spotlight, 96 split, 80 expressive, 48 aurora) */
  logoSize?: number
  /** The first status line. Default empty */
  status?: string
  /** The first progress, 0–1, or null (default) for an indeterminate bar */
  progress?: number | null
  /** A line under everything, e.g. the version: `` `v${app.getVersion()}` `` */
  footer?: string
  /**
   * Light or dark: default `'system'`, the scheme the app last showed (remembered with its colors, so an app set to
   * light on a dark system opens light), else `nativeTheme.shouldUseDarkColors`
   */
  theme?: 'light' | 'dark' | 'system'
  /**
   * The colors for the first launch, per scheme or for both. Default the M3 baseline (purple). Later launches use the
   * user's own theme and palette, which the renderer remembers (see `remember`)
   */
  colors?: Partial<M3SplashColors> | { light?: Partial<M3SplashColors>; dark?: Partial<M3SplashColors> }
  /**
   * Paint later launches with the theme and palette the app last showed (MTitleBar, or `useElectronWindow()
   * .rememberSplashColors()`, keep them in the userData folder). Default true
   */
  remember?: boolean
  /** Window size. Default per preset: classic 300 × 340, banner 520 × 280, minimal 240 × 240, immersive 360 × 420, spotlight 320 × 360, split 560 × 300, expressive 320 × 380, aurora 440 × 300 */
  width?: number
  height?: number
  /**
   * Rounded corners on a transparent window. Default true on Windows and macOS; false on Linux, where a window manager
   * without a compositor paints the transparent corners black
   */
  rounded?: boolean
  /** Default `system-ui, sans-serif`: the app's fonts aren't loaded in the splash */
  fontFamily?: string
  /** Stays at least this long (ms) once shown, so a fast start doesn't flash it. Default 700 */
  minDuration?: number
  /**
   * A set time (ms): the bar fills by itself over it and the splash stays that long, or until the app is ready if that
   * takes longer. Leave it out to go as soon as the app is ready, driving the bar with `progress()` (or leaving it
   * indeterminate)
   */
  duration?: number
}

export interface M3Splash {
  /** The splash's BrowserWindow */
  window: BrowserWindow
  /** Sets the bar (0–1; null for indeterminate) and, if given, the status line */
  progress(value: number | null, status?: string): void
  /** Sets the status line */
  status(text: string): void
  /**
   * Shows `win` once it's ready, then fades the splash out and closes it. Ready is its `ready-to-show` by default;
   * with `{ waitForRenderer: true }`, when the page calls `useElectronWindow().splashDone()` (after its first data
   * loads, say). `timeout` (ms, default 20000) shows it anyway if that never comes. Resolves once the splash is gone
   */
  handoff(win: BrowserWindow, options?: { waitForRenderer?: boolean; timeout?: number }): Promise<void>
  /** Fades the splash out and closes it, without showing any window */
  close(): Promise<void>
}

const COLORS_FILE = 'm3-splash.json'
const colorsFile = () => join(app.getPath('userData'), COLORS_FILE)
type Remembered = Partial<Record<'light' | 'dark', Partial<M3SplashColors>>> & { last?: 'light' | 'dark' }

function readRemembered(): Remembered {
  try {
    return JSON.parse(readFileSync(colorsFile(), 'utf8')) as Remembered
  } catch {
    return {}
  }
}

const clean = (c: Partial<M3SplashColors> | undefined): Partial<M3SplashColors> =>
  Object.fromEntries(Object.entries(c ?? {}).filter(([k, v]) => k in SPLASH_BASELINE.light && isSafeColor(v))) as Partial<M3SplashColors>

/** Keeps the colors the page showed, per scheme, for the next launch's splash */
export function rememberSplashColors(scheme: 'light' | 'dark', colors: Partial<M3SplashColors>): void {
  const all = readRemembered()
  const next = clean(colors)
  if (all.last === scheme && JSON.stringify(all[scheme]) === JSON.stringify(next)) return
  all[scheme] = next
  // The scheme it showed too: on Linux nativeTheme still says light when the splash opens (it learns the system's
  // scheme a moment later), so a dark app opened with the light colors, i.e. the baseline purple
  all.last = scheme
  try {
    writeFileSync(colorsFile(), JSON.stringify(all))
  } catch { /* a read-only userData: the next splash uses the defaults */ }
}

const MIME: Record<string, string> = { '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.gif': 'image/gif' }

function logoUrl(logo: string | undefined): string | undefined {
  if (!logo) return undefined
  if (/^(data:|https?:)/i.test(logo)) return logo
  try {
    return `data:${MIME[extname(logo).toLowerCase()] ?? 'image/png'};base64,${readFileSync(logo).toString('base64')}`
  } catch {
    return undefined
  }
}

/** The window's own color behind the page (no white flash), when it's a hex: the preset's background */
function windowColor(preset: M3SplashPreset, c: M3SplashColors): string | undefined {
  const bg = preset === 'banner' ? c.primaryContainer : preset === 'immersive' ? c.primary : c.surface
  return /^#[0-9a-f]{6}$/i.test(bg) ? bg : undefined
}

let current: { update(u: M3SplashUpdate): void; done(win: BrowserWindow): void } | null = null
let registered = false

function register() {
  if (registered) return
  registered = true
  // From the page of the app's window (useElectronWindow): the bar, the status, its first launch's colors, "ready"
  ipcMain.on(IPC.splash, (_e: IpcMainEvent, u: M3SplashUpdate) => current?.update(u))
  ipcMain.on(IPC.splashDone, (e: IpcMainEvent) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (win) current?.done(win)
  })
  ipcMain.on(IPC.splashColors, (_e: IpcMainEvent, scheme: unknown, colors: unknown) => {
    if ((scheme === 'light' || scheme === 'dark') && colors && typeof colors === 'object') rememberSplashColors(scheme, colors as Partial<M3SplashColors>)
  })
}

/** Registers the renderer's splash messages (remembering its colors) without opening a splash: `setupM3Window` calls it */
export function registerSplashIpc(): void {
  register()
}

/** Opens the bootsplash now. Call it as soon as the app is ready (`app.whenReady()`), before creating the main window */
export function createSplash(options: M3SplashOptions = {}): M3Splash {
  register()
  const remembered = options.remember === false ? {} : readRemembered()
  // A file from before `last` was kept: its only scheme, if it has just one
  const only = (['light', 'dark'] as const).filter((k) => remembered[k])
  const last = remembered.last === 'light' || remembered.last === 'dark' ? remembered.last : only.length === 1 ? only[0] : undefined
  const scheme = options.theme === 'light' || options.theme === 'dark' ? options.theme : last ?? (nativeTheme.shouldUseDarkColors ? 'dark' : 'light')
  const given = options.colors ?? {}
  const perScheme = 'light' in given || 'dark' in given
    ? (given as { light?: Partial<M3SplashColors>; dark?: Partial<M3SplashColors> })[scheme]
    : (given as Partial<M3SplashColors>)
  const colors: M3SplashColors = {
    ...SPLASH_BASELINE[scheme],
    ...clean(perScheme),
    ...clean(remembered[scheme]),
  }
  const rounded = options.rounded ?? process.platform !== 'linux'
  const preset: M3SplashPreset = SPLASH_PRESETS.includes(options.preset as M3SplashPreset) ? options.preset! : 'classic'
  const width = Math.round(options.width ?? SPLASH_SIZES[preset].width)
  const height = Math.round(options.height ?? SPLASH_SIZES[preset].height)
  const duration = Math.max(0, Math.round(options.duration ?? 0))
  const minDuration = Math.max(0, options.minDuration ?? 700, duration)

  const win = new BrowserWindow({
    width,
    height,
    show: false,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    center: true,
    title: options.title ?? app.getName(),
    transparent: rounded,
    hasShadow: !rounded || process.platform === 'darwin',
    backgroundColor: rounded ? '#00000000' : windowColor(preset, colors),
    // Keeps painting (the bar moving) while another window covers it
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false, backgroundThrottling: false },
  })
  win.setMenu?.(null)

  let shownAt = 0
  let shown: () => void
  const onScreen = new Promise<void>((r) => { shown = r })
  win.once('ready-to-show', () => {
    if (win.isDestroyed()) return
    win.show()
    shownAt = Date.now()
    shown()
  })
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(splashHtml({
    title: options.title ?? app.getName(),
    logo: logoUrl(options.logo),
    logoSize: Math.max(16, Math.round(options.logoSize ?? SPLASH_LOGO_SIZES[preset])),
    preset,
    indicator: options.indicator === 'linear' ? 'linear' : 'wavy',
    status: options.status ?? '',
    progress: options.progress ?? null,
    colors,
    fontFamily: options.fontFamily ?? 'system-ui, sans-serif',
    rounded,
    footer: options.footer ?? '',
    fill: duration,
  }))}`)

  const send = (u: M3SplashUpdate) => {
    if (win.isDestroyed()) return
    const run = () => { if (!win.isDestroyed()) void win.webContents.executeJavaScript(`window.m3splash&&window.m3splash.set(${JSON.stringify(u)})`).catch(() => {}) }
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', run)
    else run()
  }

  let closing: Promise<void> | null = null
  const close = (): Promise<void> => {
    closing ??= (async () => {
      if (current === controller) current = null
      if (win.isDestroyed()) return
      try {
        await win.webContents.executeJavaScript('window.m3splash?window.m3splash.exit():0')
      } catch { /* closing anyway */ }
      if (!win.isDestroyed()) win.destroy()
    })()
    return closing
  }

  // A renderer's "ready" that came before handoff() waits for it
  const readyFrom = new Set<number>()
  let waiting: { id: number; resolve: () => void } | null = null
  const controller = {
    update(u: M3SplashUpdate) {
      const out: M3SplashUpdate = {}
      if (u && 'progress' in u) out.progress = typeof u.progress === 'number' && Number.isFinite(u.progress) ? u.progress : null
      if (u && typeof u.status === 'string') out.status = u.status.slice(0, 200)
      send(out)
    },
    done(from: BrowserWindow) {
      if (waiting?.id === from.id) waiting.resolve()
      else readyFrom.add(from.id)
    },
  }
  current = controller

  return {
    window: win,
    progress: (value, status) => controller.update(status === undefined ? { progress: value } : { progress: value, status }),
    status: (text) => controller.update({ status: text }),
    async handoff(target, o = {}) {
      const ready = o.waitForRenderer
        ? new Promise<void>((resolve) => {
            if (readyFrom.has(target.id)) resolve()
            else waiting = { id: target.id, resolve }
          })
        : new Promise<void>((resolve) => {
            if (target.isVisible()) resolve()
            else target.once('ready-to-show', () => resolve())
          })
      // The app's window closed before it was ever ready: don't leave the splash behind
      const gone = new Promise<void>((resolve) => target.once('closed', () => resolve()))
      const late = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
      // Never stuck: a splash that can't paint (3s) or a page that never says it's ready (`timeout`) don't hold the app
      await Promise.race([Promise.all([Promise.race([ready, late(o.timeout ?? 20000)]), Promise.race([onScreen, late(3000)])]), gone])
      if (target.isDestroyed()) return close()
      const left = minDuration - (Date.now() - shownAt)
      if (left > 0) await new Promise((r) => setTimeout(r, left))
      if (target.isDestroyed()) return close()
      target.show()
      target.focus()
      await close()
    },
    close,
  }
}
