import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// A fake `electron` main side: ipcMain records its handlers, BrowserWindow is an EventEmitter with the window API
const handlers = new Map<string, (...a: any[]) => any>()
const userData = mkdtempSync(join(tmpdir(), 'm3e-'))
const electron = vi.hoisted(() => ({
  nativeTheme: { themeSource: 'system' },
  app: { getPath: () => '', setBadgeCount: (n: number) => { void n }, dock: undefined as unknown },
  shell: { openExternal: (u: string) => Promise.resolve(void u) },
  accent: '3366ccff',
  Menu: {
    current: 'original' as unknown,
    getApplicationMenu() { return this.current },
    setApplicationMenu(m: unknown) { this.current = m },
    buildFromTemplate: (t: unknown[]) => ({ template: t }),
  },
}))
vi.mock('electron', () => ({
  ipcMain: {
    handle: (ch: string, fn: any) => handlers.set(ch, fn),
    on: (ch: string, fn: any) => handlers.set(ch, fn),
  },
  BrowserWindow: class {},
  nativeTheme: electron.nativeTheme,
  app: electron.app,
  shell: electron.shell,
  screen: { getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }] },
  systemPreferences: { getAccentColor: () => electron.accent, on: () => {} },
  Menu: electron.Menu,
}))
electron.app.getPath = () => userData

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
  w.setProgressBar = vi.fn()
  w.flashFrame = vi.fn()
  w.isMinimized = () => false
  w.getNormalBounds = () => ({ x: 10, y: 20, width: 800, height: 600 })
  w.webContents.getURL = () => 'http://localhost:5173/'
  w.webContents.setWindowOpenHandler = vi.fn((fn: any) => { w.openHandler = fn })
  w.webContents.on = vi.fn((ev: string, fn: any) => { if (ev === 'will-navigate') w.navigate = fn })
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
      accentColor: process.platform === 'win32' || process.platform === 'darwin' ? '#3366cc' : null,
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

describe('the rest of the window', () => {
  it('native theme follows the app choice, only valid ones', () => {
    const w = fakeWindow()
    setupM3Window(w)
    handlers.get(IPC.theme)!(from(w), 'dark')
    expect(electron.nativeTheme.themeSource).toBe('dark')
    handlers.get(IPC.theme)!(from(w), 'purple')
    expect(electron.nativeTheme.themeSource).toBe('dark')
  })

  it('taskbar progress, clamped; null removes it; badge count', () => {
    const w = fakeWindow()
    setupM3Window(w)
    const badge = vi.spyOn(electron.app, 'setBadgeCount')
    handlers.get(IPC.progress)!(from(w), 1.4)
    handlers.get(IPC.progress)!(from(w), 'indeterminate')
    handlers.get(IPC.progress)!(from(w), null)
    expect(w.setProgressBar.mock.calls).toEqual([[1], [2, { mode: 'indeterminate' }], [-1]])
    handlers.get(IPC.badge)!(from(w), 3.7)
    expect(badge).toHaveBeenLastCalledWith(3)
  })

  it('attention flashes an unfocused window until it gets focus', () => {
    Object.defineProperty(process, 'platform', { value: 'win32' })
    const w = fakeWindow()
    setupM3Window(w)
    w.state.focus = false
    handlers.get(IPC.attention)!(from(w))
    expect(w.flashFrame).toHaveBeenLastCalledWith(true)
    w.emit('focus')
    expect(w.flashFrame).toHaveBeenLastCalledWith(false)
  })

  it('outside links go to the browser; same-origin navigation stays', () => {
    const open = vi.spyOn(electron.shell, 'openExternal')
    const w = fakeWindow()
    setupM3Window(w)
    expect(w.openHandler({ url: 'https://m3ui.dev' })).toEqual({ action: 'deny' })
    expect(open).toHaveBeenLastCalledWith('https://m3ui.dev')
    const e = { preventDefault: vi.fn() }
    w.navigate(e, 'http://localhost:5173/settings')
    expect(e.preventDefault).not.toHaveBeenCalled()
    w.navigate(e, 'https://github.com')
    expect(e.preventDefault).toHaveBeenCalled()
    expect(open).toHaveBeenLastCalledWith('https://github.com')
  })

  it('remembers bounds: saved on close, restored (and maximized) next time; off-screen loses the position', () => {
    const w = fakeWindow()
    setupM3Window(w, { rememberBounds: 'editor' })
    w.state.max = true
    w.emit('close')
    const file = join(userData, 'm3-window-editor.json')
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ x: 10, y: 20, width: 800, height: 600, maximized: true })
    expect(m3WindowOptions({ rememberBounds: 'editor', controls: 'custom' })).toEqual({ x: 10, y: 20, width: 800, height: 600, frame: false })
    const next = fakeWindow()
    setupM3Window(next, { rememberBounds: 'editor' })
    expect(next.maximize).toHaveBeenCalled()
    writeFileSync(file, JSON.stringify({ x: 5000, y: 5000, width: 700, height: 500, maximized: false }))
    expect(m3WindowOptions({ rememberBounds: 'editor', controls: 'custom' })).toEqual({ width: 700, height: 500, frame: false })
  })
})

describe('preload', () => {
  it('keeps its own copy of the channel names equal to shared.ts', async () => {
    const shared = await import('../shared')
    expect(preload._IPC).toEqual(shared.IPC)
    expect(preload._BRIDGE_KEY).toBe(shared.BRIDGE_KEY)
  })
})

describe('native menus (macOS)', () => {
  it('builds the menu bar from the page\'s menus, app and Edit menus first, clicks go back by id', () => {
    Object.defineProperty(process, 'platform', { value: 'darwin' })
    const w = fakeWindow()
    w.webContents.isDestroyed = () => false
    setupM3Window(w)
    handlers.get(IPC.menu)!(from(w), [{ label: 'File', enabled: true, items: [{ type: 'normal', id: 7, label: 'New', enabled: true, accelerator: 'CmdOrCtrl+N' }, { type: 'separator' }] }])
    const t = (electron.Menu.current as any).template
    expect(t[0]).toEqual({ role: 'appMenu' })
    expect(t[1]).toEqual({ role: 'editMenu' })
    expect(t[2].label).toBe('File')
    t[2].submenu[0].click()
    expect(w.webContents.send).toHaveBeenCalledWith(IPC.menuClick, 7)
    handlers.get(IPC.menu)!(from(w), [{ label: 'Editar', enabled: true, items: [] }])
    expect((electron.Menu.current as any).template.map((m: any) => m.role ?? m.label)).toEqual(['appMenu', 'Editar'])
    handlers.get(IPC.menu)!(from(w), null)
    expect(electron.Menu.current).toBe('original')
  })

  it('does nothing elsewhere', () => {
    Object.defineProperty(process, 'platform', { value: 'linux' })
    const w = fakeWindow()
    setupM3Window(w)
    electron.Menu.current = 'original'
    handlers.get(IPC.menu)!(from(w), [{ label: 'File', enabled: true, items: [] }])
    expect(electron.Menu.current).toBe('original')
  })
})
