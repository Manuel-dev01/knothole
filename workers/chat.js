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
cmd.parse(Bare.argv.slice(3))

async function loadProfile() {
  try {
    return JSON.parse(await fs.promises.readFile(profileFile, 'utf8'))
  } catch {
    return {}
  }
}

async function saveProfile(profile) {
  await fs.promises.mkdir(appStorage, { recursive: true })
  await fs.promises.writeFile(profileFile, JSON.stringify(profile))
}

async function main() {
  if (cmd.flags.reset) {
    await fs.promises.rm(storage, { recursive: true, force: true })
    await fs.promises.rm(profileFile, { force: true })
  }

  const pipe = new FramedStream(Bare.IPC)
  pipe.pause()

  const workerTask = new WorkerTask(pipe, storage, {
    ...cmd.flags,
    profile: await loadProfile(),
    saveProfile
  })
  goodbye(() => workerTask.close())

  await workerTask.ready()
  pipe.resume()
}

main().catch((err) => {
  console.error(err)
  Bare.exit(1)
})
