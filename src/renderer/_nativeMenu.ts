import type { MenuBarItem, MenuBarMenu } from '@m3ui-vue/m3ui-vue'
import type { M3NativeMenu, M3NativeMenuItem } from '../shared'

/**
 * MMenuBar's shortcut hint (`'Ctrl+S'`, `'⌘S'`) as an Electron accelerator: Ctrl and ⌘ become `CmdOrCtrl`. A native
 * menu binds it: the key runs the item's `onSelect`.
 */
export function acceleratorOf(shortcut?: string): string | undefined {
  if (!shortcut) return undefined
  const tokens = shortcut.replace(/([⌘⇧⌥⌃])/g, '$1+').split('+').map((t) => t.trim()).filter(Boolean)
  const names: Record<string, string> = { '⌘': 'CmdOrCtrl', '⌃': 'CmdOrCtrl', '⇧': 'Shift', '⌥': 'Alt' }
  return tokens.map((t) => names[t] ?? (/^(ctrl|control|cmd|command)$/i.test(t) ? 'CmdOrCtrl' : /^option$/i.test(t) ? 'Alt' : t)).join('+')
}

/**
 * The menus as plain data for the main process, and what each id stands for (the item and its menu's index), to run
 * it when main says it was clicked
 */
export function serializeMenus(menus: MenuBarMenu[]): { data: M3NativeMenu[]; picks: Map<number, [MenuBarItem, number]> } {
  const picks = new Map<number, [MenuBarItem, number]>()
  let next = 1
  const items = (list: MenuBarItem[], menu: number): M3NativeMenuItem[] => list.map((i): M3NativeMenuItem => {
    if (i.divider) return { type: 'separator' }
    const label = i.label ?? ''
    if (i.children) return { type: 'submenu', label, enabled: !i.disabled, items: items(i.children, menu) }
    const id = next++
    picks.set(id, [i, menu])
    // A check mark for both: a radio item would make macOS uncheck its neighbors on its own
    const check = i.checked !== undefined || i.selected !== undefined
    return { type: check ? 'checkbox' : 'normal', id, label, enabled: !i.disabled, ...(check ? { checked: !!(i.checked ?? i.selected) } : {}), accelerator: acceleratorOf(i.shortcut) }
  })
  return { data: menus.map((m, i) => ({ label: m.label, enabled: !m.disabled, items: items(m.items, i) })), picks }
}
