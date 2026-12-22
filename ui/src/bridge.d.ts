// window.bridge, exposed by electron/preload.js through contextBridge.
// Keep in step with that file.

type Unsubscribe = () => void

interface PackageJson {
  name: string
  productName?: string
  version: string
  upgrade?: string
}

interface Bridge {
  pkg(): PackageJson
  writeClipboard(text: string): Promise<void>
  /** False while the window is minimised or hidden (not merely covered by another window). */
  windowVisible(): Promise<boolean>
  onWindowVisible(listener: (visible: boolean) => void): Unsubscribe
  applyUpdate(): Promise<void>
  appAfterUpdate(): Promise<void>
  startWorker(specifier: string): Promise<boolean>
  onWorkerStdout(specifier: string, listener: (data: Uint8Array) => void): Unsubscribe
  onWorkerStderr(specifier: string, listener: (data: Uint8Array) => void): Unsubscribe
  onWorkerIPC(specifier: string, listener: (data: Uint8Array) => void): Unsubscribe
  onWorkerExit(specifier: string, listener: (code: number) => void): Unsubscribe
  writeWorkerIPC(specifier: string, data: string): Promise<boolean>
}

interface Window {
  bridge: Bridge
}
