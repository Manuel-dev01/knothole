const { app, BrowserWindow, ipcMain, clipboard } = require('electron')
const { spawn } = require('child_process')
const os = require('os')
const path = require('path')
const PearRuntime = require('pear-runtime')
const FramedStream = require('framed-stream')

const { isMac, isLinux, isWindows } = require('which-runtime')
const { command, flag } = require('paparam')
const pkg = require('../package.json')
const { name, productName, version, upgrade } = pkg

const protocol = name
const mainWorkerSpecifier = '/workers/main.js' // OTA updater (hello-pear-worker)
const chatWorkerSpecifier = '/workers/chat.js' // chat room (Autobase + blind pairing)
const WORKER_QUIT_MS = 5000 // how long a quit waits for the chat worker to close cleanly
// pear:startWorker spawns only these; the renderer can't name any other file.
const allowedWorkers = new Set([mainWorkerSpecifier, chatWorkerSpecifier])

const workers = new Map()

const appName = productName ?? name

// Every launch flag must be declared here: paparam throws on unknown argv,
// which crashes the packaged app at startup.
const cmd = command(
  appName,
  flag('--storage <dir>', 'pass custom storage to pear-runtime'),
  flag('--no-updates', 'start without OTA updates'),
  flag('--no-sandbox', 'start without Chromium sandbox').hide(),
  flag('--name <name>', 'your display name in the chat'),
  flag('--invite <invite>', 'join the room for this invite (first run only; for tests)'),
  flag('--create', 'create a room at startup (first run only; for tests)'),
  flag('--reset', 'delete the chat storage before starting')
)

cmd.parse(app.isPackaged ? process.argv.slice(1) : process.argv.slice(2))

const pearStore = cmd.flags.storage
const updates = cmd.flags.updates

// Chat flags are handed to the chat worker, which declares the same ones.
function chatWorkerArgs() {
  const args = []
  if (cmd.flags.name) args.push('--name', cmd.flags.name)
  if (cmd.flags.invite) args.push('--invite', cmd.flags.invite)
  if (cmd.flags.create) args.push('--create')
  if (cmd.flags.reset) args.push('--reset')
  return args
}

if (pearStore) app.setPath('userData', pearStore)

ipcMain.on('pkg', (evt) => {
  evt.returnValue = pkg
})

function getAppPath() {
  if (!app.isPackaged) return null
  if (isLinux && process.env.APPIMAGE) return process.env.APPIMAGE
  if (isWindows) return process.execPath
  return path.join(process.resourcesPath, '..', '..')
}

function sendToAll(name, data) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(name, data)
  }
}

function shouldUpdate() {
  if (!updates) return false

  if (isWindows) {
    const isMsix = process.windowsStore ?? false
    if (isMsix) {
      return app.isPackaged
    }
    return false
  }

  if (isMac) {
    if (process.mas) {
      return false
    }
    return app.isPackaged
  }

  // TODO: Linux Snap and Flatpak should not update.
  return app.isPackaged
}

function getWorker(specifier) {
  if (workers.has(specifier)) return workers.get(specifier)
  const appPath = getAppPath()
  let dir = null
  if (pearStore) {
    console.log('pear store: ' + pearStore)
    dir = pearStore
  } else if (appPath === null) {
    dir = path.join(os.tmpdir(), 'pear', appName)
  } else {
    const isSnap = !!process.env.SNAP_USER_COMMON
    const linuxConfigHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')
    dir = isMac
      ? path.join(os.homedir(), 'Library', 'Application Support', appName)
      : isLinux
        ? isSnap
          ? path.join(process.env.SNAP_USER_COMMON, appName)
          : path.join(linuxConfigHome, appName)
        : path.join(os.homedir(), 'AppData', 'Local', appName)
  }

  const extension = isLinux ? '.AppImage' : isMac ? '.app' : '.msix'

  // The updater takes the six-arg contract from hello-pear-worker. The chat
  // worker keeps its data under app-storage/, next to pear-runtime/.
  const args =
    specifier === chatWorkerSpecifier
      ? [path.join(dir, 'app-storage'), ...chatWorkerArgs()]
      : [shouldUpdate(), version, upgrade, productName + extension, dir, appPath]

  const worker = PearRuntime.run(require.resolve('..' + specifier), args)
  const pipe = new FramedStream(worker)

  function sendWorkerStdout(data) {
    sendToAll('pear:worker:stdout:' + specifier, data)
  }
  function sendWorkerStderr(data) {
    sendToAll('pear:worker:stderr:' + specifier, data)
  }
  function sendWorkerIPC(data) {
    sendToAll('pear:worker:ipc:' + specifier, data)
  }
  let quitAsked = false
  function onBeforeQuit(evt) {
    if (specifier !== chatWorkerSpecifier) return pipe.destroy()
    // The chat worker should close cleanly: drop its connections (so peers see it go
    // offline at once) and save local state. destroy() would kill it outright, and on
    // Windows that skips its goodbye handlers. So ask, hold the quit until it exits
    // (worker.once('exit') below removes this listener), and kill it only if it hangs.
    evt.preventDefault()
    if (quitAsked) return
    quitAsked = true
    pipe.write(JSON.stringify({ type: 'quit' }))
    const timer = setTimeout(() => pipe.destroy(), WORKER_QUIT_MS)
    worker.once('exit', () => {
      clearTimeout(timer)
      app.quit()
    })
  }
  ipcMain.handle('pear:worker:writeIPC:' + specifier, (evt, data) => {
    return pipe.write(data)
  })
  workers.set(specifier, pipe)
  pipe.on('data', sendWorkerIPC)
  worker.stdout.on('data', sendWorkerStdout)
  worker.stderr.on('data', sendWorkerStderr)
  worker.once('exit', (code) => {
    app.removeListener('before-quit', onBeforeQuit)
    ipcMain.removeHandler('pear:worker:writeIPC:' + specifier)
    pipe.removeListener('data', sendWorkerIPC)
    worker.stdout.removeListener('data', sendWorkerStdout)
    worker.stderr.removeListener('data', sendWorkerStderr)
    sendToAll('pear:worker:exit:' + specifier, code)
    workers.delete(specifier)
  })
  app.on('before-quit', onBeforeQuit)
  return pipe
}

async function createWindow() {
  const win = new BrowserWindow({
    width: 1000,
    height: 640,
    minWidth: 500,
    minHeight: 480,
    backgroundColor: '#17130F', // the dark theme's --bg, so no white flash before paint
    webPreferences: {
      preload: path.join(__dirname, '..', 'electron', 'preload.js'),
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  // Presence "away" follows the window being minimised or hidden. Not document.hidden:
  // on Windows it was also true for covered, non-minimised windows.
  const sendVisible = () => {
    if (!win.isDestroyed()) win.webContents.send('window:visible', windowVisible(win))
  }
  for (const evt of ['minimize', 'restore', 'hide', 'show']) win.on(evt, sendVisible)

  const devServerUrl = process.env.PEAR_DEV_SERVER_URL

  if (devServerUrl) {
    await win.loadURL(devServerUrl)
    win.webContents.openDevTools()
    return
  }

  // The React UI (ui/), built by Vite into renderer/dist (forge's generateAssets hook).
  await win.loadFile(path.join(__dirname, '..', 'renderer', 'dist', 'index.html'))
}

ipcMain.handle('pear:applyUpdate', () => {
  const pipe = getWorker(mainWorkerSpecifier)

  return new Promise((resolve, reject) => {
    function onData(data) {
      const message = data.toString()

      if (message === 'pear:updateApplied') {
        pipe.removeListener('data', onData)
        resolve()
      } else if (message.startsWith('pear:updateFailed')) {
        // Without this the renderer waits forever on "Restarting…".
        pipe.removeListener('data', onData)
        reject(new Error(message.slice('pear:updateFailed'.length).trim() || 'update failed'))
      }
    }

    pipe.on('data', onData)
    pipe.write('pear:applyUpdate')
  })
})
ipcMain.handle('pear:startWorker', (evt, filename) => {
  if (!allowedWorkers.has(filename)) throw new Error('Unknown worker: ' + filename)
  getWorker(filename)
  return true
})
ipcMain.handle('clipboard:write', (evt, text) => clipboard.writeText(String(text)))
ipcMain.handle('window:visible', (evt) => {
  const win = BrowserWindow.fromWebContents(evt.sender)
  return win ? windowVisible(win) : true
})

function windowVisible(win) {
  return win.isVisible() && !win.isMinimized()
}
ipcMain.handle('app:afterUpdate', () => {
  if (isLinux && process.env.APPIMAGE) {
    app.relaunch({
      execPath: process.env.APPIMAGE,
      args: [
        '--appimage-extract-and-run',
        ...process.argv.slice(1).filter((arg) => arg !== '--appimage-extract-and-run')
      ]
    })
  } else if (!isWindows) {
    app.relaunch()
  } else if (process.windowsStore) {
    reopenMsixAfterExit()
  }
  app.quit()
})

// Windows defers an MSIX update while the app runs and applies it when the app is next
// opened through the shell. app.relaunch() starts this exe directly, before we've exited,
// so it would bring back the old version. Instead a hidden PowerShell waits for this
// process and the package's other processes (renderer, GPU, workers) to exit, then
// opens the app through shell:AppsFolder.
function reopenMsixAfterExit() {
  // process.execPath is ...\WindowsApps\<Name>_<Version>_<Arch>_<ResourceId>_<PublisherId>\app\Knothole.exe
  const packageDir = path.dirname(path.dirname(process.execPath))
  const match = /^([^_]+)_[^_]+_[^_]+_[^_]*_([a-z0-9]{13})$/i.exec(path.basename(packageDir))
  if (!match) return console.error('reopen after update: no package name in', packageDir)
  const aumid = `${match[1]}_${match[2]}!App` // App = <Application Id> in build/AppxManifest.xml
  const quote = (s) => "'" + s.replace(/'/g, "''") + "'"
  const script = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    `Wait-Process -Id ${process.pid} -Timeout 60`,
    `$dir = ${quote(packageDir)}`,
    '$deadline = (Get-Date).AddSeconds(30)',
    'while ((Get-Date) -lt $deadline -and (Get-Process | Where-Object { $_.Id -ne $PID -and $_.Path -and $_.Path.StartsWith($dir, [StringComparison]::OrdinalIgnoreCase) })) { Start-Sleep -Milliseconds 200 }',
    `Start-Process explorer.exe -ArgumentList ${quote('shell:AppsFolder\\' + aumid)}`
  ].join('\n')
  const system32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32')
  const powershell = path.join(system32, 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const encoded = Buffer.from(script, 'utf16le').toString('base64') // only A-Z a-z 0-9 + / =
  // A detached child has no console, and powershell.exe never starts without one; a
  // non-detached child is killed when we exit. `start` gives PowerShell its own
  // (minimised, then hidden) console in a process that outlives us.
  const command = `start "" /min "${powershell}" -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ${encoded}`
  try {
    spawn(path.join(system32, 'cmd.exe'), ['/d', '/s', '/c', command], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      windowsVerbatimArguments: true
    }).unref()
  } catch (err) {
    console.error('reopen after update:', err)
  }
}

function handleDeepLink(url) {
  console.log('deep link:', url)
}

app.setAsDefaultProtocolClient(protocol)

app.on('open-url', (evt, url) => {
  evt.preventDefault()
  handleDeepLink(url)
})

const lock = app.requestSingleInstanceLock()

if (!lock) {
  app.quit()
} else {
  app.on('second-instance', (evt, args) => {
    const url = args.find((arg) => arg.startsWith(protocol + '://'))
    if (url) handleDeepLink(url)
  })

  app.whenReady().then(() => {
    createWindow().catch((err) => {
      console.error('Failed to create window:', err)
      app.quit()
    })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow().catch((err) => {
          console.error('Failed to create window:', err)
        })
      }
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
