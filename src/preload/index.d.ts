import { ElectronAPI } from '@electron-toolkit/preload'

export interface Permissions {
  camera: string
  accessibility: boolean
}

export interface ElementInfo {
  role: string
  x: number
  y: number
  w: number
  h: number
  mx: number
  my: number
}

export interface Api {
  getPermissions: () => Promise<Permissions>
  requestPermissions: () => Promise<Permissions>
  moveCursor: (x: number, y: number) => void
  clickCursor: () => void
  queryElement: (nx: number, ny: number, marginPx: number) => Promise<ElementInfo | null>
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: Api
  }
}
