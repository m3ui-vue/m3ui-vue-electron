import { computed, onScopeDispose, readonly, ref, getCurrentScope, type ComputedRef, type Ref } from 'vue'
import { SPLASH_TOKENS } from '../splashHtml'
import { BRIDGE_KEY, DEFAULT_TITLE_BAR_HEIGHT, type M3Bridge, type M3SplashUpdate, type M3NativeMenu, type M3Controls, type M3NativeTheme, type M3OverlayColors, type M3WindowState } from '../shared'

/**
 * The window MTitleBar sits in, from the renderer: its mode and state (reactive) and its buttons. Outside Electron (or
 * without the preload's bridge) `isElectron` is false, nothing is ever `ready` and the actions do nothing, so the same
 * app also runs in a browser.
 */
export interface ElectronWindow {
  /** The preload's bridge is there */
  isElectron: boolean
  /** The main process has answered (mode, platform and state are real from here on) */
  ready: Readonly<Ref<boolean>>
  controls: Readonly<Ref<M3Controls>>
  /** `process.platform` of the main process (`''` until ready) */
  platform: Readonly<Ref<string>>
  isMac: ComputedRef<boolean>
  titleBarHeight: Readonly<Ref<number>>
  maximized: Readonly<Ref<boolean>>
  fullscreen: Readonly<Ref<boolean>>
  focused: Readonly<Ref<boolean>>
  /**
   * The system accent color (`#rrggbb`, Windows and macOS; null elsewhere), live. Seed the palette with it:
   * `watchEffect(() => accentColor.value && setSeed(accentColor.value))` with `useColorPalette()`
   */
  accentColor: Readonly<Ref<string | null>>
  minimize(): void
  toggleMaximize(): void
  close(): void
  /** Recolors the native buttons (MTitleBar does it from the theme; for a bar of your own) */
  setOverlay(colors: M3OverlayColors): void
  /** Native UI theme (MTitleBar keeps it in step with `useTheme()`; for an app without the bar) */
  setTheme(theme: M3NativeTheme): void
  /** Taskbar / dock progress, 0–1; `null` removes it, `'indeterminate'` for an unknown amount (Windows) */
  setProgress(value: number | 'indeterminate' | null): void
  /** Badge count on the dock / launcher icon (macOS, Linux Unity launchers); 0 removes it */
  setBadge(count: number): void
  /** Flashes the taskbar button / bounces the dock icon until the window gets focus */
  requestAttention(): void
  /** The preload can set macOS's menu bar (one built before 0.3.0 can't) */
  canSetNativeMenu: boolean
  /** macOS's menu bar from MTitleBar's `menus` (it does this itself in native mode); `null` puts the app's back */
  setNativeMenu(menus: M3NativeMenu[] | null): void
  /** Calls `listener` with the id of a native menu item when chosen; returns the unsubscribe */
  onNativeMenuClick(listener: (id: number) => void): () => void
  /** Updates the bootsplash (`createSplash()` in the main process): its bar (0–1, null for indeterminate) and status */
  splashProgress(value: number | null, status?: string): void
  /** Tells the bootsplash this window is ready to show (with `splash.handoff(win, { waitForRenderer: true })`) */
  splashDone(): void
  /**
   * Keeps the page's theme colors (light or dark, and the palette) for the next launch's bootsplash. Done on its own
   * whenever the theme or the palette changes; call it after changing the tokens some other way
   */
  rememberSplashColors(): void
}

// The methods added after 0.1.0 are called with ?.(): a preload bundled from an older version (an app that updated
// the package but not its preload build) must not break the renderer, it just doesn't get those features
function bridge(): M3Bridge | undefined {
  return typeof window !== 'undefined' ? (window as unknown as Record<string, M3Bridge | undefined>)[BRIDGE_KEY] : undefined
}

// One window per renderer: the state is shared by every caller, fetched once, and kept while anyone uses it
const ready = ref(false)
const controls = ref<M3Controls>('native')
const platform = ref('')
const titleBarHeight = ref(DEFAULT_TITLE_BAR_HEIGHT)
const maximized = ref(false)
const fullscreen = ref(false)
const focused = ref(true)
const accentColor = ref<string | null>(null)
let users = 0
let unsubscribe: (() => void) | null = null
let unsubscribeAccent: (() => void) | null = null
let started: Promise<void> | null = null
let stopColors: (() => void) | null = null

/** The splash colors from the page's tokens, and whether it's dark */
function readSplashColors(): { scheme: 'light' | 'dark'; colors: Record<string, string> } | null {
  if (typeof document === 'undefined') return null
  const cs = getComputedStyle(document.documentElement)
  const colors: Record<string, string> = {}
  for (const [key, token] of Object.entries(SPLASH_TOKENS)) {
    const v = cs.getPropertyValue(token).trim()
    if (v) colors[key] = v
  }
  return Object.keys(colors).length ? { scheme: document.documentElement.classList.contains('dark') ? 'dark' : 'light', colors } : null
}

function sendSplashColors(b: M3Bridge) {
  const read = readSplashColors()
  if (read) b.splashColors?.(read.scheme, read.colors)
}

// Follows theme and palette changes (the class and data-palette on <html>, the system scheme), once they've settled:
// the tokens animate for a moment when they change
function watchColors(b: M3Bridge) {
  if (stopColors || !b.splashColors || typeof MutationObserver === 'undefined') return
  let timer: ReturnType<typeof setTimeout> | undefined
  const later = () => { clearTimeout(timer); timer = setTimeout(() => { timer = undefined; sendSplashColors(b) }, 800) }
  // Closing the window right after a change (pick a palette, quit) would drop it: send what's pending as the page goes
  const flush = () => { if (timer) { clearTimeout(timer); timer = undefined; sendSplashColors(b) } }
  const observer = new MutationObserver(later)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-palette', 'data-theme', 'data-contrast'] })
  const media = window.matchMedia?.('(prefers-color-scheme: dark)')
  media?.addEventListener?.('change', later)
  window.addEventListener('pagehide', flush)
  later()
  stopColors = () => {
    clearTimeout(timer)
    observer.disconnect()
    media?.removeEventListener?.('change', later)
    window.removeEventListener('pagehide', flush)
  }
}

function apply(s: M3WindowState) {
  maximized.value = s.maximized
  fullscreen.value = s.fullscreen
  focused.value = s.focused
}

function start(b: M3Bridge) {
  if (!unsubscribe) unsubscribe = b.onState(apply)
  if (!unsubscribeAccent) unsubscribeAccent = b.onAccent?.((c) => { accentColor.value = c }) ?? null
  watchColors(b)
  started ??= b.info().then((info) => {
    if (!info) return
    controls.value = info.controls
    platform.value = info.platform
    titleBarHeight.value = info.titleBarHeight
    accentColor.value = info.accentColor ?? null
    apply(info.state)
    ready.value = true
  }).catch(() => { started = null })
}

function stop() {
  unsubscribe?.()
  unsubscribe = null
  unsubscribeAccent?.()
  unsubscribeAccent = null
  stopColors?.()
  stopColors = null
}

export function useElectronWindow(): ElectronWindow {
  const b = bridge()
  if (b) {
    users++
    start(b)
    if (getCurrentScope()) onScopeDispose(() => { if (--users === 0) stop() })
  }
  return {
    isElectron: !!b,
    ready: readonly(ready),
    controls: readonly(controls),
    platform: readonly(platform),
    isMac: computed(() => platform.value === 'darwin'),
    titleBarHeight: readonly(titleBarHeight),
    maximized: readonly(maximized),
    fullscreen: readonly(fullscreen),
    focused: readonly(focused),
    accentColor: readonly(accentColor),
    minimize: () => b?.action('minimize'),
    toggleMaximize: () => b?.action('toggle-maximize'),
    close: () => b?.action('close'),
    setOverlay: (colors) => b?.setOverlay(colors),
    setTheme: (theme) => b?.setTheme?.(theme),
    setProgress: (value) => b?.setProgress?.(value),
    setBadge: (count) => b?.setBadge?.(count),
    requestAttention: () => b?.attention?.(),
    canSetNativeMenu: typeof b?.setMenu === 'function',
    setNativeMenu: (menus) => b?.setMenu?.(menus),
    onNativeMenuClick: (listener) => b?.onMenuClick?.(listener) ?? (() => {}),
    splashProgress: (value, status) => b?.splash?.(status === undefined ? { progress: value } : { progress: value, status } satisfies M3SplashUpdate),
    splashDone: () => b?.splashDone?.(),
    rememberSplashColors: () => { if (b) sendSplashColors(b) },
  }
}

/** For tests: forget the fetched state */
export function _resetElectronWindow() {
  stop()
  users = 0
  started = null
  ready.value = false
  controls.value = 'native'
  platform.value = ''
  titleBarHeight.value = DEFAULT_TITLE_BAR_HEIGHT
  maximized.value = false
  fullscreen.value = false
  focused.value = true
  accentColor.value = null
}
