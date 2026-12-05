# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - Unreleased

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
