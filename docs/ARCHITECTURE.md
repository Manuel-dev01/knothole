# Architecture

How Knothole is put together: the processes, the data model, how people join a room,
how messages are queued and delivered, how presence works, and the trade-offs behind
each choice.

## Contents

- [Goals and non-goals](#goals-and-non-goals)
- [System overview](#system-overview)
- [Process model](#process-model)
- [The room: Autobase and HyperDB](#the-room-autobase-and-hyperdb)
- [Joining a room: blind pairing](#joining-a-room-blind-pairing)
- [Sending, queueing and delivery](#sending-queueing-and-delivery)
- [Presence](#presence)
- [IPC protocol](#ipc-protocol)
- [Worker lifecycle](#worker-lifecycle)
- [Storage on disk](#storage-on-disk)
- [Over-the-air updates](#over-the-air-updates)
- [Security model](#security-model)
- [Design decisions and trade-offs](#design-decisions-and-trade-offs)
- [Code map](#code-map)

## Goals and non-goals

**Goals**

- Chat between people who share an invite, with **no server** of any kind: no accounts,
  no relay, no message store.
- Messages written while nobody is connected are **kept and sent later**, including
  across app restarts.
- Each person can see **who is reachable right now** (online, away, offline) and **when
  each message reached someone**.
- Ship as a normal desktop app that **updates itself peer to peer**.

**Non-goals (for now)**

- Read receipts, typing indicators, attachments, rich text.
- Relaying through third parties when two peers cannot connect directly.
- Large rooms or long histories (see [trade-offs](#design-decisions-and-trade-offs)).

## System overview

Every participant runs the same app. There is no central component: peers find each
other through the public [HyperDHT](https://github.com/holepunchto/hyperdht), connect
directly (hole punching through NAT where possible), and replicate an append-only,
encrypted room log between them.

```mermaid
flowchart LR
  subgraph A["Ada's computer"]
    UA[Knothole UI] --- WA[Chat worker]
  end
  subgraph B["Ben's computer"]
    UB[Knothole UI] --- WB[Chat worker]
  end
  DHT[(Public HyperDHT<br/>peer discovery only)]
  WA -- "announce / look up<br/>room topic" --> DHT
  WB -- "announce / look up<br/>room topic" --> DHT
  WA <== "direct encrypted connection:<br/>Autobase replication + presence" ==> WB
```

The DHT only helps peers find each other. It never sees messages.

## Process model

Knothole is an Electron app whose networking runs in **Bare** workers, small JavaScript
runtimes from Holepunch that run the Pear networking stack.

```mermaid
flowchart TB
  R["Renderer<br/>React + TypeScript (ui/)<br/>sandboxed, no Node"]
  P["Preload<br/>window.bridge (electron/preload.js)"]
  M["Electron main<br/>(electron/main.js)<br/>window, CLI flags, IPC broker"]
  C["Chat worker (Bare)<br/>workers/chat.js<br/>Hyperswarm · Corestore · Autobase<br/>blind pairing · presence · delivery"]
  U["Updater worker (Bare)<br/>workers/main.js<br/>pear-runtime OTA updates"]
  R <-->|contextBridge| P
  P <-->|Electron IPC| M
  M <-->|"framed pipe (JSON frames)"| C
  M <-->|"framed pipe (strings)"| U
```

| Process            | Runs                                     | Responsibilities                                                                                                           |
| ------------------ | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Renderer**       | Chromium, `sandbox: true`, no Node       | All UI. Holds no keys and no network access; talks only to `window.bridge`.                                                |
| **Preload**        | `electron/preload.js`                    | Exposes a small, fixed `window.bridge` API (start a worker, send to it, receive its output, clipboard, window visibility). |
| **Main**           | `electron/main.js`                       | Parses CLI flags, creates the window, spawns only allow-listed workers, forwards frames, reports minimise / restore.       |
| **Chat worker**    | Bare, `workers/chat.js`                  | Everything peer to peer: the swarm, the room log, pairing, presence, delivery tracking, local state files.                 |
| **Updater worker** | Bare, `workers/main.js` (`pear-runtime`) | Watches the app's Pear link, downloads newer builds, applies them on request.                                              |

Main is a broker only. It never parses chat data, so the UI and the chat worker share
one protocol definition ([`shared/protocol.ts`](../shared/protocol.ts)) and nothing in
between needs to change when it grows.

## The room: Autobase and HyperDB

A room is one [Autobase](https://github.com/holepunchto/autobase): every device in the
room has its **own append-only log (a Hypercore) that only it can write**. Autobase
merges all members' logs into one ordered sequence and feeds it through an `apply`
function, which builds a shared, queryable **view** in
[HyperDB](https://github.com/holepunchto/hyperdb).

```mermaid
flowchart LR
  LA["Ada's writer core<br/>(append-only)"] --> AB
  LB["Ben's writer core<br/>(append-only)"] --> AB
  AB["Autobase<br/>linearise all writers"] -->|"apply()"| V[("HyperDB view<br/>invites · messages<br/>room-info · members")]
```

The room is created with `encrypt: true`; its encryption key is handed to new members
during pairing, so replicated blocks are unreadable without it.

**Operations** (defined in [`schema.js`](../schema.js), generated into `spec/` with
`npm run build:db`):

| Operation       | Written by                  | Effect in `apply`                                                                   |
| --------------- | --------------------------- | ----------------------------------------------------------------------------------- |
| `add-writer`    | a member accepting a joiner | Adds the joiner's core as a writer of the room.                                     |
| `add-invite`    | the creator, once           | Stores the room's reusable blind-pairing invite.                                    |
| `add-message`   | anyone                      | Inserts `{ id, text, info }` into `messages` (`info`: name, time, sticker, writer). |
| `set-room-info` | anyone                      | Sets the room's display name.                                                       |
| `set-member`    | anyone, about themselves    | Upserts the author's member record. **Dropped if it names a different writer.**     |

**Member records** map a writer key to the person's name, sticker and **swarm key**
(the key their network connections use). `apply` accepts a `set-member` only when its
`writerKey` is the key of the core that wrote it, so nobody can rename or impersonate
someone else; the integration test checks that a forged record is ignored.

## Joining a room: blind pairing

Invites use [blind-pairing](https://github.com/holepunchto/blind-pairing). The invite
is a capability: whoever holds it can ask to join, and any member who is online at the
time admits them.

```mermaid
sequenceDiagram
  participant Ben as Ben (new device)
  participant DHT as HyperDHT
  participant Ada as Ada (any online member)
  Note over Ada: Room created; invite stored in the view
  Ada->>DHT: announce the room's pairing topic
  Ben->>DHT: look up the topic from the invite
  Ben->>Ada: pairing request (encrypted to the invite,<br/>carries Ben's writer key)
  Ada->>Ada: check the invite id against the view
  Ada->>Ada: append add-writer(Ben)
  Ada-->>Ben: confirm: room key + encryption key
  Ben->>Ben: open the Autobase, become writable
  Ben->>Ada: replicate the room log
```

- One invite per room, reusable, with no expiry (blind-pairing's default). Anyone it is
  shared with can join; share it accordingly.
- A joiner waits on "Looking for someone…" until a member is online to admit them, and
  can cancel.

## Sending, queueing and delivery

Sending a message is a local append, so **it works with nobody online**. That local
append _is_ the offline queue.

```mermaid
sequenceDiagram
  participant UI as Ada's UI
  participant W as Ada's chat worker
  participant Core as Ada's writer core
  participant Ben as Ben's device
  UI->>W: add-message "Here's the cleaned-up version."
  W->>Core: append (returns seq = new length)
  W-->>UI: message shown as Queued
  Note over Core,Ben: Ben offline: nothing to do
  Ben->>Core: reconnects, replicates blocks
  Core-->>W: Ben's remoteContiguousLength ≥ seq
  W-->>UI: Sent ✓ 4.8 s (time includes the wait)
```

![Left: Ben is offline and Ada's two new messages show Queued. Right: Ben is back and the same messages show delivery times of 4.8 s and 4.4 s.](images/queue-before-after.png)

_The same two messages before and after Ben reconnects. The delivery times include the wait._

- **"Sent" means a peer's device holds it**, not that it was read. A message appended
  at local length `seq` is sent once any connected peer reports
  `remoteContiguousLength ≥ seq` for our writer core. The worker checks every 100 ms
  while something is queued.
- **Delivery time** is measured on the sender's own clock, from pressing send to
  learning a peer holds it, so no clock synchronisation is involved. For a message
  written offline it includes the wait.
- **Delivery records are local** (`app-storage/local.json`), not replicated. A new
  message's record is written immediately, so quitting right after sending keeps it
  Queued across the restart.
- **Ordering:** the worker loads the whole history and sorts by the sender's timestamp
  (`info.at`), ties broken by message id.

## Presence

Presence runs on its own small [Protomux](https://github.com/holepunchto/protomux)
channel, `knothole/presence`, on every swarm connection, next to Autobase replication.

| Message                                        | When                                       |
| ---------------------------------------------- | ------------------------------------------ |
| `{ type: 'state', state: 'online' \| 'away' }` | On channel open, and whenever ours changes |
| `{ type: 'ping' }` / `{ type: 'pong' }`        | Heartbeat every 10 s                       |

- **Online** means _connected to this device_, nothing more. There is no global status.
- **Away** is reported when the window is minimised or hidden (Electron window events
  `minimize`, `restore`, `hide`, `show`). `document.hidden` is not used: on Windows it
  was true for windows that were merely covered.
- **Offline** is anyone in the room's member list with no live connection. The time
  of the last disconnect is kept as "last seen".
- **Heartbeat rule:** a connection can die without a close event (sleep, Wi-Fi off).
  If a ping is still unanswered at the next tick, the connection is destroyed, so a
  silent peer drops within 10–20 s and Hyperswarm redials. Counting ticks rather than
  reading wall-clock time keeps a machine waking from sleep from misjudging.
- Connections are matched to people through member records (swarm key → member).
- **Go offline** (room menu) suspends the swarm: every connection closes and discovery
  stops until it is turned back on. It is not saved across restarts.

## IPC protocol

All chat traffic between UI and worker is JSON frames typed in
[`shared/protocol.ts`](../shared/protocol.ts), the single definition. The UI imports the
types; the worker is JavaScript with `// @ts-check` and references them through JSDoc.

| Direction     | Frame            | Purpose                                                                       |
| ------------- | ---------------- | ----------------------------------------------------------------------------- |
| UI → worker   | `get-state`      | Ask for the current state.                                                    |
| UI → worker   | `set-profile`    | Save name, sticker and colour (stored locally, published as a member record). |
| UI → worker   | `create-room`    | Create a room with a name.                                                    |
| UI → worker   | `join-room`      | Join with an invite.                                                          |
| UI → worker   | `cancel-join`    | Stop waiting to be admitted.                                                  |
| UI → worker   | `add-message`    | Send a message.                                                               |
| UI → worker   | `set-visibility` | Window shown or hidden (online / away).                                       |
| UI → worker   | `set-offline`    | Go offline / back online.                                                     |
| main → worker | `quit`           | Close cleanly, then exit (see [lifecycle](#worker-lifecycle)).                |
| worker → UI   | `state`          | Lifecycle state, profile, room info, last error, offline flag.                |
| worker → UI   | `messages`       | The full history, oldest first, each with its delivery status; queued count.  |
| worker → UI   | `presence`       | Members with state and last seen.                                             |
| worker → UI   | `peers`          | Number of open connections.                                                   |

The updater worker uses plain string frames from the Pear template
(`updating`, `updated`, `pear:applyUpdate`, `pear:updateApplied`, `pear:updateFailed`).

## Worker lifecycle

```mermaid
stateDiagram-v2
  [*] --> starting
  starting --> lobby: no room on disk
  starting --> creating: room on disk (reopen)
  lobby --> creating: create-room
  lobby --> joining: join-room
  creating --> room
  joining --> room: admitted by a member
  creating --> lobby: error
  joining --> lobby: cancel-join or error
```

**Quitting.** On Windows a child process can only be killed outright, which would skip
the worker's cleanup. So on `before-quit` the main process sends the chat worker
`{ type: 'quit' }` and holds the quit for up to 5 s while the worker saves local state,
closes its connections (peers see the person leave at once), closes the store and
leaves the swarm. If it takes longer, it is killed.

## Storage on disk

Every running copy needs its own storage directory: Corestore locks it. `--storage`
overrides the default.

| Platform                  | Default                                               |
| ------------------------- | ----------------------------------------------------- |
| Windows (installed)       | `%USERPROFILE%\AppData\Local\Knothole`                |
| macOS                     | `~/Library/Application Support/Knothole`              |
| Linux                     | `$XDG_CONFIG_HOME/Knothole` (or `~/.config/Knothole`) |
| Development (`npm start`) | `<system temp>/pear/Knothole`                         |

```
<storage>/
├─ pear-runtime/
│  ├─ corestore/        updater's copy of the app's Pear drive
│  └─ next/             downloaded update, cleared at startup
└─ app-storage/
   ├─ corestore/        the room: writer cores, Autobase, HyperDB view
   ├─ profile.json      name, sticker, colour
   └─ local.json        delivery records and last-seen times (not replicated)
```

`--reset` deletes `app-storage/corestore`, `profile.json` and `local.json` before
starting.

## Over-the-air updates

Installed (MSIX) builds update themselves peer to peer through
[`pear-runtime`](https://github.com/holepunchto/pear-runtime): the app's
`package.json#upgrade` field holds a `pear://` link, the updater worker replicates that
drive, downloads a strictly newer build in the background and shows "Update ready,
restart" in the sidebar.

- A release appended within 60 s of launch is fetched at once; later ones wait a random
  delay of up to an hour, which spreads load across seeders.
- On Windows, the update is registered by Windows the next time the app is opened from
  the shell. The restart button therefore starts a small hidden helper that waits for
  the app to exit and reopens it through `shell:AppsFolder`.
- There is no downgrade path: a rollback is a new, higher version.
- The ZIP build does not update itself.

Publishing an update is described in [RELEASING.md](RELEASING.md).

## Security model

Summarised here; see [SECURITY.md](../SECURITY.md) for reporting.

- **Transport:** Hyperswarm connections are end-to-end encrypted (Noise).
- **At rest and in replication:** the room's Autobase is encrypted; the key is only
  given to admitted members.
- **Admission:** the invite is the only credential. Anyone holding it can join while a
  member is online, and invites do not expire.
- **Identity:** a person's name and sticker are self-chosen. Member records are
  authenticated (only a writer can describe itself), but there is no verification of
  who someone is outside the app.
- **Untrusted content:** peer text, names and stickers are rendered as plain text by
  React. The UI never uses `innerHTML`.
- **Renderer isolation:** `sandbox: true`, `contextIsolation: true`,
  `nodeIntegration: false`, a strict Content Security Policy, and a fixed bridge API.

## Design decisions and trade-offs

| Decision                                       | Why                                                                                                        | Cost                                                                              |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| "Online" = connected to you                    | It is the only presence a serverless app can observe honestly.                                             | In a room of three, two people who can't reach each other see each other offline. |
| Order by the sender's clock                    | Simple, stable, and matches what people expect within a conversation.                                      | A device with a wrong clock places its messages out of order.                     |
| "Sent" = a peer holds it                       | Observable locally from replication state; no extra protocol.                                              | Not a read receipt.                                                               |
| Delivery records kept locally                  | They describe _this_ device's experience; replicating them adds noise.                                     | Delivery times exist only on the device that sent the message.                    |
| Whole history reloaded on change               | Correct and simple; messages are keyed by random id, so a partial range query would not return the newest. | Not suited to very long histories yet.                                            |
| No relay                                       | Keeps the "no server" promise.                                                                             | Two peers behind symmetric NAT cannot connect.                                    |
| Away from window events, not `document.hidden` | `document.hidden` misreported covered windows on Windows.                                                  | Away means minimised or hidden, not idle.                                         |

## Code map

| Path                                                  | Responsibility                                                                             |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [`electron/main.js`](../electron/main.js)             | CLI flags, window, worker spawning and IPC brokering, quit handshake, update restart.      |
| [`electron/preload.js`](../electron/preload.js)       | The `window.bridge` API.                                                                   |
| [`workers/chat.js`](../workers/chat.js)               | Chat worker entry: flags, local files, graceful shutdown.                                  |
| [`workers/worker-task.js`](../workers/worker-task.js) | Command handling, state machine, swarm, wiring of room, presence and delivery.             |
| [`workers/chat-room.js`](../workers/chat-room.js)     | Autobase room, HyperDB view, apply rules, blind pairing.                                   |
| [`workers/presence.js`](../workers/presence.js)       | Presence channel and heartbeat.                                                            |
| [`workers/delivery.js`](../workers/delivery.js)       | Queued → sent tracking and delivery times.                                                 |
| [`workers/main.js`](../workers/main.js)               | Updater worker (from the Pear template).                                                   |
| [`shared/protocol.ts`](../shared/protocol.ts)         | The UI ↔ worker protocol.                                                                  |
| [`schema.js`](../schema.js) → `spec/`                 | Hyperschema, HyperDB and Hyperdispatch definitions and generated code.                     |
| [`ui/src/`](../ui/src)                                | React app: screens (`Welcome`, `Lobby`, `Room`, `Settings`, `Rail`), worker client, theme. |
| [`test/chat-room.test.js`](../test/chat-room.test.js) | Integration tests on a local DHT testnet.                                                  |
