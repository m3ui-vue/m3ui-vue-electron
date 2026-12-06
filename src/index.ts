// The renderer side of @m3ui-vue/electron (`/main` and `/preload` are the other two)
export { default as MTitleBar } from './renderer/MTitleBar.vue'
export { useElectronWindow } from './renderer/useElectronWindow'
export type { ElectronWindow } from './renderer/useElectronWindow'
export type { M3Bridge, M3Controls, M3NativeTheme, M3OverlayColors, M3SplashUpdate, M3WindowAction, M3WindowInfo, M3WindowState } from './shared'
export type { M3SplashColors, M3SplashIndicator, M3SplashPreset } from './splashHtml'
