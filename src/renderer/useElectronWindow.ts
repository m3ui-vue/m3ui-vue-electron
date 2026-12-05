import { computed, onScopeDispose, readonly, ref, getCurrentScope, type ComputedRef, type Ref } from 'vue'
import { BRIDGE_KEY, DEFAULT_TITLE_BAR_HEIGHT, type M3Bridge, type M3Controls, type M3OverlayColors, type M3WindowState } from '../shared'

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
  minimize(): void
  toggleMaximize(): void
  close(): void
  /** Recolors the native buttons (MTitleBar does it from the theme; for a bar of your own) */
  setOverlay(colors: M3OverlayColors): void
}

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
let users = 0
let unsubscribe: (() => void) | null = null
let started: Promise<void> | null = null

function apply(s: M3WindowState) {
  maximized.value = s.maximized
  fullscreen.value = s.fullscreen
  focused.value = s.focused
}

function start(b: M3Bridge) {
  if (!unsubscribe) unsubscribe = b.onState(apply)
  started ??= b.info().then((info) => {
    if (!info) return
    controls.value = info.controls
    platform.value = info.platform
    titleBarHeight.value = info.titleBarHeight
    apply(info.state)
    ready.value = true
  }).catch(() => { started = null })
}

function stop() {
  unsubscribe?.()
  unsubscribe = null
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
    minimize: () => b?.action('minimize'),
    toggleMaximize: () => b?.action('toggle-maximize'),
    close: () => b?.action('close'),
    setOverlay: (colors) => b?.setOverlay(colors),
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
}
