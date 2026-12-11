# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.6.0] - 2026-12-11

### Changed

- Works with `@m3ui-vue/m3ui-vue` 2 (peer `^1.13.0 || ^2.0.0`); tested with 2.0.2; the playground is on 2.0.2

## [0.5.0] - 2026-12-06

### Added

- Four more bootsplash presets: `spotlight` (the logo under a breathing glow of the primary, the bar along the bottom
  edge), `split` (landscape, a primary pane with the logo beside the name), `expressive` (the logo on a slowly turning
  M3 Expressive shape) and `aurora` (blurred color fields drifting behind a large name)
- MTitleBar: under an MSplash (m3ui-vue 1.18.0 marks `<html data-m3-splash>`), the native window buttons take the
  splash's color, symbols too, so they blend into it

### Fixed

- The bootsplash opens in the scheme the app last showed: on Linux `nativeTheme` still says light when it opens, so a
  dark app got the light colors (the baseline purple)
- A palette or theme picked right before closing the window is kept for the next bootsplash (it used to be lost with
  the 800ms wait)

## [0.4.0] - 2026-12-06

### Added

- Bootsplash: `createSplash()` (main) opens a small frameless window at once, with the app's logo and name, an M3
  progress indicator (wavy by default, or `indicator: 'linear'`) and a status line, in one of four `preset`s
  (`classic`, `banner`, `minimal`, `immersive`, each with its own size, which `width`/`height` change), and
  `handoff(win)` shows the app's window once it's ready and fades the splash out, or after a set `duration` (the bar
  fills by itself). The page can drive it (`useElectronWindow().splashProgress()`, `splashDone()` with `handoff(win, {
  waitForRenderer: true })`). It's painted with the theme and palette the app last showed (kept in the userData
  folder), so only the first launch uses the defaults. `@m3ui-vue/electron/splash-html` exports the page alone. Needs
  the preload rebuilt from this version for the renderer half

## [0.3.0] - 2026-12-05

### Added

- `MTitleBar`: with `native` controls on macOS, `menus` go to the menu bar at the top of the screen, like every Mac
  app's (the app menu first, and a standard Edit menu so ⌘C/⌘V keep working unless yours is called Edit). The items'
  `onSelect` and `menu-select` work the same, and their shortcuts are bound there. Needs the preload rebuilt from this
  version (an older one just keeps the menus in the bar)

## [0.2.0] - 2026-12-05

Needs `@m3ui-vue/m3ui-vue` 1.13.0.

### Added

- `MTitleBar`: `icon` (an image or a Material Symbol, or the `#icon` slot) and `menus` (File, Edit…, rendered by the
  library's `MMenuBar`, with a `menu-select` event)
- `menusPosition`: menus in the bar (`inline`) or in a row of their own under it (`below`)
- `menusVisibility`, as VS Code's: `visible`, `compact` (one ☰ button holding every menu), `toggle` (shown by a lone
  Alt, hidden after a pick, Esc or a click elsewhere) or `hidden`
- `syncNativeTheme` (on by default): Electron's `nativeTheme` (dialogs, context menus, scrollbars, macOS's frame)
  follows the app's `useTheme()` choice
- Main process options: `rememberBounds` (reopen with the size, position and maximized state the window closed with)
  and `externalLinks` (on by default: links that would open a new window or leave the app open in the system browser)
- `useElectronWindow()`: `accentColor` (the system accent color, Windows and macOS, live; only exposed, never applied
  for you), `setProgress()` (taskbar / dock progress), `setBadge()`, `requestAttention()` and `setTheme()`

### Changed

- A centered title is centered on the whole window, also with native controls (it was centered on the room the
  system buttons leave)

### Fixed

- A preload built from an older version of the package no longer breaks the renderer: the newer calls are skipped

## [0.1.0] - 2026-12-05

### Added

- `MTitleBar`: an M3 title bar that drags the window and maximizes on double-click, with `start` / `end` / title slots
- Native window controls (default): the system's buttons over the bar (Windows 11 snap layouts, macOS traffic
  lights), recolored from the bar's color and the theme, live during theme and palette transitions
- Custom window controls: a frameless window with M3 buttons or traffic lights, on either side, with the buttons you
  pick, or your own through `#controls`
- `useElectronWindow()`: the window's mode, platform and state (maximized, fullscreen, focused), reactive, and its
  actions
- `@m3ui-vue/electron/main` (`m3WindowOptions`, `setupM3Window`) and `@m3ui-vue/electron/preload` (`exposeM3UI`,
  a self-contained file a sandboxed preload can use)
