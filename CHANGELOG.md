# Changelog

All notable changes to Knothole. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.6] - 2026-12-22

Windows ZIP on
[GitHub Releases](https://github.com/Manuel-dev01/knothole/releases/tag/knothole-1.0.6).

### Added

- A landing page, [knothole.vercel.app](https://knothole.vercel.app/),
  from `site/`, hosted on Vercel.

### Changed

- The app icon (window, taskbar, Start menu and installers) is the Knothole logo instead
  of the template's pear.

## [1.0.5] - 2026-12-22

First public release, as a Windows ZIP on
[GitHub Releases](https://github.com/Manuel-dev01/knothole/releases/tag/knothole-1.0.5).

### Fixed

- The whole message history loads, oldest first. Previously only 100 messages were
  loaded, chosen by their random id, so in rooms with more than 100 messages the newest
  could be missing.
- **Update ready, restart** reopens the app on Windows (MSIX) once the update is
  registered, instead of only closing it.

## 1.0.4 - 2026-12-22

Published over Pear to installed MSIX copies only.

### Changed

- First attempt at reopening the app after an update on Windows. It did not start the
  helper, so the app only closed; fixed in 1.0.5.

## 1.0.2 - 2026-12-22

Published over Pear to installed MSIX copies only.

### Added

- Updater events (`update-scheduled`, `updating`, `updated`, apply result) in the
  timestamped event log.

### Fixed

- A failed update no longer leaves the window waiting on "Restarting…".

## 1.0.1 - 2026-12-22

First signed MSIX build, staged and provisioned over Pear.

### Added

- Rooms by invite (Autobase room, blind-pairing invites), with a room name.
- Presence: online, away (window minimised) and offline with last seen, over a
  heartbeat channel that drops silent peers within 10–20 s.
- Offline queue: messages written with nobody connected are kept and sent on
  reconnect, across restarts.
- Delivery times on sent messages, measured on the sender's clock.
- Go offline toggle.
- Profiles with a name, sticker and colour; dark, light and system themes.
- Signed MSIX packaging and over-the-air updates through `pear-runtime`; Windows ZIP
  builds.

[Unreleased]: https://github.com/Manuel-dev01/knothole/compare/knothole-1.0.6...HEAD
[1.0.6]: https://github.com/Manuel-dev01/knothole/releases/tag/knothole-1.0.6
[1.0.5]: https://github.com/Manuel-dev01/knothole/releases/tag/knothole-1.0.5
