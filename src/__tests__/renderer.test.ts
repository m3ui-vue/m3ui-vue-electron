import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import MTitleBar from '../renderer/MTitleBar.vue'
import { useElectronWindow, _resetElectronWindow } from '../renderer/useElectronWindow'
import type { M3Bridge, M3WindowInfo, M3WindowState } from '../shared'

let clickListener: ((id: number) => void) | null = null
function fakeBridge(info: Partial<M3WindowInfo> = {}) {
  let listener: ((s: M3WindowState) => void) | null = null
  const bridge = {
    info: vi.fn(async (): Promise<M3WindowInfo> => ({ controls: 'custom', platform: 'linux', titleBarHeight: 40, state: { maximized: false, fullscreen: false, focused: true }, accentColor: null, ...info })),
    onState: vi.fn((l: (s: M3WindowState) => void) => { listener = l; return () => { listener = null } }),
    action: vi.fn(),
    setOverlay: vi.fn(),
    setTheme: vi.fn(),
    setProgress: vi.fn(),
    setBadge: vi.fn(),
    attention: vi.fn(),
    onAccent: vi.fn(() => () => {}),
    setMenu: vi.fn(),
    onMenuClick: vi.fn((l: (id: number) => void) => { clickListener = l; return () => { clickListener = null } }),
  } satisfies M3Bridge
  ;(window as any).m3ui = bridge
  return { bridge, push: (s: M3WindowState) => listener?.(s), listening: () => !!listener }
}

afterEach(() => {
  delete (window as any).m3ui
  _resetElectronWindow()
})

describe('useElectronWindow', () => {
  it('outside Electron: not ready, actions do nothing', () => {
    const w = useElectronWindow()
    expect(w.isElectron).toBe(false)
    expect(w.ready.value).toBe(false)
    expect(() => w.close()).not.toThrow()
  })

  it('reads the mode once and follows the state', async () => {
    const { bridge, push, listening } = fakeBridge({ platform: 'darwin', titleBarHeight: 36 })
    const Probe = defineComponent({ setup: () => { const w = useElectronWindow(); return () => h('i', `${w.ready.value}|${w.isMac.value}|${w.titleBarHeight.value}|${w.maximized.value}`) } })
    const a = mount(Probe)
    const b = mount(Probe)
    await flushPromises()
    expect(bridge.info).toHaveBeenCalledTimes(1)
    expect(a.text()).toBe('true|true|36|false')
    push({ maximized: true, fullscreen: false, focused: false })
    await flushPromises()
    expect(b.text()).toBe('true|true|36|true')
    a.unmount()
    expect(listening()).toBe(true)
    b.unmount()
    expect(listening()).toBe(false)
  })
})

describe('MTitleBar', () => {
  it('an image icon, or a Material Symbol', () => {
    expect(mount(MTitleBar, { props: { icon: '/icon.png' } }).find('.m3-title-bar-icon img').attributes('src')).toBe('/icon.png')
    expect(mount(MTitleBar, { props: { icon: 'deployed_code' } }).find('.m3-title-bar-icon img').exists()).toBe(false)
  })

  it('menus render as a menu bar and forward select', async () => {
    const w = mount(MTitleBar, { props: { menus: [{ label: 'File', items: [{ label: 'Open' }] }] }, attachTo: document.body })
    expect(w.find('[role="menubar"]').text()).toBe('File')
    await w.find('[role="menubar"] button').trigger('click')
    await flushPromises()
    ;[...document.body.querySelectorAll<HTMLElement>('.fixed button')].find((b) => b.textContent?.includes('Open'))!.click()
    expect((w.emitted('menu-select')?.[0]?.[0] as { label: string }).label).toBe('Open')
    w.unmount()
  })

  it('a preload older than the renderer (no setTheme…) doesn\'t break it', async () => {
    const { bridge } = fakeBridge()
    const old = bridge as Partial<M3Bridge>
    delete old.setTheme
    delete old.setProgress
    delete old.onAccent
    const errors: unknown[] = []
    const w = mount(MTitleBar, { props: { title: 'x' }, global: { config: { errorHandler: (e) => errors.push(e) } } })
    await flushPromises()
    useElectronWindow().setProgress(0.5)
    expect(errors).toEqual([])
    expect(w.text()).toContain('x')
  })

  it('menus below: their own row under the bar, none inline', () => {
    const menus = [{ label: 'File', items: [{ label: 'Open' }] }]
    const w = mount(MTitleBar, { props: { menus, menusPosition: 'below' } })
    expect(w.find('.m3-title-bar-area [role="menubar"]').exists()).toBe(false)
    expect(w.find('.m3-title-bar-menu-row [role="menubar"]').text()).toBe('File')
  })

  it('menus: compact is one ☰ button holding every menu; hidden renders none', async () => {
    const menus = [{ label: 'File', items: [{ label: 'Open' }] }, { label: 'Edit', items: [{ label: 'Undo' }] }]
    const w = mount(MTitleBar, { props: { menus, menusVisibility: 'compact' }, attachTo: document.body })
    const titles = w.findAll('[role="menubar"] [role="menuitem"]')
    expect(titles).toHaveLength(1)
    expect(titles[0]!.attributes('aria-label')).toBe('Application menu')
    await w.setProps({ menusVisibility: 'hidden' })
    expect(w.find('[role="menubar"]').exists()).toBe(false)
    w.unmount()
  })

  it('menus: toggle shows them on a lone Alt, hides them after a pick', async () => {
    const menus = [{ label: 'File', items: [{ label: 'Open' }] }]
    const w = mount(MTitleBar, { props: { menus, menusVisibility: 'toggle' }, attachTo: document.body })
    expect(w.find('[role="menubar"]').exists()).toBe(false)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt' }))
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt' }))
    await flushPromises()
    expect(w.find('[role="menubar"]').exists()).toBe(true)
    expect(document.activeElement?.textContent).toBe('File')
    await w.find('[role="menubar"] button').trigger('click')
    await flushPromises()
    ;[...document.body.querySelectorAll<HTMLElement>('.fixed button')].find((b) => b.textContent?.includes('Open'))!.click()
    await flushPromises()
    expect(w.emitted('menu-select')?.[0]?.[1]).toBe(0)
    expect(w.find('[role="menubar"]').exists()).toBe(false)
    // Alt pressed together with another key (Alt+F4…) doesn't toggle
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F4', altKey: true }))
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt' }))
    await flushPromises()
    expect(w.find('[role="menubar"]').exists()).toBe(false)
    w.unmount()
  })

  it('keeps the native theme on the app choice', async () => {
    const { bridge } = fakeBridge()
    mount(MTitleBar)
    await flushPromises()
    expect(bridge.setTheme).toHaveBeenCalled()
  })

  it('outside Electron: a plain bar with the title and no buttons', () => {
    const w = mount(MTitleBar, { props: { title: 'Notes' } })
    expect(w.text()).toContain('Notes')
    expect(w.findAll('button')).toHaveLength(0)
    expect(w.attributes('data-controls')).toBeUndefined()
  })

  it('custom controls: M3 buttons at the end that drive the window', async () => {
    const { bridge, push } = fakeBridge()
    const w = mount(MTitleBar, { props: { title: 'Notes' } })
    await flushPromises()
    const buttons = w.findAll('.m3-title-bar-btn')
    expect(buttons.map((b) => b.attributes('aria-label'))).toEqual(['Minimize', 'Maximize', 'Close'])
    expect(w.find('.m3-title-bar-side').classes()).not.toContain('m3-title-bar-controls-start')
    await buttons[1]!.trigger('click')
    expect(bridge.action).toHaveBeenLastCalledWith('toggle-maximize')
    push({ maximized: true, fullscreen: false, focused: true })
    await flushPromises()
    expect(w.findAll('.m3-title-bar-btn')[1]!.attributes('aria-label')).toBe('Restore')
    await buttons[2]!.trigger('click')
    expect(bridge.action).toHaveBeenLastCalledWith('close')
  })

  it('on macOS custom controls are traffic lights at the start, close first', async () => {
    fakeBridge({ platform: 'darwin' })
    const w = mount(MTitleBar, { props: { buttons: ['maximize', 'close'] } })
    await flushPromises()
    expect(w.find('.m3-title-bar-lights').exists()).toBe(true)
    expect(w.find('.m3-title-bar-side').classes()).toContain('m3-title-bar-controls-start')
    expect(w.findAll('.m3-title-bar-btn').map((b) => b.attributes('aria-label'))).toEqual(['Close', 'Maximize'])
  })

  it('double-click on the bar maximizes, not on its controls', async () => {
    const { bridge } = fakeBridge()
    const w = mount(MTitleBar, { slots: { end: '<button class="mine">x</button>' } })
    await flushPromises()
    await w.find('.mine').trigger('dblclick')
    expect(bridge.action).not.toHaveBeenCalled()
    await w.find('.m3-title-bar-title').trigger('dblclick')
    expect(bridge.action).toHaveBeenCalledWith('toggle-maximize')
  })

  it('#controls replaces the buttons and gets the actions', async () => {
    const { bridge } = fakeBridge()
    const w = mount(MTitleBar, { slots: { controls: `<template #controls="{ close }"><button class="own" @click="close">bye</button></template>` } })
    await flushPromises()
    expect(w.findAll('.m3-title-bar-btn')).toHaveLength(0)
    await w.find('.own').trigger('click')
    expect(bridge.action).toHaveBeenCalledWith('close')
  })

  it('native on macOS: the menus go to the menu bar, and a click there runs the item', async () => {
    const { bridge } = fakeBridge({ controls: 'native', platform: 'darwin' })
    const onSelect = vi.fn()
    const menus = [{ label: 'File', items: [{ label: 'New', shortcut: 'Ctrl+N', onSelect }, { divider: true }, { label: 'Wrap', checked: true }] }]
    const w = mount(MTitleBar, { props: { menus } })
    await flushPromises()
    expect(w.find('.m3-menu-bar').exists()).toBe(false)
    const sent = bridge.setMenu.mock.calls.at(-1)![0]!
    expect(sent).toEqual([{ label: 'File', enabled: true, items: [
      { type: 'normal', id: 1, label: 'New', enabled: true, accelerator: 'CmdOrCtrl+N' },
      { type: 'separator' },
      { type: 'checkbox', id: 2, label: 'Wrap', enabled: true, checked: true, accelerator: undefined },
    ] }])
    clickListener!(1)
    expect(onSelect).toHaveBeenCalled()
    expect(w.emitted('menu-select')![0]).toEqual([menus[0]!.items[0], 0])
    w.unmount()
    expect(bridge.setMenu).toHaveBeenLastCalledWith(null)
  })

  it('native on macOS with a preload older than 0.3.0: the menus stay in the bar', async () => {
    const { bridge } = fakeBridge({ controls: 'native', platform: 'darwin' })
    delete (bridge as Partial<typeof bridge>).setMenu
    const w = mount(MTitleBar, { props: { menus: [{ label: 'File', items: [{ label: 'New' }] }] } })
    await flushPromises()
    expect(w.find('.m3-menu-bar').exists()).toBe(true)
  })

  it('native on Windows/Linux: no system title bar to hold a menu, so the MMenuBar stays', async () => {
    const { bridge } = fakeBridge({ controls: 'native', platform: 'win32' })
    const w = mount(MTitleBar, { props: { menus: [{ label: 'File', items: [{ label: 'New' }] }] } })
    await flushPromises()
    expect(w.find('.m3-menu-bar').exists()).toBe(true)
    expect(bridge.setMenu).not.toHaveBeenCalled()
  })

  it('native controls: no buttons drawn, and the overlay gets the bar colors as hex', async () => {
    const { bridge } = fakeBridge({ controls: 'native', platform: 'win32' })
    // happy-dom doesn't resolve var(--color-*): give the bar and the symbol probe computed colors, a translucent bar
    // to check it's blended over the page
    const real = window.getComputedStyle
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
      const c = real(el)
      if (el.classList.contains('m3-title-bar')) return { ...c, backgroundColor: 'rgba(10, 20, 30, 0.5)' } as CSSStyleDeclaration
      if (el.classList.contains('m3-title-bar-probe')) return { ...c, color: 'rgb(73, 69, 79)' } as CSSStyleDeclaration
      if (el === document.body) return { ...c, backgroundColor: 'rgb(250, 250, 250)' } as CSSStyleDeclaration
      return c
    })
    const w = mount(MTitleBar, { attachTo: document.body })
    await flushPromises()
    expect(w.findAll('.m3-title-bar-btn')).toHaveLength(0)
    expect(w.classes()).toContain('m3-title-bar-native')
    expect(bridge.setOverlay).toHaveBeenCalled()
    expect(bridge.setOverlay.mock.calls.at(-1)![0]).toEqual({ color: '#82878c', symbolColor: '#49454f' })
    w.unmount()
    vi.restoreAllMocks()
  })

  it('native controls under an MSplash: the overlay takes its background, symbols too, then the bar again', async () => {
    const { bridge } = fakeBridge({ controls: 'native', platform: 'win32' })
    const real = window.getComputedStyle
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
      const c = real(el)
      if (el.classList.contains('m3-title-bar')) return { ...c, backgroundColor: 'rgb(10, 20, 30)' } as CSSStyleDeclaration
      if (el.classList.contains('m3-title-bar-probe')) return { ...c, color: 'rgb(73, 69, 79)' } as CSSStyleDeclaration
      if (el.classList.contains('m3-splash')) return { ...c, backgroundColor: 'rgb(254, 247, 255)' } as CSSStyleDeclaration
      return c
    })
    // What m3ui-vue's MSplash renders and marks while it's on screen
    const splash = document.createElement('div')
    splash.className = 'm3-splash'
    document.body.append(splash)
    document.documentElement.setAttribute('data-m3-splash', '')
    const w = mount(MTitleBar, { attachTo: document.body })
    await flushPromises()
    expect(bridge.setOverlay.mock.calls.at(-1)![0]).toEqual({ color: '#fef7ff', symbolColor: '#fef7ff' })
    splash.remove()
    document.documentElement.removeAttribute('data-m3-splash')
    await new Promise((r) => setTimeout(r, 50))
    expect(bridge.setOverlay.mock.calls.at(-1)![0]).toEqual({ color: '#0a141e', symbolColor: '#49454f' })
    w.unmount()
    vi.restoreAllMocks()
  })
})

describe('bootsplash from the page', () => {
  it('sends progress and done, and remembers the theme colors once they settle', async () => {
    vi.useFakeTimers()
    const { bridge } = fakeBridge()
    const splash = vi.fn()
    const splashDone = vi.fn()
    const splashColors = vi.fn()
    Object.assign(bridge, { splash, splashDone, splashColors })
    document.documentElement.style.setProperty('--color-primary', '#123456')
    document.documentElement.style.setProperty('--color-surface-container-low', '#fafafa')
    const Comp = defineComponent({ setup() { return { win: useElectronWindow() } }, render: () => h('div') })
    const w = mount(Comp)
    w.vm.win.splashProgress(0.5, 'Loading')
    w.vm.win.splashProgress(null)
    w.vm.win.splashDone()
    expect(splash.mock.calls).toEqual([[{ progress: 0.5, status: 'Loading' }], [{ progress: null }]])
    expect(splashDone).toHaveBeenCalledOnce()
    // Sent after the tokens settle, then again after a theme change
    await vi.advanceTimersByTimeAsync(900)
    expect(splashColors).toHaveBeenLastCalledWith('light', expect.objectContaining({ primary: '#123456', surface: '#fafafa' }))
    document.documentElement.classList.add('dark')
    await vi.advanceTimersByTimeAsync(900)
    expect(splashColors).toHaveBeenLastCalledWith('dark', expect.objectContaining({ primary: '#123456' }))
    // A change right before the window closes: sent as the page goes, not lost with the timer
    const calls = splashColors.mock.calls.length
    document.documentElement.style.setProperty('--color-primary', '#abcdef')
    await vi.advanceTimersByTimeAsync(100)
    window.dispatchEvent(new Event('pagehide'))
    expect(splashColors).toHaveBeenCalledTimes(calls + 1)
    expect(splashColors).toHaveBeenLastCalledWith('dark', expect.objectContaining({ primary: '#abcdef' }))
    // Nothing pending: closing sends nothing more
    window.dispatchEvent(new Event('pagehide'))
    await vi.advanceTimersByTimeAsync(900)
    expect(splashColors).toHaveBeenCalledTimes(calls + 1)
    w.unmount()
    document.documentElement.classList.remove('dark')
    document.documentElement.removeAttribute('style')
    vi.useRealTimers()
  })
})
