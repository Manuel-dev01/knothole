// The few Bare runtime globals the chat worker uses, for `tsc -p tsconfig.worker.json`.
// Bare has no Node builtins; anything else comes from bare-* modules.

declare const Bare: {
  argv: string[]
  IPC: any
  exit(code?: number): never
}

declare const console: {
  log(...args: unknown[]): void
  error(...args: unknown[]): void
}

declare function require(id: string): any
declare const module: { exports: any }

declare function setInterval(fn: () => void, ms: number): any
declare function clearInterval(timer: any): void
declare function setTimeout(fn: () => void, ms: number): any
declare function clearTimeout(timer: any): void
