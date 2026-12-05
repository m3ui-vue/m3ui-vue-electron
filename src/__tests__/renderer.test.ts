import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import MTitleBar from '../renderer/MTitleBar.vue'
import { useElectronWindow, _resetElectronWindow } from '../renderer/useElectronWindow'
import type { M3Bridge, M3WindowInfo, M3WindowState } from '../shared'

function fakeBridge(info: Partial<M3WindowInfo> = {}) {
  let listener: ((s: M3WindowState) => void) | null = null
  const bridge = {
    info: vi.fn(async () => ({ controls: 'custom', platform: 'linux', titleBarHeight: 40, state: { maximized: false, fullscreen: false, focused: true }, ...info })),
    onState: vi.fn((l: (s: M3WindowState) => void) => { listener = l; return () => { listener = null } }),
    action: vi.fn(),
    setOverlay: vi.fn(),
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
})
