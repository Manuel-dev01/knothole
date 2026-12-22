# Testing

What has been tested, how, and what was measured. Every number here comes from a
recorded run; nothing is estimated. Runs that failed are listed too, with what they
found.

## Contents

- [Setup](#setup)
- [Automated test](#automated-test)
- [Manual test scenarios (T1–T8)](#manual-test-scenarios-t1t8)
- [UI runs (2026-12-22)](#ui-runs-2026-12-22)
  - [Measured, runs 5–8 (final code)](#measured-runs-58-final-code)
  - [Runs that failed](#runs-that-failed)
- [Packaged build (2026-12-22)](#packaged-build-2026-12-22)
- [Windows ZIP build (2026-12-22)](#windows-zip-build-2026-12-22)
  - [Logging a run on any machine](#logging-a-run-on-any-machine)
- [Signed MSIX, installed on this machine (2026-12-22, version 1.0.1)](#signed-msix-installed-on-this-machine-2026-12-22-version-101)
  - [Rebuilt with the provision link (2026-12-22)](#rebuilt-with-the-provision-link-2026-12-22)
- [Over-the-air update, 1.0.1 → 1.0.2 (2026-12-22, one machine)](#over-the-air-update-101--102-2026-12-22-one-machine)
- ["Update ready, restart" reopens the app on Windows (2026-12-22, one machine)](#update-ready-restart-reopens-the-app-on-windows-2026-12-22-one-machine)
- [Over-the-air update, 1.0.4 → 1.0.6 (2026-12-22, one machine)](#over-the-air-update-104--106-2026-12-22-one-machine)
- [Blank window on the first launch of a new build (2026-12-22, cause found)](#blank-window-on-the-first-launch-of-a-new-build-2026-12-22-cause-found)
- [Not tested yet](#not-tested-yet)

## Setup

- One Windows 11 laptop. Every copy of the app runs on it with its own `--storage` dir.
- Peers find each other over the **public** Hyperswarm DHT, not a local one.
- **"Offline"** in T2–T4 is the app's own Go offline toggle (`swarm.suspend()` /
  `swarm.resume()`). It drops every connection and stops discovery. It is not a cut
  network cable; that is T8.
- **UI runs:** dev builds driven over the Chrome DevTools protocol by a script that
  clicks and types like a user and reads what is on screen. Timings are from that
  script, which polls the screen every 50 ms.
- **Delivery times** on the Sent chips are measured by the app itself on the sender's
  clock: from pressing send to the moment the app learns a peer holds the message. The
  app checks every 100 ms while something is queued, so a time can read up to ~100 ms
  late.

## Automated test

`npm test`: [brittle](https://github.com/holepunchto/brittle) under Node, against a local
`hyperdht` testnet (`test/chat-room.test.js`).

- **Covers:** create → invite → join → room name replicates → member records (and a
  forged one is ignored) → message delivered → presence online / away → peer goes
  offline (last seen kept) → message appended while offline stays queued → reconnect
  → delivered, with the wait included in its time → delivery records survive a reload
  → a peer that stops answering pings is dropped → a room with 130 messages, appended in
  shuffled time order, loads all 130, oldest first.
- **Result (2026-12-22): 2/2 tests, 17/17 asserts, in each of the 6 runs whose output was
  recorded.** After the history test was added: 3/3 tests, 20/20 asserts in 3 runs. Until
  then only 100 messages were loaded, picked by their random id, so past 100 the newest
  could be missing: run alone against the old code, the history test got 100 of the 130.
- **One flaky run:** in a full run with the old `chat-room.js`, the heartbeat test timed
  out waiting for the drop and the suite stopped there. The heartbeat code wasn't
  changed, and the next 2 full runs passed (drop after 1053 and 992 ms). The same timeout then failed
  CI twice in a row (Linux runner, commit `2f22445`). Suspected cause: the test muted only the
  connections B had at that moment, so a connection B registered later (or a duplicate
  that Hyperswarm swapped in) kept answering pings. Not reproduced locally (B was attached
  in 12 of 12 probe runs). The test now waits until both sides see each other and mutes
  B's sender for every connection; 4 local runs passed after the change (drop after
  999–1044 ms).
- **Packaged build with that change** (`npm run package`, 36 s): boots, creates a room
  (invite after 7.7 s), both Bare workers running, no errors; closed in 2.2 s.

| What                                          | Measured in the first 4 runs (testnet, one machine) |
| --------------------------------------------- | --------------------------------------------------- |
| Delivery time, both peers online              | 72, 78, 91, 83 ms                                   |
| Queued message sent after reconnect           | 105–113 ms after `resume()`                         |
| Its delivery time, including ~1 s offline     | 1133–1149 ms                                        |
| Silent peer dropped (test pings every 500 ms) | 987–1046 ms                                         |

## Manual test scenarios (T1–T8)

| #   | Scenario                                     | Expected                                                                   | Status                                         |
| --- | -------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------- |
| T1  | A and B online, chat both ways               | All messages arrive; both sides show sent                                  | **Pass**, UI runs 5–8                          |
| T2  | B toggles offline                            | A shows B offline within a few seconds                                     | **Pass**, UI runs 5–8                          |
| T3  | While B is offline, A sends 3 messages       | A shows 3 queued; B comes back, gets all 3 in order, and A's flip to sent  | **Pass**, UI runs 5–8                          |
| T4  | A sends while offline, quits, relaunches     | Still queued after relaunch, then sent once a peer connects                | **Pass**, UI runs 5–8 (failed in run 2, fixed) |
| T5  | A third peer joins, then quits               | Presence and peer count update for everyone                                | **Pass**, UI runs 5–8                          |
| T6  | Two machines on different networks           | Connects through hole punching                                             | **Not run yet** (needs a second machine)       |
| T7  | B minimises its window, then restores it     | A sees B go away, then online                                              | **Pass**, UI runs 5–8 (failed in run 1, fixed) |
| T8  | B's network cut for 30 s with no clean close | Heartbeat marks B offline within ~20 s; B comes back; queued messages flow | **Not run yet** (needs a second machine)       |

## UI runs (2026-12-22)

Script: user1 makes a room, user2 joins, then T1, T2, T3, T7, T5, T4 in that order. All
runs start from empty storage.

### Measured, runs 5–8 (final code)

| Measured                                                      | Run 5             | Run 6             | Run 7             | Run 8             |
| ------------------------------------------------------------- | ----------------- | ----------------- | ----------------- | ----------------- |
| **T1** first message: on the other screen / its Sent time     | 252 ms / 99 ms    | 224 ms / 134 ms   | 228 ms / 100 ms   | 246 ms / 107 ms   |
| **T1** next two messages: Sent times                          | 28, 27 ms         | 20, 23 ms         | 33, 20 ms         | 31, 43 ms         |
| **T2** B clicks Go offline → A shows B Offline                | 67 ms             | 66 ms             | 68 ms             | 71 ms             |
| **T3** B back online → all 3 on B's screen, in order          | 4.5 s             | 5.7 s             | 3.6 s             | 0.7 s             |
| **T3** Sent times on A's 3 messages (include the wait)        | 6.6 / 6.4 / 6.3 s | 7.9 / 7.7 / 7.5 s | 5.8 / 5.6 / 5.4 s | 2.9 / 2.7 / 2.5 s |
| **T7** B minimised → A shows Away; restored → Online          | 3 ms; 3 ms        | 3 ms; 3 ms        | 3 ms; 3 ms        | 3 ms; 2 ms        |
| **T5** C's window closed → A and B both show C Offline        | 60 ms             | 58 ms             | 72 ms             | 75 ms             |
| **T5** C joins → A and B both show C Online                   | 22.3 s            | 4 ms              | 6 ms              | 8.7 s             |
| **T4** A relaunched with 2 queued: still Queued after 3 s     | 2 of 2            | 2 of 2            | 2 of 2            | 2 of 2            |
| **T4** B launched → A's 2 flip to Sent                        | 7.4 s             | 19.1 s            | 19.5 s            | 8.7 s             |
| **T4** Sent times on A's 2 messages (include quit + relaunch) | 19.0 / 18.8 s     | 28.9 / 28.8 s     | 30.4 / 30.2 s     | 19.6 / 19.4 s     |
| Window closed → process exited (each user's last quit)        | 1.9–2.6 s         | 2.0–2.6 s         | 1.5–5.3 s         | 1.2–5.3 s         |
| Console errors                                                | 0                 | 0                 | 0                 | 0                 |

What each check also confirmed:

- **T2:** A's header reads "Not connected to anyone".
- **T3:**
  - all 3 show Queued, and the banner reads "3 messages will send when someone reconnects";
  - after the flip, the toast "Your queued messages were sent" shows and the banner goes away.
- **T5:**
  - while C is in, A's and B's headers name both others ("Connected to user2 and user3");
  - after C quits, they name only each other.
  - In run 7, C's own header showed "Connected to 2 people" at first, because the others'
    member records hadn't reached it yet. The UI falls back to a count.
- **T4:**
  - A is not offline after the relaunch (the toggle is not saved). Nobody else is running, so the banner reads "2 messages will send when someone reconnects";
  - B receives both messages, in order;
  - the toast shows.
- **Quit:**
  - a quit waits up to 5 s for the worker to close cleanly, then kills it;
  - runs 7 and 8 each had one quit hit that cap (5.3 s);
  - peers still saw the quitter go offline at once, because connections are closed first.

### Runs that failed

| Run | What failed                                                                     | Cause                                                                                                                                           | Fix                                                                                          |
| --- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 1   | Setup: both users showed **Away** without being minimised                       | `document.hidden` was true for background windows that weren't minimised (likely Chromium's window occlusion on Windows)                        | Away now comes from the window's own minimise / restore / hide / show events                 |
| 2   | **T4:** after relaunch the 2 messages had no status at all                      | The quit came ~100 ms after sending; the delivery record was waiting in a 200 ms write buffer, and on Windows the worker was killed, not closed | A new message's record is written at once; quitting now asks the worker to close (see run 3) |
| 3   | Passed. But C's quit was seen by A and B only **~18 s** after its window closed | Same kill: connections were never closed, so peers noticed only through the heartbeat                                                           | Quit sends the worker a `quit` message and waits for it; the worker closes connections first |
| 4   | Passed (before the store/swarm close order change)                              | —                                                                                                                                               | —                                                                                            |

## Packaged build (2026-12-22)

`npm run package`, then two copies of `out/Knothole-win32-x64/Knothole.exe`. Packaged
builds can't be driven over the DevTools protocol, so this checks boot, create, pair
and quit through the `--create` / `--invite` startup flags and the console log.

| Check                                               | Run p5-pkg1      | Run p5-pkg2       | Run p7-final      |
| --------------------------------------------------- | ---------------- | ----------------- | ----------------- |
| user1 creates a room: invite printed after          | 10.3 s           | 9.0 s             | 12.0 s            |
| user2 pairs with that invite                        | 9.7 s, same room | 10.3 s, same room | 11.6 s, same room |
| `MODULE_NOT_FOUND` / unknown flag / uncaught errors | none             | none              | none              |
| Window closed (WM_CLOSE) → process exited           | 2.9 s, 2.3 s     | 2.8 s, 2.0 s      | 2.1 s, 1.9 s      |

Run p7-final is the same check on the code at `3001a47` (docs and project-file cleanup, after 1.0.5), rerun because the disk filled up during the first attempt.

`protomux` is in the packaged `node_modules`; `brittle` (dev only) and `test/` are not.

## Windows ZIP build (2026-12-22)

`npm run make:zip` (91 s), then the ZIP unzipped with `Expand-Archive` into a fresh
folder outside the repo, as on a second machine, and the same check as above run
against that copy.

| Check                                      | Run p6-zip1       | Run p6-zip2 (with event log) |
| ------------------------------------------ | ----------------- | ---------------------------- |
| ZIP size                                   | 179 MB            | 179 MB                       |
| user1 creates a room: invite printed after | 9.2 s             | 6.7 s                        |
| user2 pairs with that invite               | 30.3 s, same room | 9.5 s, same room             |
| Errors                                     | none              | none                         |
| Window closed (WM_CLOSE) → process exited  | 3.1 s, 4.0 s      | 2.2 s, 2.6 s                 |

In p6-zip2's event log, the two copies logged `connected` to each other 13 ms apart,
and each saw the other `online` 27–51 ms after that.

**1.0.5 ZIP (the first GitHub release):** `npm run make:zip` 86 s, 178,764,180 bytes,
SHA-256 `f3e21a3bd64ae70fb1fbf807f625dae88f1950467578813450cfd5a740be2d66`. Inside:
version 1.0.5, both the history and the update-reopen fixes, no certificate or storage
files. The same build, unpacked, with updates on: created a room (invite after 8 s), both
Bare workers running, no errors or crash events, closed in 1.6 s.

**1.0.6 ZIP (new app icon):** `npm run make:zip` 99 s, 179,116,037 bytes, SHA-256
`740a92b707c300cbbc8036883db5402f536599e2541238cfcc3a1796ba0f7d35`. Inside: version 1.0.6,
the Knothole logo as the exe icon, and no `docs/`, `site/` or `.github/` (now excluded
from the package). Extracted with Windows' Expand-Archive, then two copies: user1 created
a room (invite after 8.0 s), user2 joined with it 8.1 s later, same room, no errors in
either, closed in 1.9 s and 2.2 s.

### Logging a run on any machine

The worker prints timestamped `[knothole]` event lines. To keep them in a file when
starting the packaged app:

```bat
set ELECTRON_ENABLE_LOGGING=1
set ELECTRON_LOG_FILE=%CD%\knothole-log.txt
Knothole.exe
```

## Signed MSIX, installed on this machine (2026-12-22, version 1.0.1)

`npm run make` with `KNOTHOLE_SIGN_SHA1` set (Windows SDK 10.0.26100, self-signed
`CN=Knothole` test certificate trusted in Trusted People), then `Add-AppxPackage`.

| Check                                                                    | Result                                                                   |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `npm run make` (MSIX + ZIP, signed in postMake)                          | 102 s; MSIX 185 MB                                                       |
| Signer / status after trusting the certificate                           | `CN=Knothole` / Valid                                                    |
| Install (`Add-AppxPackage`)                                              | 8.7 s; Version 1.0.1.0, Publisher `CN=Knothole`, SignatureKind Developer |
| Launches with a renderer, both Bare workers (updater, chat) and no crash | **4 of 5**                                                               |
| Welcome screen shown                                                     | yes (screenshot)                                                         |
| Window closed (WM_CLOSE) → all processes gone (welcome screen, no room)  | 0.7 s                                                                    |
| `pear build --win32-x64-app …/Knothole.msix`                             | Build complete; deployment folder 177 MB                                 |

**The failed launch was the very first one after the first install**, from the Start
menu. The window stayed blank: the GPU and utility processes crashed with an access
violation in `ntdll.dll` (`0xc0000005`, Windows Error Reporting `MoAppCrash`), so no
renderer or worker started.

The cause was found later the same day: antivirus sandboxing (see "Blank window on the
first launch of a new build" below). The four launches after it all worked:

- two inside the package context (`Invoke-CommandInDesktopPackage`), one with
  `--storage` and one without;
- one from the Start menu;
- one from the Start menu after uninstalling, setting the app-data folders aside and
  reinstalling, to repeat a true first run.

If the window stays blank, close it and open it again.

### Rebuilt with the provision link (2026-12-22)

After `pear stage` and `pear provision`, `upgrade` was pointed at the provision link
and the MSIX rebuilt (same version 1.0.1). Windows won't install a package with the
same identity but different contents over the installed one, so the old one was
uninstalled first.

| Check                                           | Result                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| `npm run make` (MSIX + ZIP, signed in postMake) | 123 s; signer `CN=Knothole` / Valid                                 |
| Uninstall (`Remove-AppxPackage`) / install      | 3.2 s / 9.4 s                                                       |
| Installed `package.json`                        | version 1.0.1, `upgrade` = the provision link                       |
| Launch from the Start menu → window             | 6.4 s; renderer and both Bare workers running; welcome screen shown |
| Window closed (WM_CLOSE) → all processes gone   | 0.4 s                                                               |

## Over-the-air update, 1.0.1 → 1.0.2 (2026-12-22, one machine)

1.0.2 was built and signed as above (113 s), checked to boot from `out/`, then
`pear build` (11 s), `pear stage` (7 s) and `pear provision` (16 s, including pear's
10 s pause) onto the provision link. The provision link was seeded on this machine. The
installed 1.0.1 (updater on, default random delay) was then opened from the Start menu.
Times are from the launch, or from the click.

| Step                                                    | Result                                                      |
| ------------------------------------------------------- | ----------------------------------------------------------- |
| Launch → window                                         | 3.8 s                                                       |
| Launch → update file appears in `pear-runtime/next/5.0` | 24.9 s                                                      |
| Launch → full 185 MB file, size unchanged for 2 s       | by 34.2 s                                                   |
| "Update ready, restart" shown in the sidebar            | yes (screenshot, after entering a name)                     |
| Click → Windows deployment of 1.0.2 finished            | 15.4 s; registration deferred because the app was running   |
| Click → all app processes gone                          | 16.5 s                                                      |
| Installed version while the app stays closed            | still 1.0.1.0 after 180 s                                   |
| Next launch → `Get-AppxPackage` shows 1.0.2.0           | 4 s; window at 9.1 s, running from the 1.0.2 install folder |
| Download folder `pear-runtime/next`                     | emptied by 1.0.2 at startup                                 |

What a person saw on Windows in 1.0.2: the button closed the app and didn't reopen it, and
the new version started the next time they opened Knothole. From the version after 1.0.4
the app reopens itself (next section).

The update arrived within the 60 s boot grace, so it was fetched at once. An update that
arrives later in a session waits a random delay of up to an hour (`pear-runtime-updater`
default); this was not timed.

**First attempt failed, cause found:** after a restart of this laptop, the two
`pear seed` processes printed "announced", but a DHT lookup found no announcement for
either link, and the app and a test client found 0 peers. Two fresh Hyperswarm nodes on
the same machine found each other in about 5 s. After `pear sidecar shutdown` and
seeding again, the lookup found the seed and the update went through. If an update never
arrives, check that the seed can be found, not just that it says "announced".

## "Update ready, restart" reopens the app on Windows (2026-12-22, one machine)

On MSIX the button now starts a hidden PowerShell (through `cmd /c start`) that waits
for the app's processes to exit, then opens Knothole through `shell:AppsFolder`, which
makes Windows register the deferred update.

The code that matters runs in the version being updated _from_. To test it without
publishing another version, the fixed code was built as 1.0.3 for this run only and
installed over 1.0.4 (`Add-AppxPackage -ForceUpdateFromAnyVersion`). It then updated to
the published 1.0.4. A person clicked the button; times are from the Windows deployment
start that the click triggers.

| Step                                                 | Result          |
| ---------------------------------------------------- | --------------- |
| Open the test build → window / 1.0.4 downloaded      | 4 s / by 15.4 s |
| Click → old version's processes all gone             | 11.3 s          |
| Click → `Get-AppxPackage` shows 1.0.4.0              | 14.7 s          |
| Click → app reopened by itself, running from 1.0.4.0 | 18.0 s          |
| Crash events                                         | none            |

**What failed first:** the first version of this spawned `powershell.exe` with Node's
`detached: true`. That process has no console, and PowerShell never started, so the app
closed without reopening (the run from the published 1.0.3 build). A non-detached child
starts but is killed when the app exits. `cmd /c start` gives PowerShell its own
console (minimised, then hidden by `-WindowStyle Hidden`).

## Over-the-air update, 1.0.4 → 1.0.6 (2026-12-22, one machine)

1.0.6 MSIX built and signed (102 s, 185.8 MB, signature valid, same `CN=Knothole`
certificate), `pear build`, then `pear stage` (5 s) and `pear provision` (15 s), each after
a dry run. Seeded from this laptop after `pear sidecar shutdown`; a DHT lookup found the
seed (1 announcer, 3 relays). The installed 1.0.4 was opened from the Start menu.

| Step                                          | Result                                                                |
| --------------------------------------------- | --------------------------------------------------------------------- |
| Launch → window                               | 4.3 s                                                                 |
| Launch → `pear-runtime` store starts growing  | 16.6 s                                                                |
| Launch → download settled                     | by 26.8 s (+319 MB in the store)                                      |
| "Update ready, restart" clicked               | by the user                                                           |
| Click → Windows deployment of 1.0.6 finished  | 11.5 s; registration deferred because 1.0.4 was still running         |
| Next launch → `Get-AppxPackage` shows 1.0.6.0 | 2.5 s; window at 4.8 s, running from the 1.0.6 install folder         |
| After the update                              | title-bar icon is the Knothole logo; no crash events in the event log |

1.0.4's button closes the app without reopening it (the reopen fix shipped after 1.0.4),
so the new version started at the next launch.

**Not a bug, a capture artefact:** a window capture during this run seemed to show the
sidebar cut off at the bottom. The display is scaled to 125%, so the 1000×640 window is
1250×800 physical pixels, and the capture tool (not DPI-aware) recorded only the top-left
1000×640. A DPI-aware capture shows the whole sidebar, and in a dev copy at the default
size the sidebar's last row ends exactly at the bottom of the 578 px page.

## Blank window on the first launch of a new build (2026-12-22, cause found)

**Symptom:** the window opens blank. Two Chromium child processes (at least one a GPU
process) crash at startup with an access violation in `ntdll.dll` (`0xc0000005`,
offset `0x1a12d`, Windows Error Reporting `MoAppCrash`). The renderer and the Bare
workers only start once Windows Error Reporting has finished with the crashed processes:
37 s after launch in one measured run, never in the first one, which was closed blank.

**Cause: the antivirus on the test machine (Avast) sandboxing a new, unknown
executable.** Avast's AutoSandbox log names every `Knothole.exe` it saw, with its
decision:

| MSIX launches on this machine                                      | Avast sandboxed it                     | Crashed |
| ------------------------------------------------------------------ | -------------------------------------- | ------- |
| First run of each new build (1.0.1, 1.0.2, 1.0.3, 1.0.4)           | 4 of 4                                 | 4 of 4  |
| All other MSIX launches that day (at least 11, including 4 trials) | 0 of them (file on the exception list) | 0       |

The 4 trials installed a build that had already run, launched it from the Start menu,
and measured the renderer starting 3.7–4.4 s after the main process. Two unpacked
(non-MSIX) builds were also sandboxed once, with no crash events.

**What a user sees:** with Avast, or other antivirus that sandboxes unknown programs, the
first launch of each new version, including the one after an update, can open blank.
Closing and reopening it fixes it. Knothole's code can't prevent it. A code-signing
certificate with reputation would reduce it; the self-signed test certificate has none.

## Not tested yet

- T6 and T8 (need a second machine on another network).
- A three-person room where two of them can't hole-punch to each other. Presence would
  show the unreachable one as offline: "online" means connected to you.
- Long runs, many messages, or rooms with more than three people.
