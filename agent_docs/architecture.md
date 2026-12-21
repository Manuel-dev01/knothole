# Architecture notes (`electron/`, `ui/`, `shared/`, `workers/`)

> Read before editing `electron/`, `ui/`, `shared/`, or `workers/`, or when debugging
> worker spawn, IPC, or startup crashes. Only non-obvious, code-verified facts —
> the code is the reference for everything else. Index: [AGENTS.md](../AGENTS.md).

Renderer (sandboxed) ↔ `window.bridge` (Electron IPC) ↔ main (broker only) ↔ fd-3
FramedStream pipe ↔ Bare worker (`hello-pear-worker`: swarm + corestore + updater).
The code is small — read it for the wiring; below are only the non-obvious facts.

- The paparam parse at the top of `electron/main.js` throws on **any** unknown flag
  or positional → packaged app crashes at startup. This also makes Win/Linux deep
  links unreachable (a URL in argv kills the process before the single-instance
  lock; only macOS `'open-url'` works).
- The worker specifier `'/workers/main.js'` is the worker's **identity** — embedded
  in every IPC channel name; must start with `/`. `pear:startWorker` only spawns the
  specifiers in `allowedWorkers` in `electron/main.js` (Knothole: `/workers/main.js`,
  the updater, and `/workers/chat.js`, the chat room); a new worker must be added there.
- Knothole's chat worker does **not** take the six-arg contract below: `getWorker()`
  passes it `[<storage dir>/app-storage, ...chat flags]` (`--name`, `--invite`, `--create`,
  `--reset`, declared both in `electron/main.js` and `workers/chat.js`), and it
  speaks JSON frames rather than the updater's plain strings. The frames are typed in
  `shared/protocol.ts` (the only definition); the UI imports it, the worker references it
  through JSDoc under `// @ts-check`. `shared/` is type-only at runtime for the worker and
  is excluded from the packaged app (`packagerConfig.ignore` in `forge.config.js`).
- The renderer is React + TypeScript in `ui/`, built by Vite into `renderer/dist/`
  (git-ignored) with `base: './'` for `file://`. `electron/main.js` loads
  `renderer/dist/index.html`; forge's `generateAssets` hook runs the build before
  start/package/make unless `PEAR_DEV_SERVER_URL` is set. The CSP in `ui/index.html`
  (no inline script, no remote loads) is relaxed only for `vite serve` (`vite.config.mjs`),
  so fonts are bundled from `@fontsource*` and Vite must not inline them as `data:` URIs.
- Worker stdout/stderr reach the renderer and are logged to its console by `ui/src/worker.ts`;
  packaged tests read the `Invite: …` line there via `ELECTRON_ENABLE_LOGGING`.
- Six-arg spawn order (`getWorker()` → worker argv): `updates`, `version`,
  `upgrade`, bundle name (`productName`+ext), storage dir, installed app path.
  Cross-package contract with `hello-pear-worker` — wrong-but-parseable orders fail
  silently. (Worker reads at offset +2 on desktop, 0 on mobile/BareKit; the package
  is shared with `pear-mobile` hosts.)
- The worker is a module for cross-platform reuse (desktop + mobile). For a
  single-platform project, copy `hello-pear-worker/index.js` into
  `workers/main.js` and develop it in-project (per that package's README).
- Once the worker is in-project it resolves against **this** `package.json`, not the
  package's — so Node builtins it uses need an `imports` entry (see AGENTS.md
  contracts). A missing entry only fails in a packaged build.
- Pipe protocol = plain UTF-8 strings in FramedStream frames, matched by exact
  equality. Unknown →worker strings get `console.log`ged; unknown worker→ strings
  are forwarded to the renderer.
- `pear:applyUpdate` is hardwired to `'/workers/main.js'`, lazily respawns a dead
  worker, and its promise has no reject/timeout — any failure = renderer hangs.
- `sendToAll` broadcasts every worker channel to **all** windows; nothing restarts
  a crashed worker.
- Per-platform storage dir is chosen in `getWorker()` (dev:
  `<tmpdir>/pear/Knothole`). Inside: `pear-runtime/corestore`,
  `pear-runtime/next/<length>.<fork>/` (wiped on every updates-enabled launch),
  `app-storage/` (suggested `pear.storage` for app data).
- **A stall is usually the network, not the code, and the two look identical.** An
  update that never arrives, or a peer that never connects, most often means this
  machine is unreachable: `pear seed <link> --json` prints `firewalled` and
  `natType`, and `natType: "Random"` is symmetric NAT, which defeats holepunching
  (`upload.totalBytes` then stays 0 however long it runs). Before debugging app
  logic, connect two bare Hyperswarm instances on a random topic with no app code —
  if that fails, nothing above it can work. Exercise real replication against a
  local `hyperdht/testnet` rather than the public DHT.
