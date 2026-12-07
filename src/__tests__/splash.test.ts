import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// A fake `electron` main side: BrowserWindow records what the splash does to its window
const handlers = new Map<string, (...a: any[]) => any>()
const userData = mkdtempSync(join(tmpdir(), 'm3e-splash-'))
const state = vi.hoisted(() => ({ windows: [] as any[], dark: false }))

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  class BrowserWindow extends EventEmitter {
    static fromWebContents = (wc: any) => state.windows.find((w) => w.webContents === wc) ?? null
    opts: any
    id: number
    visible = false
    destroyed = false
    url = ''
    scripts: string[] = []
    webContents: any
    constructor(opts: any) {
      super()
      this.opts = opts
      this.id = state.windows.length + 1
      this.webContents = Object.assign(new EventEmitter(), {
        isLoading: () => false,
        executeJavaScript: (code: string) => { this.scripts.push(code); return Promise.resolve() },
      })
      state.windows.push(this)
    }
    loadURL(url: string) { this.url = url; return Promise.resolve() }
    show() { this.visible = true }
    focus() {}
    isVisible() { return this.visible }
    isDestroyed() { return this.destroyed }
    destroy() { this.destroyed = true; this.emit('closed') }
    setMenu() {}
  }
  return {
    BrowserWindow,
    ipcMain: { handle: (ch: string, fn: any) => handlers.set(ch, fn), on: (ch: string, fn: any) => handlers.set(ch, fn) },
    nativeTheme: { get shouldUseDarkColors() { return state.dark }, themeSource: 'system' },
    app: { getPath: () => userData, getName: () => 'Acme' },
  }
})

const { createSplash, rememberSplashColors } = await import('../splash')
const { IPC } = await import('../shared')
const { splashHtml, SPLASH_BASELINE } = await import('../splashHtml')

const html = (w: any) => decodeURIComponent(w.url.replace(/^data:text\/html;charset=utf-8,/, ''))

beforeEach(() => {
  state.windows.length = 0
  state.dark = false
  rmSync(join(userData, 'm3-splash.json'), { force: true })
})
afterEach(() => vi.useRealTimers())

describe('createSplash', () => {
  it('opens a frameless window with the page inline, shown once painted', () => {
    const s = createSplash({ title: 'Acme', status: 'Starting…', footer: 'v1.2.3' })
    const w = s.window as any
    expect(w.opts).toMatchObject({ frame: false, show: false, resizable: false, width: 300, height: 340 })
    expect(w.url.startsWith('data:text/html')).toBe(true)
    const page = html(w)
    expect(page).toContain('<h1>Acme</h1>')
    expect(page).toContain('Starting…')
    expect(page).toContain('v1.2.3')
    // No logo: the initial
    expect(page).toContain('class="logo initial"')
    expect(page).toContain('bar indet')
    expect(w.visible).toBe(false)
    w.emit('ready-to-show')
    expect(w.visible).toBe(true)
  })

  it('takes the scheme from the system, the given colors, then the remembered ones', () => {
    state.dark = true
    let page = html(createSplash({ title: 'A' }).window)
    expect(page).toContain(`--primary:${SPLASH_BASELINE.dark.primary}`)
    page = html(createSplash({ title: 'A', colors: { dark: { primary: '#ff0000' } } }).window)
    expect(page).toContain('--primary:#ff0000')
    rememberSplashColors('dark', { primary: 'rgb(1, 2, 3)', surface: 'red;}</style><script>' })
    page = html(createSplash({ title: 'A', colors: { primary: '#ff0000' } }).window)
    expect(page).toContain('--primary:rgb(1, 2, 3)')
    // Not a CSS color: dropped
    expect(page).not.toContain('</style><script>')
    expect(html(createSplash({ title: 'A', remember: false, theme: 'light' }).window)).toContain(`--primary:${SPLASH_BASELINE.light.primary}`)
  })

  it('remembers the colors the page sends', () => {
    createSplash({})
    handlers.get(IPC.splashColors)!({}, 'light', { primary: '#123456', bogus: '#fff' })
    expect(JSON.parse(readFileSync(join(userData, 'm3-splash.json'), 'utf8'))).toEqual({ light: { primary: '#123456' }, last: 'light' })
    handlers.get(IPC.splashColors)!({}, 'purple', { primary: '#000000' })
    expect(Object.keys(JSON.parse(readFileSync(join(userData, 'm3-splash.json'), 'utf8')))).toEqual(['light', 'last'])
  })

  it('opens in the scheme the app last showed: nativeTheme still says light on Linux when it opens', () => {
    state.dark = false
    // A file from an older version, without `last`: its only scheme
    writeFileSync(join(userData, 'm3-splash.json'), JSON.stringify({ dark: { primary: '#adc6ff' } }))
    expect(html(createSplash({ title: 'A' }).window)).toContain('--primary:#adc6ff')
    rememberSplashColors('dark', { primary: '#b1d36b' })
    expect(html(createSplash({ title: 'A' }).window)).toContain('--primary:#b1d36b')
    // An app set to light on a dark system: light
    state.dark = true
    rememberSplashColors('light', { primary: '#4c6700' })
    expect(html(createSplash({ title: 'A' }).window)).toContain('--primary:#4c6700')
    // An explicit theme still wins; without remembering, the system's
    expect(html(createSplash({ title: 'A', theme: 'dark' }).window)).toContain('--primary:#b1d36b')
    expect(html(createSplash({ title: 'A', remember: false }).window)).toContain(`--primary:${SPLASH_BASELINE.dark.primary}`)
  })

  it('updates the bar and the status from main and from the page', () => {
    const s = createSplash({})
    const w = s.window as any
    s.progress(0.4, 'Loading')
    handlers.get(IPC.splash)!({}, { progress: 'x', status: 7 })
    s.status('Almost')
    expect(w.scripts).toEqual([
      'window.m3splash&&window.m3splash.set({"progress":0.4,"status":"Loading"})',
      'window.m3splash&&window.m3splash.set({"progress":null})',
      'window.m3splash&&window.m3splash.set({"status":"Almost"})',
    ])
  })

  it('hands over once the app window is ready and minDuration has passed, then closes', async () => {
    vi.useFakeTimers()
    const s = createSplash({ minDuration: 700 })
    const splash = s.window as any
    splash.emit('ready-to-show')
    const { BrowserWindow } = await import('electron')
    const win = new (BrowserWindow as any)({ show: false })
    const done = s.handoff(win)
    win.emit('ready-to-show')
    await vi.advanceTimersByTimeAsync(100)
    expect(win.visible).toBe(false)
    await vi.advanceTimersByTimeAsync(700)
    await done
    expect(win.visible).toBe(true)
    expect(splash.scripts.at(-1)).toContain('exit()')
    expect(splash.destroyed).toBe(true)
  })

  it('waits for the page with waitForRenderer, even when it said so before handoff()', async () => {
    const s = createSplash({ minDuration: 0 })
    ;(s.window as any).emit('ready-to-show')
    const { BrowserWindow } = await import('electron')
    const win = new (BrowserWindow as any)({ show: false })
    handlers.get(IPC.splashDone)!({ sender: win.webContents })
    await s.handoff(win, { waitForRenderer: true })
    expect(win.visible).toBe(true)

    const s2 = createSplash({ minDuration: 0 })
    ;(s2.window as any).emit('ready-to-show')
    const win2 = new (BrowserWindow as any)({ show: false })
    const p = s2.handoff(win2, { waitForRenderer: true })
    win2.emit('ready-to-show')
    await new Promise((r) => setTimeout(r, 10))
    expect(win2.visible).toBe(false)
    handlers.get(IPC.splashDone)!({ sender: win2.webContents })
    await p
    expect(win2.visible).toBe(true)
  })

  it('closes when the app window closes before it was ready', async () => {
    const s = createSplash({})
    ;(s.window as any).emit('ready-to-show')
    const { BrowserWindow } = await import('electron')
    const win = new (BrowserWindow as any)({ show: false })
    const p = s.handoff(win)
    win.destroy()
    await p
    expect((s.window as any).destroyed).toBe(true)
  })

  it('takes each preset\'s window size unless given, and the indicator', () => {
    const banner = createSplash({ preset: 'banner', indicator: 'linear' }).window as any
    expect(banner.opts).toMatchObject({ width: 520, height: 280 })
    expect(html(banner)).toContain('<body class="p-banner i-linear">')
    expect((createSplash({ preset: 'minimal', width: 200 }).window as any).opts).toMatchObject({ width: 200, height: 240 })
    // An unknown preset is the classic one
    expect(html(createSplash({ preset: 'bogus' as any }).window)).toContain('p-classic')
  })

  it('fills the bar over `duration` and stays at least that long', async () => {
    vi.useFakeTimers()
    try {
      const s = createSplash({ duration: 3000 })
      expect(html(s.window)).toContain('if (3000 > 0)')
      const { BrowserWindow } = await import('electron')
      const target = new (BrowserWindow as any)({ show: false })
      ;(s.window as any).emit('ready-to-show')
      let done = false
      void s.handoff(target).then(() => { done = true })
      target.emit('ready-to-show')
      await vi.advanceTimersByTimeAsync(2900)
      expect(target.isVisible()).toBe(false)
      await vi.advanceTimersByTimeAsync(400)
      expect(target.isVisible()).toBe(true)
      await vi.advanceTimersByTimeAsync(500)
      expect(done).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('reads a logo file into the page', () => {
    const file = join(userData, 'logo.svg')
    writeFileSync(file, '<svg xmlns="http://www.w3.org/2000/svg"/>')
    expect(html(createSplash({ logo: file }).window)).toContain('src="data:image/svg+xml;base64,')
  })
})

describe('splashHtml', () => {
  it('every preset has its layout, size and logo size; the decoration only shows in the ones that use it', async () => {
    const { SPLASH_PRESETS, SPLASH_SIZES, SPLASH_LOGO_SIZES } = await import('../splashHtml')
    expect(SPLASH_PRESETS).toHaveLength(8)
    for (const preset of SPLASH_PRESETS) {
      const page = splashHtml({ title: 'A', logoSize: SPLASH_LOGO_SIZES[preset], status: '', progress: null, colors: SPLASH_BASELINE.dark, fontFamily: 'system-ui', rounded: true, footer: '', preset })
      expect(page).toContain(`<body class="p-${preset} `)
      expect(page).toContain(`.p-${preset} .card{grid-template:`)
      expect(SPLASH_SIZES[preset].width).toBeGreaterThan(0)
    }
    const page = splashHtml({ title: 'A', logoSize: 80, status: '', progress: null, colors: SPLASH_BASELINE.dark, fontFamily: 'system-ui', rounded: true, footer: '', preset: 'expressive' })
    expect(page).toContain('<div class="deco" aria-hidden="true"><svg class="shape"')
    expect(page).toMatch(/\.deco\{display:none/)
    // An unknown preset falls back to classic
    expect(splashHtml({ title: 'A', logoSize: 80, status: '', progress: null, colors: SPLASH_BASELINE.dark, fontFamily: 'system-ui', rounded: true, footer: '', preset: 'nope' as never })).toContain('<body class="p-classic ')
  })

  it('escapes the text and draws a determinate bar with its stop dot', () => {
    const page = splashHtml({ title: '<b>X</b>', logoSize: 96, status: '"hi"', progress: 0.5, colors: SPLASH_BASELINE.light, fontFamily: 'system-ui', rounded: true, footer: '' })
    expect(page).toContain('&#60;b&#62;X&#60;/b&#62;')
    expect(page).toContain('&#34;hi&#34;')
    expect(page).toContain('bar det')
    expect(page).toContain('--v:50%')
    expect(page).toContain('aria-valuenow="50"')
    expect(page).toContain('--radius:28px')
    expect(page).toContain('<body class="p-classic i-wavy">')
  })
})
