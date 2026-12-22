# Development guide

Everything needed to build Knothole from source, run several peers on one machine, debug
a session, and change the code without breaking the parts that depend on each other.

## Contents

- [Prerequisites](#prerequisites)
- [Set up](#set-up)
- [Run](#run)
- [Run several peers on one machine](#run-several-peers-on-one-machine)
- [Command-line flags](#command-line-flags)
- [Scripts](#scripts)
- [Working on the UI](#working-on-the-ui)
- [Changing the data model](#changing-the-data-model)
- [Engineering rules](#engineering-rules)
- [Logs and debugging](#logs-and-debugging)
- [Troubleshooting](#troubleshooting)

## Prerequisites

| Tool    | Version                | Notes                                                    |
| ------- | ---------------------- | -------------------------------------------------------- |
| Node.js | 24 (tested with 24.12) |                                                          |
| npm     | bundled with Node      | **npm only.** pnpm breaks the Electron Forge config.     |
| Git     | any recent             |                                                          |
| OS      | Windows 11 (tested)    | macOS and Linux are supported by the template, untested. |

Building the signed MSIX additionally needs the Windows SDK; see
[RELEASING.md](RELEASING.md).

## Set up

```sh
git clone https://github.com/Manuel-dev01/knothole.git
cd knothole
npm run install:all     # Windows and Linux
# npm run install:mac   # macOS
```

`install:all` installs with scripts disabled and then runs only the Electron download,
which keeps native build steps the app doesn't need from running.

## Run

```sh
npm start
```

This builds the UI, starts Electron with over-the-air updates **off**, and opens the
welcome screen. Data goes to `<system temp>/pear/Knothole` unless `--storage` is given.

## Run several peers on one machine

Each copy needs its own storage directory (Corestore locks it):

```sh
npm start -- --storage C:/tmp/kh-alice --name alice
npm start -- --storage C:/tmp/kh-bob --name bob
```

In the first window make a room and copy the invite; in the second choose **Join with
an invite** and paste it. Peers connect over the public DHT even on one machine.

Use **Go offline** in the room menu to suspend a peer's networking and watch messages
queue, then turn it back on to watch them deliver.

## Command-line flags

| Flag                | Purpose                                                         |
| ------------------- | --------------------------------------------------------------- |
| `--storage <dir>`   | Storage directory for this copy.                                |
| `--name <name>`     | Display name (skips typing it on first run).                    |
| `--reset`           | Delete this copy's room, messages and profile before starting.  |
| `--no-updates`      | Start without over-the-air updates (`npm start` passes it).     |
| `--create`          | Create a room at startup (first run only; for scripted tests).  |
| `--invite <invite>` | Join this room at startup (first run only; for scripted tests). |

> Every flag must be declared to the argument parser in **both**
> [`electron/main.js`](../electron/main.js) and, for chat flags,
> [`workers/chat.js`](../workers/chat.js). An undeclared flag makes the packaged app exit
> at startup.

## Scripts

| Script              | What it does                                                                                         |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| `npm start`         | Build the UI and run the app in development, updates off.                                            |
| `npm test`          | Integration tests ([brittle](https://github.com/holepunchto/brittle)) on a local DHT testnet.        |
| `npm run lint`      | Prettier check, [lunte](https://github.com/holepunchto/lunte), and TypeScript checks (what CI runs). |
| `npm run format`    | Prettier write and lunte fix.                                                                        |
| `npm run typecheck` | `tsc` for the UI and for the `// @ts-check` worker code.                                             |
| `npm run build:ui`  | Build `ui/` into `renderer/dist/`.                                                                   |
| `npm run dev:ui`    | Vite dev server for the UI.                                                                          |
| `npm run build:db`  | Regenerate `spec/` from `schema.js`.                                                                 |
| `npm run package`   | Package the app into `out/Knothole-<platform>-<arch>/`.                                              |
| `npm run make:zip`  | Windows ZIP in `out/make/zip/` (no SDK or certificate needed).                                       |
| `npm run make`      | All installers for this platform (on Windows: MSIX and ZIP).                                         |

## Working on the UI

The UI is React and TypeScript (strict) in [`ui/`](../ui), styled with Tailwind CSS,
built by Vite. For hot reload:

```sh
npm run dev:ui                                        # terminal 1
PEAR_DEV_SERVER_URL=http://localhost:5173 npm start   # terminal 2 (Git Bash syntax)
```

The UI talks to the chat worker only through `window.bridge` and the frames typed in
[`shared/protocol.ts`](../shared/protocol.ts). Add a new frame there first; both sides
are type-checked against it.

## Changing the data model

1. Edit [`schema.js`](../schema.js) (Hyperschema types, HyperDB collections,
   Hyperdispatch operations).
2. Run `npm run build:db` to regenerate `spec/`.
3. Handle new operations in `_setupRouter()` in
   [`workers/chat-room.js`](../workers/chat-room.js).

Schema changes are replicated data: older installed copies must still be able to read
what newer ones write. Add fields; don't repurpose them.

## Engineering rules

These come from failures we hit; the [architecture doc](ARCHITECTURE.md) explains the
mechanisms.

- **Worker code is JavaScript with `// @ts-check`**, typed through JSDoc from
  `shared/protocol.ts`. The UI is strict TypeScript.
- **Bare has no Node built-ins.** A built-in used under `workers/` needs a
  `package.json#imports` mapping (for example
  `"events": { "bare": "bare-events", "default": "events" }`). Development resolves a
  shim by accident; the packaged app doesn't, and dies at startup.
- **A worker change is done only when a packaged build boots** (`npm run package`, then
  run `out/Knothole-*/Knothole.exe`). `npm start` passing proves nothing about module
  resolution in the packaged app.
- **Never enable asar.** Workers are spawned from real file paths.
- **Peer content is untrusted.** Render it as text; never use `innerHTML` or
  `dangerouslySetInnerHTML`.
- **The presence wire format is a contract** between installed versions
  (`knothole/presence` and its JSON messages). Change it compatibly.
- **The worker spawn argument order** in `getWorker()` (main) and the worker's reads
  must change together.

## Logs and debugging

The chat worker prints timestamped event lines, prefixed `[knothole]`: room created or
joined (with a short swarm key), connections, presence changes, heartbeat drops,
window shown or hidden, Go offline, messages queued and sent with their delivery time,
updater events, and quit. They carry key prefixes and message ids, **never message
text**.

In development they appear in the window's DevTools console. To write them to a file
from any build:

```bat
set ELECTRON_ENABLE_LOGGING=1
set ELECTRON_LOG_FILE=%CD%\knothole-log.txt
Knothole.exe
```

## Troubleshooting

| Symptom                                          | Likely cause and fix                                                                                                               |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Second copy fails to start or hangs              | Both copies use the same storage. Give each its own `--storage`.                                                                   |
| Packaged app exits immediately                   | An undeclared CLI flag, or a Node built-in without an `imports` mapping. Run with logging on (above).                              |
| "Looking for someone…" never ends                | Nobody from the room is online to admit you, or the two networks can't hole-punch (see [known limits](../README.md#known-limits)). |
| Peers never connect                              | Usually the network, not the code. Try another network (e.g. a phone hotspot) before debugging app logic.                          |
| First launch of a new build shows a blank window | Some antivirus (seen with Avast) sandboxes unknown programs. Close and reopen. Details in [TESTING.md](TESTING.md).                |
| `npm install` errors with pnpm                   | Use npm.                                                                                                                           |
