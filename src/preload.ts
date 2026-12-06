/**
 * `@m3ui-vue/electron/preload`: exposes the bridge MTitleBar talks through.
 *
 * ```ts
 * // preload.ts (bundled, as electron-vite does)
 * import { exposeM3UI } from '@m3ui-vue/electron/preload'
 * exposeM3UI()
 * ```
 *
 * A sandboxed preload can't `require` npm packages at runtime: bundle it, or paste `createM3Bridge()`'s body (it only
 * needs `ipcRenderer`).
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { M3Bridge, M3SplashUpdate, M3NativeMenu, M3NativeTheme, M3OverlayColors, M3WindowAction, M3WindowState } from './shared'

// Copies of shared.ts's constants (a test keeps them equal): with no runtime import, the built preload is one
// self-contained file, which a sandboxed preload needs (it can only `require('electron')`)
const IPC = {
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
const BRIDGE_KEY = 'm3ui'
export { IPC as _IPC, BRIDGE_KEY as _BRIDGE_KEY }

export type { M3Bridge } from './shared'

/** The bridge itself, to expose it yourself (it must end up as `window.m3ui`) */
export function createM3Bridge(): M3Bridge {
  return {
    info: () => ipcRenderer.invoke(IPC.info),
    onState(listener: (state: M3WindowState) => void) {
      const handler = (_e: IpcRendererEvent, state: M3WindowState) => listener(state)
      ipcRenderer.on(IPC.state, handler)
      return () => { ipcRenderer.removeListener(IPC.state, handler) }
    },
    action: (action: M3WindowAction) => ipcRenderer.send(IPC.action, action),
    setOverlay: (colors: M3OverlayColors) => ipcRenderer.send(IPC.overlay, { color: colors.color, symbolColor: colors.symbolColor }),
    setTheme: (theme: M3NativeTheme) => ipcRenderer.send(IPC.theme, theme),
    setProgress: (value: number | 'indeterminate' | null) => ipcRenderer.send(IPC.progress, value),
    setBadge: (count: number) => ipcRenderer.send(IPC.badge, count),
    attention: () => ipcRenderer.send(IPC.attention),
    onAccent(listener: (color: string | null) => void) {
      const handler = (_e: IpcRendererEvent, color: string | null) => listener(color)
      ipcRenderer.on(IPC.accent, handler)
      return () => { ipcRenderer.removeListener(IPC.accent, handler) }
    },
    setMenu: (menus: M3NativeMenu[] | null) => ipcRenderer.send(IPC.menu, menus),
    onMenuClick(listener: (id: number) => void) {
      const handler = (_e: IpcRendererEvent, id: number) => listener(id)
      ipcRenderer.on(IPC.menuClick, handler)
      return () => { ipcRenderer.removeListener(IPC.menuClick, handler) }
    },
    splash: (update: M3SplashUpdate) => ipcRenderer.send(IPC.splash, { progress: update.progress, status: update.status }),
    splashDone: () => ipcRenderer.send(IPC.splashDone),
    splashColors: (scheme: 'light' | 'dark', colors: Record<string, string>) => ipcRenderer.send(IPC.splashColors, scheme, { ...colors }),
  }
}

/**
 * Exposes the bridge as `window.m3ui`, where `useElectronWindow()` and MTitleBar look for it. Uses `contextBridge`
 * when context isolation is on (the default), a plain global otherwise.
 */
export function exposeM3UI(): void {
  const bridge = createM3Bridge()
  if (process.contextIsolated) contextBridge.exposeInMainWorld(BRIDGE_KEY, bridge)
  else (globalThis as unknown as Record<string, unknown>)[BRIDGE_KEY] = bridge
}
