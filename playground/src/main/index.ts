import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'
import { createSplash, m3WindowOptions, setupM3Window, type M3SplashPreset, type M3WindowOptions } from '@m3ui-vue/electron/main'

// `pnpm dev` = native controls, `pnpm dev:custom` = custom (M3_CONTROLS=custom)
const m3: M3WindowOptions = {
  controls: process.env.M3_CONTROLS === 'custom' ? 'custom' : 'native',
  // Reopens where it was closed, at that size (and maximized if it was)
  rememberBounds: true,
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

// The bootsplash, with a pretend start: a few steps on the bar before the app's window takes over (M3_SPLASH=0 skips it)
async function start() {
  if (process.env.M3_SPLASH === '0') return createWindow()
  // M3_SPLASH_PRESET=banner|minimal|immersive|spotlight|split|expressive|aurora, M3_SPLASH_INDICATOR=linear, M3_SPLASH_DURATION=4000 (ms: a set time,
  // the bar fills by itself)
  const duration = Number(process.env.M3_SPLASH_DURATION) || undefined
  const splash = createSplash({
    duration,
    title: 'm3ui-vue playground',
    status: 'Starting…',
    footer: `Electron ${process.versions.electron}`,
    preset: process.env.M3_SPLASH_PRESET as M3SplashPreset | undefined,
    indicator: process.env.M3_SPLASH_INDICATOR === 'linear' ? 'linear' : 'wavy',
  })
  const steps: [number, string][] = [[0.15, 'Reading settings…'], [0.4, 'Loading your workspace…'], [0.75, 'Syncing projects…'], [1, 'Ready']]
  for (const [value, status] of steps) {
    await wait(duration ? duration / steps.length : 450)
    if (duration) splash.status(status)
    else splash.progress(value, status)
  }
  await splash.handoff(createWindow())
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 480,
    minHeight: 360,
    show: false,
    ...m3WindowOptions(m3),
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.mjs'), sandbox: false },
  })
  setupM3Window(win, m3)
  if (process.env.M3_SPLASH === '0') win.once('ready-to-show', () => win.show())
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
  return win
}

app.whenReady().then(() => {
  void start()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
