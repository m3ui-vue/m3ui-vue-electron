import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'
import { m3WindowOptions, setupM3Window, type M3WindowOptions } from '@m3ui-vue/electron/main'

// `pnpm dev` = native controls, `pnpm dev:custom` = custom (M3_CONTROLS=custom)
const m3: M3WindowOptions = {
  controls: process.env.M3_CONTROLS === 'custom' ? 'custom' : 'native',
  // Reopens where it was closed, at that size (and maximized if it was)
  rememberBounds: true,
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
  win.once('ready-to-show', () => win.show())
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
