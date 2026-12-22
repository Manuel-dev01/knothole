// @ts-check
// Chat worker entry, ported from the pear-docs pear-chat example (workers/index.js).
// argv: [app-storage dir, ...flags]. The flags are declared here and in electron/main.js.
// Rooms are created and joined from the UI; --invite and --create are test shortcuts.
const FramedStream = require('framed-stream')
const fs = require('bare-fs')
const goodbye = require('graceful-goodbye')
const { command, flag } = require('paparam')
const path = require('bare-path')

const WorkerTask = require('./worker-task.js')

const cmd = command(
  'knothole-chat',
  flag('--invite|-i <invite>', 'Join the room for this invite (first run only)'),
  flag('--create', 'Create a room at startup (first run only)'),
  flag('--name|-n <name>', 'Your name'),
  flag('--reset', 'Delete the room, messages and profile before starting')
)

const appStorage = Bare.argv[2]
const storage = path.join(appStorage, 'corestore')
const profileFile = path.join(appStorage, 'profile.json')
// Non-replicated local state: delivery records and last-seen times (worker-task.js).
const localFile = path.join(appStorage, 'local.json')
cmd.parse(Bare.argv.slice(3))

async function readJson(file) {
  try {
    return JSON.parse(await fs.promises.readFile(file, 'utf8'))
  } catch {
    return {}
  }
}

async function loadProfile() {
  return readJson(profileFile)
}

// Writes are coalesced (delivery updates can come in bursts) unless asked for now, atomic
// (tmp + rename), and one at a time (two writers on the same .tmp file would race).
let localPending = null
let localTimer = null
let localWriting = Promise.resolve()
function saveLocal(state, { now = false } = {}) {
  localPending = state
  clearTimeout(localTimer)
  if (now) flushLocal().catch((err) => console.error(err))
  else localTimer = setTimeout(() => flushLocal().catch((err) => console.error(err)), 200)
}

function flushLocal() {
  clearTimeout(localTimer)
  localWriting = localWriting.then(writeLocal, writeLocal)
  return localWriting
}

async function writeLocal() {
  if (!localPending) return
  const state = localPending
  localPending = null
  await fs.promises.mkdir(appStorage, { recursive: true })
  await fs.promises.writeFile(localFile + '.tmp', JSON.stringify(state))
  await fs.promises.rename(localFile + '.tmp', localFile)
}

async function saveProfile(profile) {
  await fs.promises.mkdir(appStorage, { recursive: true })
  await fs.promises.writeFile(profileFile, JSON.stringify(profile))
}

async function main() {
  if (cmd.flags.reset) {
    await fs.promises.rm(storage, { recursive: true, force: true })
    await fs.promises.rm(profileFile, { force: true })
    await fs.promises.rm(localFile, { force: true })
  }

  const pipe = new FramedStream(Bare.IPC)
  pipe.pause()

  const workerTask = new WorkerTask(pipe, storage, {
    ...cmd.flags,
    profile: await loadProfile(),
    saveProfile,
    local: await readJson(localFile),
    saveLocal
  })
  goodbye(async () => {
    await flushLocal() // first: closing can take a while, and the process may not get that long
    await workerTask.close()
    await flushLocal() // closing records last-seen times
  })
  // On Windows the app can't signal us (kill() is TerminateProcess), so main asks over IPC.
  workerTask.on('quit', () => goodbye.exit())

  await workerTask.ready()
  pipe.resume()
}

main().catch((err) => {
  console.error(err)
  Bare.exit(1)
})
