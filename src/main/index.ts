import { app, shell, BrowserWindow, ipcMain, screen, systemPreferences } from 'electron'
import { mouse, Point } from '@nut-tree-fork/nut-js'
import { join } from 'path'
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import axHelperPath from '../../resources/axhelper?asset'

mouse.config.autoDelayMs = 0
mouse.config.mouseSpeed = 100000

let moving = false
let inflight: Promise<unknown> = Promise.resolve()

// --- Accessibility helper: finds the clickable UI element near a point ---------------------
interface ElementInfo {
  role: string
  x: number
  y: number
  w: number
  h: number
  /** margin in normalized units */
  mx: number
  my: number
}

let helper: ChildProcessWithoutNullStreams | null = null
let helperBuf = ''
let queryId = 0
const pending = new Map<number, (r: Record<string, unknown> | null) => void>()

function ensureHelper(): ChildProcessWithoutNullStreams | null {
  if (process.platform !== 'darwin') return null
  if (helper) return helper
  try {
    const h = spawn(axHelperPath, [])
    h.stdout.on('data', (chunk) => {
      helperBuf += chunk.toString()
      let nl: number
      while ((nl = helperBuf.indexOf('\n')) >= 0) {
        const line = helperBuf.slice(0, nl)
        helperBuf = helperBuf.slice(nl + 1)
        try {
          const msg = JSON.parse(line)
          pending.get(msg.id)?.(msg)
          pending.delete(msg.id)
        } catch {
          /* ignore malformed line */
        }
      }
    })
    h.stderr.on('data', (d) => console.warn(String(d).trim()))
    h.on('exit', () => {
      helper = null
      pending.forEach((resolve) => resolve(null))
      pending.clear()
    })
    h.on('error', (err) => console.error('axhelper failed', err))
    helper = h
  } catch (err) {
    console.error('axhelper spawn failed', err)
  }
  return helper
}

function queryElement(nx: number, ny: number, marginPx: number): Promise<ElementInfo | null> {
  const h = ensureHelper()
  if (!h) return Promise.resolve(null)
  const { x: ox, y: oy, width, height } = screen.getPrimaryDisplay().bounds
  const id = ++queryId
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      resolve(null)
    }, 200)
    pending.set(id, (msg) => {
      clearTimeout(timer)
      if (!msg || msg.none) return resolve(null)
      resolve({
        role: msg.role as string,
        x: ((msg.x as number) - ox) / width,
        y: ((msg.y as number) - oy) / height,
        w: (msg.w as number) / width,
        h: (msg.h as number) / height,
        mx: marginPx / width,
        my: marginPx / height
      })
    })
    h.stdin.write(`${id} ${ox + nx * (width - 1)} ${oy + ny * (height - 1)} ${marginPx}\n`)
  })
}

app.on('will-quit', () => helper?.kill())

function permissionStatus(): { camera: string; accessibility: boolean } {
  if (process.platform !== 'darwin') return { camera: 'granted', accessibility: true }
  return {
    camera: systemPreferences.getMediaAccessStatus('camera'),
    accessibility: systemPreferences.isTrustedAccessibilityClient(false)
  }
}

function registerGestureIpc(): void {
  ipcMain.handle('ui:query', (_e, nx: number, ny: number, marginPx: number) =>
    queryElement(nx, ny, marginPx)
  )

  ipcMain.handle('permissions:status', () => permissionStatus())

  // Ask macOS for everything we need (camera prompt + accessibility prompt/settings).
  ipcMain.handle('permissions:request', async () => {
    if (process.platform === 'darwin') {
      await systemPreferences.askForMediaAccess('camera')
      if (!systemPreferences.isTrustedAccessibilityClient(true)) {
        shell.openExternal(
          'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'
        )
      }
    }
    return permissionStatus()
  })

  // x, y are normalized 0..1 across the primary display.
  ipcMain.on('cursor:move', (_e, x: number, y: number) => {
    if (moving) return
    moving = true
    const { x: ox, y: oy, width, height } = screen.getPrimaryDisplay().bounds
    const px = Math.round(ox + Math.min(Math.max(x, 0), 1) * (width - 1))
    const py = Math.round(oy + Math.min(Math.max(y, 0), 1) * (height - 1))
    inflight = mouse
      .setPosition(new Point(px, py))
      .catch((err) => console.error('cursor move failed', err))
      .finally(() => {
        moving = false
      })
  })

  ipcMain.on('cursor:click', async () => {
    await inflight // make sure the cursor has landed before clicking
    mouse.leftClick().catch((err) => console.error('click failed', err))
  })
}

function createWindow(): void {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.aryan.aircontrol')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  registerGestureIpc()

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
