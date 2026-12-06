/**
 * The contract between the three sides: main (`@m3ui-vue/electron/main`), preload (`/preload`) and the renderer
 * (`@m3ui-vue/electron`). Types and IPC channel names only, no runtime dependency on either side.
 */

/**
 * Who draws the window buttons.
 * - `native`: the system does (`titleBarStyle: 'hidden'` + `titleBarOverlay`): Windows 11 snap layouts, macOS
 *   traffic lights, Linux's own buttons; their colors follow the M3 theme live.
 * - `custom`: a frameless window (`frame: false`) and MTitleBar draws M3 buttons (or traffic lights) itself.
 */
export type M3Controls = 'native' | 'custom'

/** What the main process says about the window, once, when the renderer asks */
export interface M3WindowInfo {
  controls: M3Controls
  /** `process.platform` of the main process: `'darwin'`, `'win32'`, `'linux'`… */
  platform: string
  /** Height of the title bar in px (also the native overlay's height) */
  titleBarHeight: number
  state: M3WindowState
  /** The system accent color as `#rrggbb` (Windows and macOS), or null where there's none */
  accentColor: string | null
}

/** The window's state, sent again on every change */
export interface M3WindowState {
  maximized: boolean
  fullscreen: boolean
  focused: boolean
}

export type M3WindowAction = 'minimize' | 'toggle-maximize' | 'close'

/** Colors of the native buttons (Windows/Linux `titleBarOverlay`), as hex */
export interface M3OverlayColors {
  color: string
  symbolColor: string
}

/** What the preload exposes to the page (`window.m3ui` by default) */
export interface M3Bridge {
  /** Resolves with the window's mode and state */
  info(): Promise<M3WindowInfo>
  /** Calls `listener` on every state change; returns the unsubscribe */
  onState(listener: (state: M3WindowState) => void): () => void
  action(action: M3WindowAction): void
  /** Recolors the native buttons (ignored with `custom` controls and on macOS, whose traffic lights are fixed) */
  setOverlay(colors: M3OverlayColors): void
  /** Native UI theme (dialogs, context menus, scrollbars, the frame): `nativeTheme.themeSource` */
  setTheme(theme: M3NativeTheme): void
  /** Taskbar / dock progress, 0–1; `null` removes it, `'indeterminate'` for an unknown amount (Windows) */
  setProgress(value: number | 'indeterminate' | null): void
  /** Badge count on the dock / launcher icon (macOS, Linux Unity launchers); 0 removes it */
  setBadge(count: number): void
  /** Flashes the taskbar button / bounces the dock icon until the window gets focus */
  attention(): void
  /** Calls `listener` when the system accent color changes; returns the unsubscribe */
  onAccent(listener: (color: string | null) => void): () => void
  /** The app's menus in macOS's menu bar (ignored elsewhere); `null` puts back the menu the app had */
  setMenu(menus: M3NativeMenu[] | null): void
  /** Calls `listener` with the `id` of a native menu item when it's chosen; returns the unsubscribe */
  onMenuClick(listener: (id: number) => void): () => void
  /** Updates the bootsplash (`createSplash()` in the main process) while the app loads */
  splash?(update: M3SplashUpdate): void
  /** Tells the bootsplash this window is ready (`handoff(win, { waitForRenderer: true })`) */
  splashDone?(): void
  /** Remembers the theme's colors for the next launch's bootsplash */
  splashColors?(scheme: 'light' | 'dark', colors: Record<string, string>): void
}

/** A menu of the native menu bar (macOS), as MTitleBar sends its `menus`: plain data, the clicks come back by id */
export interface M3NativeMenu {
  label: string
  enabled: boolean
  items: M3NativeMenuItem[]
}

export type M3NativeMenuItem =
  | { type: 'separator' }
  | { type: 'submenu'; label: string; enabled: boolean; items: M3NativeMenuItem[] }
  | { type: 'normal' | 'checkbox'; id: number; label: string; enabled: boolean; checked?: boolean; accelerator?: string }

export type M3NativeTheme = 'light' | 'dark' | 'system'

export const IPC = {
  info: 'm3ui:info',
  state: 'm3ui:state',
  action: 'm3ui:action',
  overlay: 'm3ui:overlay',
  theme: 'm3ui:theme',
  progress: 'm3ui:progress',
  badge: 'm3ui:badge',
  attention: 'm3ui:attention',
  accent: 'm3ui:accent',
  menu: 'm3ui:menu',
  menuClick: 'm3ui:menu-click',
  splash: 'm3ui:splash',
  splashDone: 'm3ui:splash-done',
  splashColors: 'm3ui:splash-colors',
} as const

/** A change to the bootsplash: the bar (0–1, null for indeterminate) and/or the status line */
export interface M3SplashUpdate {
  progress?: number | null
  status?: string
}

/** The default key the bridge is exposed under (`window.m3ui`) */
export const BRIDGE_KEY = 'm3ui'

/** Default title bar height: Windows 11 caption buttons are 32px, GNOME header bars ~46px; 40 sits between */
export const DEFAULT_TITLE_BAR_HEIGHT = 40
