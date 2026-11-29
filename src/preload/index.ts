import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

// Custom APIs for renderer
const api = {
  getPermissions: (): Promise<{ camera: string; accessibility: boolean }> =>
    ipcRenderer.invoke('permissions:status'),
  requestPermissions: (): Promise<{ camera: string; accessibility: boolean }> =>
    ipcRenderer.invoke('permissions:request'),
  moveCursor: (x: number, y: number): void => ipcRenderer.send('cursor:move', x, y),
  queryElement: (nx: number, ny: number, marginPx: number): Promise<unknown> =>
    ipcRenderer.invoke('ui:query', nx, ny, marginPx),
  clickCursor: (): void => ipcRenderer.send('cursor:click')
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
