<p align="center">
  <img src="docs/images/logo.svg" width="88" height="88" alt="Knothole logo">
</p>

<h1 align="center">Knothole</h1>

<p align="center">
  <strong>Peer-to-peer desktop chat with no server.</strong><br>
  Join a room by invite, see who is online, and send messages that wait until the other person is back.
</p>

<p align="center">
  <a href="https://github.com/Manuel-dev01/knothole/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Manuel-dev01/knothole?display_name=release&label=release"></a>
  <a href="https://github.com/Manuel-dev01/knothole/actions/workflows/integrate.yml"><img alt="CI" src="https://github.com/Manuel-dev01/knothole/actions/workflows/integrate.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue"></a>
  <img alt="Platform: Windows" src="https://img.shields.io/badge/platform-Windows%20x64-0078D6">
  <a href="https://docs.pears.com"><img alt="Built on Pear" src="https://img.shields.io/badge/built%20on-Pear%20by%20Holepunch-b0d944"></a>
</p>

<p align="center">
  <a href="https://github.com/Manuel-dev01/knothole/releases/latest"><b>Download</b></a> ·
  <a href="https://knothole.vercel.app/">Website</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="docs/TESTING.md">Test results</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">
  <img src="docs/images/two-peers.png" alt="Two Knothole windows side by side: Ada and Ben chatting in a room called Studio. Each sent message shows a delivery time.">
  <br><sub>Two people, two computers, no server in between. Every sent message shows how long it took to reach the other side.</sub>
</p>

## Contents

- [Why Knothole](#why-knothole)
- [Features](#features)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
  - [Download and run (Windows)](#download-and-run-windows)
  - [Try it alone with two copies](#try-it-alone-with-two-copies)
  - [Build from source](#build-from-source)
- [How it works](#how-it-works)
- [Documentation](#documentation)
- [Testing and status](#testing-and-status)
- [Known limits](#known-limits)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Security](#security)
- [Acknowledgements](#acknowledgements)
- [License](#license)

## Why Knothole

Most chat apps route every message through a company's servers, which store it, can
read its metadata, and decide whether you can talk at all. Knothole has **no server**.
Each person's computer keeps the conversation, and computers connect to each other
directly.

Going serverless usually means losing the comforts of a normal chat app: knowing whether
someone is there, and trusting that a message sent now will arrive later. Knothole keeps
both:

- **Presence that tells the truth.** "Online" means _connected to you right now_.
- **An offline queue.** Write while nobody is connected; the messages go out the
  moment someone reconnects, even after you restart the app.
- **Delivery times.** Each sent message shows how long it took to reach another device.

## Features

| Feature                   | What it does                                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Rooms by invite**       | Make a room and share one invite however you like. Whoever pastes it joins. No accounts, no phone numbers. |
| **Presence**              | Each person shows as Online, Away (window minimised) or Offline with a last-seen time.                     |
| **Offline queue**         | Messages written with nobody connected show as Queued and send automatically on reconnect.                 |
| **Delivery times**        | "✓ 65 ms" under each sent message: measured from pressing send to a peer's device holding it.              |
| **Go offline**            | One click drops every connection, for privacy or to see the queue at work.                                 |
| **Encrypted rooms**       | Peer connections are end-to-end encrypted, and the room log is encrypted for members only.                 |
| **Self-updating**         | Installed builds receive new versions peer to peer through Pear, with no update server.                    |
| **Light and dark themes** | Dark by default, light, or follow the system.                                                              |

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/images/welcome.png" alt="Welcome screen asking for a name and a sticker"><br><sub><b>No account.</b> A name and a sticker, stored on your computer.</sub></td>
    <td width="50%"><img src="docs/images/lobby.png" alt="Lobby with Make a room and Join with an invite"><br><sub><b>Start or join.</b> Make a room, or paste an invite.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/invite.png" alt="Invite screen with the invite code blurred"><br><sub><b>One invite per room</b>, shared however you like (blurred here).</sub></td>
    <td><img src="docs/images/away.png" alt="Room where Ben shows as Away"><br><sub><b>Presence.</b> Ben's window is minimised, so Ada sees Ben as Away.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/queued.png" alt="Ben offline; Ada's two new messages show Queued and a banner explains they will send on reconnect"><br><sub><b>Queued.</b> Ben is offline; Ada's messages wait on her computer.</sub></td>
    <td><img src="docs/images/delivered.png" alt="Ben back online; Ada's queued messages show delivery times of 4.8 s and 4.4 s"><br><sub><b>Delivered.</b> Ben is back; the times include the wait.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/chat-light.png" alt="The room in the light theme"><br><sub><b>Light theme.</b></sub></td>
    <td><img src="docs/images/settings-light.png" alt="Settings with name, sticker, theme, and how Knothole behaves"><br><sub><b>Settings</b>, including plain-language notes on how it behaves.</sub></td>
  </tr>
</table>

All screenshots are of the real app, captured from two copies running a demo
conversation.

## Quick start

### Download and run (Windows)

1. Download **`Knothole-win32-x64-<version>.zip`** from the
   [latest release](https://github.com/Manuel-dev01/knothole/releases/latest). The
   release notes list its SHA-256.
2. Unzip it into its own folder, for example `C:\Knothole`. Avoid the Desktop: some
   antivirus blocks unknown apps from writing there.
3. Run **`Knothole.exe`**. The build isn't code-signed yet, so Windows may show
   "Windows protected your PC": choose **More info → Run anyway**. Allow network access
   if the firewall asks.
4. Pick a name, **Make a room**, **Copy invite**, and send the invite to a friend.
   They choose **Join with an invite** and paste it.

### Try it alone with two copies

No second computer needed. From a terminal in the unzipped folder, start two copies,
each with its own storage folder:

```bat
start Knothole.exe --storage C:\tmp\knothole-ada
start Knothole.exe --storage C:\tmp\knothole-ben
```

Make a room in one, join from the other with the invite, and chat. Then:

- **Minimise** one window: the other shows that person as **Away**.
- In one window open the room menu (**⋯**) and choose **Go offline**. Send messages from
  the other: they show **Queued**.
- Choose **Go back online**: the messages arrive in order and the sender sees
  **✓** with the delivery time.

### Build from source

Requires Node.js 24 and npm (not pnpm). Tested on Windows 11.

```sh
git clone https://github.com/Manuel-dev01/knothole.git
cd knothole
npm run install:all        # macOS: npm run install:mac
npm start -- --storage C:/tmp/kh-ada --name Ada
npm start -- --storage C:/tmp/kh-ben --name Ben     # in a second terminal
```

More in the [development guide](docs/DEVELOPMENT.md).

## How it works

```mermaid
flowchart LR
  subgraph A["Ada's computer"]
    UA["UI<br/>React + TypeScript"] --- WA["Chat worker (Bare)<br/>Hyperswarm · Autobase<br/>presence · delivery"]
  end
  subgraph B["Ben's computer"]
    UB["UI<br/>React + TypeScript"] --- WB["Chat worker (Bare)<br/>Hyperswarm · Autobase<br/>presence · delivery"]
  end
  DHT[("Public HyperDHT<br/>discovery only")]
  WA -.-> DHT
  WB -.-> DHT
  WA <== "direct, encrypted" ==> WB
```

- **Finding each other:** [Hyperswarm](https://github.com/holepunchto/hyperswarm) looks
  up the room on a public DHT and connects the two computers directly, punching through
  NAT. The DHT never sees messages.
- **The conversation:** [Autobase](https://github.com/holepunchto/autobase) gives each
  device its own append-only log and merges everyone's logs into one shared view.
  Writing to your own log works with nobody online, and that _is_ the offline queue.
- **Joining:** [blind pairing](https://github.com/holepunchto/blind-pairing) turns an
  invite into a join request that any online member checks and accepts.
- **Delivered:** a message counts as sent once a connected peer holds your log up to
  that message. The time is measured on your own clock.
- **Presence:** a small protocol channel on every connection carries online / away and
  a heartbeat every 10 s; a silent peer is dropped within 10–20 s.

The full design, with sequence diagrams and trade-offs, is in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Documentation

| Document                                 | For                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------- |
| [Architecture](docs/ARCHITECTURE.md)     | How it works: processes, data model, pairing, delivery, presence, protocol, security. |
| [Development guide](docs/DEVELOPMENT.md) | Building from source, running several peers, scripts, rules, debugging.               |
| [Testing](docs/TESTING.md)               | Every test run with its measurements, including the ones that failed.                 |
| [Releasing](docs/RELEASING.md)           | Versioning, the ZIP and signed MSIX builds, publishing updates over Pear, CI.         |
| [Changelog](CHANGELOG.md)                | What changed in each version.                                                         |
| [Contributing](CONTRIBUTING.md)          | How to propose changes.                                                               |
| [Security policy](SECURITY.md)           | Reporting vulnerabilities, and the security model in brief.                           |

## Testing and status

Knothole is an early release. Every number below comes from a recorded run; the full
log, including failed runs and their causes, is in [docs/TESTING.md](docs/TESTING.md).

**Automated:** integration tests run two peers on a local DHT testnet (create, invite,
join, forged member record rejected, delivery, presence, offline queue, reconnect,
heartbeat, 130-message history). They run in CI on every push.

**End to end**, on one Windows 11 laptop over the public DHT:

| #   | Scenario                                   | Result                                                   |
| --- | ------------------------------------------ | -------------------------------------------------------- |
| T1  | Chat both ways                             | Pass. Delivery times 20–134 ms                           |
| T2  | B goes offline                             | Pass. A shows B Offline in 66–71 ms                      |
| T3  | A sends 3 while B is offline; B comes back | Pass. All 3 arrive in order; A's flip to Sent            |
| T4  | A sends offline, quits, relaunches         | Pass. Still Queued after relaunch, sent once B is online |
| T5  | A third person joins, then quits           | Pass. A and B show C Offline in 58–75 ms                 |
| T6  | Two machines on different networks         | Not run yet                                              |
| T7  | B minimises, then restores                 | Pass. A shows Away, then Online                          |
| T8  | B's network cut for 30 s                   | Not run yet                                              |

Also verified: the signed MSIX installs and launches, and installed copies updated
themselves over Pear from 1.0.1 to 1.0.2 and from a 1.0.3 test build to 1.0.4.

## Known limits

- **"Online" means connected to you.** In a room of three, if two people can't connect
  to each other directly, each sees the other as offline.
- **Order follows the sender's clock.** A device with a wrong clock places its messages
  out of order.
- **Some networks can't connect.** Hole punching fails between two symmetric NATs (some
  mobile and corporate networks). There is no relay.
- **The invite is the only key to a room**, and it doesn't expire. Share it only with
  people you want in.
- **The whole history is reloaded on every change**: fine for small rooms; long
  histories haven't been tested.
- **First launch can open blank** on machines whose antivirus sandboxes unknown programs
  (seen with Avast). Close and reopen it.
- **Windows only** has been built and tested. The underlying template supports macOS and
  Linux; Knothole hasn't been tried there yet.
- Tested with up to three people.

## Roadmap

- Run the two-machine scenarios (T6, T8) on separate networks.
- Code-signed Windows builds, so first launch doesn't need "Run anyway".
- macOS and Linux builds.
- Paging for long histories.

## Contributing

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and
the [development guide](docs/DEVELOPMENT.md).

## Security

Please report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## Acknowledgements

- Built on [Pear](https://docs.pears.com) and the Holepunch stack: Hyperswarm,
  HyperDHT, Corestore, Autobase, HyperDB, blind-pairing, Protomux and Bare.
- Started from Holepunch's
  [hello-pear-electron](https://github.com/holepunchto/hello-pear-electron) template.
- The room follows the Pear docs'
  [peer-to-peer chat guide](https://docs.pears.com/p2p/getting-started/build-a-peer-to-peer-chat/build-a-peer-to-peer-chat/).
- The delivery and presence ideas come from
  [Clink](https://github.com/Manuel-dev01/clink).

## License

[Apache License 2.0](LICENSE)
