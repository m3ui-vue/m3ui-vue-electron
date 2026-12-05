import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EventEmitter } from 'node:events'

// A fake `electron` main side: ipcMain records its handlers, BrowserWindow is an EventEmitter with the window API
const handlers = new Map<string, (...a: any[]) => any>()
vi.mock('electron', () => ({
  ipcMain: {
    handle: (ch: string, fn: any) => handlers.set(ch, fn),
    on: (ch: string, fn: any) => handlers.set(ch, fn),
  },
  BrowserWindow: class {},
}))

const { m3WindowOptions, setupM3Window } = await import('../main')
const { IPC } = await import('../shared')
const preload = await import('../preload')

let nextId = 1
function fakeWindow() {
  const w = new EventEmitter() as any
  w.state = { max: false, full: false, focus: true }
  w.webContents = { id: nextId++, send: vi.fn() }
  w.isDestroyed = () => false
  w.isMaximized = () => w.state.max
  w.isFullScreen = () => w.state.full
  w.isFocused = () => w.state.focus
  w.minimize = vi.fn()
  w.maximize = vi.fn(() => { w.state.max = true; w.emit('maximize') })
  w.unmaximize = vi.fn(() => { w.state.max = false; w.emit('unmaximize') })
  w.setFullScreen = vi.fn()
  w.close = vi.fn()
  w.setTitleBarOverlay = vi.fn()
  return w
}
const from = (w: any) => ({ sender: w.webContents })

describe('m3WindowOptions', () => {
  const platform = process.platform
  beforeEach(() => Object.defineProperty(process, 'platform', { value: platform }))

  it('native: hidden title bar with a colored overlay at the bar height', () => {
    Object.defineProperty(process, 'platform', { value: 'win32' })
    const o = m3WindowOptions({ titleBarHeight: 36, overlay: { color: '#112233' } })
    expect(o.titleBarStyle).toBe('hidden')
    expect(o.titleBarOverlay).toEqual({ color: '#112233', symbolColor: '#49454f', height: 36 })
    expect(o.frame).toBeUndefined()
  })

  it('native on macOS keeps the traffic lights, centered in the bar', () => {
    Object.defineProperty(process, 'platform', { value: 'darwin' })
    const o = m3WindowOptions()
    expect(o.titleBarOverlay).toBe(true)
    expect(o.trafficLightPosition).toEqual({ x: 14, y: 12 })
  })

  it('custom: frameless', () => {
    expect(m3WindowOptions({ controls: 'custom' })).toEqual({ frame: false })
  })
})

describe('setupM3Window', () => {
  it('answers info, runs the buttons and sends state changes', async () => {
    const w = fakeWindow()
    setupM3Window(w, { controls: 'custom', titleBarHeight: 44 })
    expect(await handlers.get(IPC.info)!(from(w))).toEqual({
      controls: 'custom', platform: process.platform, titleBarHeight: 44, state: { maximized: false, fullscreen: false, focused: true },
    })
    handlers.get(IPC.action)!(from(w), 'toggle-maximize')
    expect(w.maximize).toHaveBeenCalled()
    expect(w.webContents.send).toHaveBeenLastCalledWith(IPC.state, { maximized: true, fullscreen: false, focused: true })
    handlers.get(IPC.action)!(from(w), 'toggle-maximize')
    expect(w.unmaximize).toHaveBeenCalled()
    handlers.get(IPC.action)!(from(w), 'minimize')
    handlers.get(IPC.action)!(from(w), 'close')
    expect(w.minimize).toHaveBeenCalled()
    expect(w.close).toHaveBeenCalled()
  })

  it('recolors the native overlay, once per change, and never for custom windows or bad colors', () => {
    Object.defineProperty(process, 'platform', { value: 'linux' })
    const w = fakeWindow()
    setupM3Window(w, { controls: 'native' })
    const send = handlers.get(IPC.overlay)!
    send(from(w), { color: '#ffffff', symbolColor: '#000000' })
    send(from(w), { color: '#ffffff', symbolColor: '#000000' })
    send(from(w), { color: 'red', symbolColor: '#000000' })
    expect(w.setTitleBarOverlay).toHaveBeenCalledTimes(1)
    expect(w.setTitleBarOverlay).toHaveBeenCalledWith({ color: '#ffffff', symbolColor: '#000000', height: 40 })

    const c = fakeWindow()
    setupM3Window(c, { controls: 'custom' })
    send(from(c), { color: '#ffffff', symbolColor: '#000000' })
    expect(c.setTitleBarOverlay).not.toHaveBeenCalled()
  })

  it('forgets a window when it closes', async () => {
    const w = fakeWindow()
    setupM3Window(w)
    w.emit('closed')
    expect(await handlers.get(IPC.info)!(from(w))).toBeNull()
  })
})

describe('preload', () => {
  it('keeps its own copy of the channel names equal to shared.ts', async () => {
    const shared = await import('../shared')
    expect(preload._IPC).toEqual(shared.IPC)
    expect(preload._BRIDGE_KEY).toBe(shared.BRIDGE_KEY)
  })
})
