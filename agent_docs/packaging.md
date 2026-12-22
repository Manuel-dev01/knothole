# Packaging gotchas (`forge.config.js`, `build/`, `flatpak/`)

> Read before touching `forge.config.js`, `build/`, or `flatpak/`, or when
> rebranding or changing signing. Only non-obvious, code-verified facts — the
> code is the reference for everything else. Index: [AGENTS.md](../AGENTS.md).

- **asar must stay off**: workers are spawned by an external Bare binary from real
  file paths; asar breaks every spawn.
- The `readPackageJson` hook validates the upgrade key and runs for `start` too
  (hence fresh-clone failures); `UPGRADE_KEY` overrides the field at package time.
- `preMake` rewrites the `AppxManifest.xml` Version **in place** (dirties git;
  handles plain `x.y.z` only — prereleases produce an invalid MSIX version).
- `AppxManifest.xml`: Publisher CN must equal the signing cert's CN and stay stable
  across builds or Windows rejects OTA updates. Rebrand fields appear in several
  places; only Version is auto-synced.
- **MSIX signing** (`forge.config.js`): with `KNOTHOLE_SIGN_SHA1=<thumbprint>`, the MSIX
  maker's own signing is off and `postMake` signs each `.msix` with the Windows SDK's
  `signtool /sha1 … /s My` (a cert in the CurrentUser store; no `.pfx`), then checks
  that `Get-AuthenticodeSignature` reports the manifest's Publisher as signer, failing
  the build otherwise. `WINDOWS_SIGN_HOOK` (the template's CI path) still goes to the
  maker. With neither set, the MSIX is **unsigned**: left to itself,
  `electron-windows-msix` creates a 99-year exportable "dev cert" in the user's store and
  exports a `.pfx` whenever no certificate file is given, even with a hook. Also,
  `@electron/windows-sign` only logs a hook's errors, so a failing hook yields an
  unsigned package without failing the build.
- The MSIX is named `Knothole.msix` (`outputFileName: appName`). Given any other
  name, `pear build` stops with "expected Knothole but got …", because the updater
  addresses the bundle as `<productName>.msix`.
- Building the MSIX needs only the Windows SDK's `makeappx`, `makepri` and `signtool`,
  which come with the SDK features `OptionId.SigningTools` and `OptionId.UWPManaged`
  (`winsdksetup /features …`). The full SDK bundle has 87 packages, and its default
  selection failed here for lack of disk space.
- macOS signing activates only when `MAC_CODESIGN_IDENTITY` is set
  (+ `KEYCHAIN_PROFILE` for notarization). The `APPLE_*` vars in the README are
  consumed by the CI action, **not** by `forge.config.js`.
- The snap maker force-sets `base: core24`, strict confinement, name/version and
  the app command (`HelloPear --no-sandbox`) **after** merging config — overriding
  those in the `snapcraft` block is silently ignored.
- The flatpak maker emits a **tarball** consumed by `flatpak/*.yml`, whose
  URLs/sha512 are localhost placeholders; version syncs by hand in three places.
- No deb/rpm makers are installed. The zip maker (`@electron-forge/maker-zip`) is
  configured for **win32 only**: `npm run make:zip` builds just the ZIP (no Windows SDK
  or certificate needed), while `npm run make` on Windows runs MSIX **and** ZIP, and the
  MSIX maker fails without the Windows SDK. The ZIP is unsigned and its updater stays
  off, so it is for test machines, not releases. The prebuild plugins rename
  (not merge) darwin prebuilds and prune non-target platforms.
- `allowScripts` is a convention for allow-scripts tooling — nothing enforces it
  locally.
