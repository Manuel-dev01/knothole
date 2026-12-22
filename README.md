# Knothole

<!-- TODO: demo GIF here (see "Demo" below) -->

A peer-to-peer desktop chat with no server: join a room by invite, see who is online,
and send messages that wait until the other person is back.

Built on [Pear](https://docs.pears.com) by Holepunch: Electron with Bare workers,
Hyperswarm, Autobase and blind-pairing invites, with a React + TypeScript interface.

## Features

- **Rooms by invite.** Make a room, copy the invite, send it however you like. Whoever
  pastes it joins. No accounts and no server.
- **Presence.** Each person shows as Online, Away (window minimised) or Offline, with a
  last-seen time.
- **Offline queue.** Messages you send while nobody is connected show as Queued. They go
  out when someone reconnects, even after you quit and reopen the app.
- **Delivery times.** Each sent message shows how long it took to reach a peer, measured
  by the app.
- **Go offline.** A menu toggle drops every connection, for privacy or testing.
- **Updates over Pear.** Installed (MSIX) builds fetch new versions peer to peer and
  apply them on restart.

## How it works

```
Renderer (React, sandboxed)
   │  window.bridge (Electron IPC)
Electron main (broker only)
   │  framed pipe
Bare workers
   ├─ chat:    Hyperswarm + Autobase + blind pairing + presence
   └─ updater: pear-runtime (over-the-air updates)
```

- **Hyperswarm** finds the other people in a room through a public DHT and connects
  directly to them, punching through NAT where it can.
- **Autobase** gives each device its own append-only log. The logs are merged into one
  shared view of the room (messages, members, room name). Writing to your own log works
  with nobody online, and that is the offline queue.
- **Blind pairing** turns an invite into a join request. A member who is online checks it
  and adds the new device as a writer.
- **Delivery:** a message counts as sent once a connected peer holds your log up to that
  message. The time shown is from pressing send to that moment, on your clock.
- **Presence:** a small protocol channel on every connection carries online / away and a
  ping every 10 s. A peer that stops answering is dropped within 10–20 s.

More detail: [agent_docs/architecture.md](agent_docs/architecture.md).

## Download

Windows x64 only for now.

1. Download `Knothole-win32-x64-<version>.zip` from the
   [latest release](https://github.com/Manuel-dev01/knothole/releases/latest).
2. Unzip it into its own folder, e.g. `C:\Knothole` (not the Desktop: some antivirus
   blocks unknown apps writing there).
3. Run `Knothole.exe`. The build isn't code-signed, so Windows may show "Windows
   protected your PC": click **More info → Run anyway**. Allow network access if the
   firewall asks.

The ZIP build doesn't update itself; download the new ZIP to update.

## Run from source

Requires Node 24 and npm (not pnpm). Tested on Windows 11.

```sh
npm run install:all   # Windows and Linux (macOS: npm run install:mac)
npm start
```

### Two peers on one machine

Every running copy needs its own storage folder:

```sh
npm start -- --storage C:/tmp/kh-alice --name alice
npm start -- --storage C:/tmp/kh-bob --name bob
```

Make a room in one window, copy the invite, and join with it in the other.

Flags: `--storage <dir>`, `--name <name>`, `--reset` (delete the chat storage first),
`--no-updates`. `--create` and `--invite <invite>` start straight into a room, for
scripted tests.

### Checks

```sh
npm test          # brittle, two peers on a local DHT testnet
npm run lint      # prettier, lunte, tsc
npm run make:zip  # Windows ZIP in out/make/zip
```

Building, signing and publishing the MSIX:
[agent_docs/packaging.md](agent_docs/packaging.md) and
[agent_docs/releases.md](agent_docs/releases.md).

## Project layout

```
electron/   main process: window, IPC broker, CLI flags, update restart
workers/    Bare workers: chat room, presence, delivery tracking, updater
ui/         React + TypeScript renderer (built by Vite into renderer/dist)
shared/     protocol.ts, the IPC message types (the only definition)
schema.js   Hyperschema / HyperDB / Hyperdispatch definitions (npm run build:db)
spec/       generated schema code
test/       brittle tests
build/      MSIX manifest, icons, macOS entitlements
```

## Known limits

- **"Online" means connected to you.** In a room of three, if two people can't connect
  to each other directly, each sees the other as offline.
- **Order follows the sender's clock.** Messages are sorted by the time on the device
  that sent them, so a device with a wrong clock places its messages out of order.
- **Some networks can't connect.** Hole punching fails between two symmetric NATs (some
  mobile and corporate networks). There is no relay.
- **The whole history is reloaded on every change.** Fine for small rooms; long
  histories haven't been tested.
- **First launch can open blank** on machines whose antivirus sandboxes unknown programs
  (seen with Avast). Close and reopen it.
- **Windows only** has been built and tested. The template supports macOS and Linux;
  Knothole hasn't been tried there.
- Tested with up to three people.

## Tested so far

Every number comes from a recorded run. Full results, including the runs that failed:
[TESTING.md](TESTING.md).

| #   | Scenario                                   | Result                                               |
| --- | ------------------------------------------ | ---------------------------------------------------- |
| T1  | Chat both ways                             | Pass. Sent times 20–134 ms                           |
| T2  | B goes offline                             | Pass. A shows B Offline in 66–71 ms                  |
| T3  | A sends 3 while B is offline; B comes back | Pass. All 3 arrive in order; A's flip to Sent        |
| T4  | A sends offline, quits, relaunches         | Pass. Still Queued after relaunch, sent once B is on |
| T5  | A third person joins, then quits           | Pass. A and B show C Offline in 58–75 ms             |
| T6  | Two machines on different networks         | Not run yet                                          |
| T7  | B minimises, then restores                 | Pass. A shows Away, then Online                      |
| T8  | B's network cut for 30 s                   | Not run yet                                          |

Also measured: the signed MSIX installs and launches, and it updates itself from 1.0.1 to
1.0.2 and from 1.0.3 to 1.0.4 over Pear. All on one Windows 11 laptop over the public
DHT; two-machine runs are still to come.

## Demo

<!-- TODO: screenshot of two windows side by side, one showing queued messages -->
<!-- TODO: 30–60 s clip: make a room, join, chat, minimise (Away), go offline, queue 3, come back -->

## Credits

- Started from [hello-pear-electron](https://github.com/holepunchto/hello-pear-electron)
  by Holepunch.
- The chat room follows the
  [Pear docs' peer-to-peer chat guide](https://docs.pears.com/p2p/getting-started/build-a-peer-to-peer-chat/build-a-peer-to-peer-chat/).
- The delivery and presence ideas come from
  [Clink](https://github.com/Manuel-dev01/clink).

## License

[Apache-2.0](LICENSE)
