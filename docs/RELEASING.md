# Releasing

How a Knothole version is built, signed and published. There are two channels:

| Channel                 | Artifact                           | Who gets it           | Updates                     |
| ----------------------- | ---------------------------------- | --------------------- | --------------------------- |
| **GitHub release**      | `Knothole-win32-x64-<version>.zip` | Anyone; unzip and run | Manual (download a new ZIP) |
| **Pear (over the air)** | Signed `Knothole.msix`             | Installed MSIX copies | Automatic, peer to peer     |

## Contents

- [Release checklist](#release-checklist)
- [1. Version](#1-version)
- [2. Verify](#2-verify)
- [3. GitHub release (ZIP)](#3-github-release-zip)
- [4. Signed MSIX](#4-signed-msix)
- [5. Publish over Pear](#5-publish-over-pear)
- [6. Landing page](#6-landing-page)
- [Continuous integration](#continuous-integration)

## Release checklist

- [ ] Version bumped in `package.json` and `build/AppxManifest.xml`
- [ ] `npm run lint` and `npm test` pass
- [ ] `npm run package` builds and the packaged app boots, creates a room and quits cleanly
- [ ] [CHANGELOG.md](../CHANGELOG.md) updated
- [ ] ZIP built, checked and attached to a GitHub release with its SHA-256
- [ ] Download link, version and size in `site/index.html` point to the new ZIP
- [ ] (OTA) MSIX built, signed, staged and provisioned; seeder confirmed reachable
- [ ] Results recorded in [TESTING.md](TESTING.md)

## 1. Version

```sh
npm version 1.2.3 --no-git-tag-version
```

Then set the same version in `build/AppxManifest.xml` (`Identity Version="1.2.3.0"`).
`npm run make` also rewrites it in place; commit the result either way. Versions must be
plain `x.y.z`: a pre-release suffix produces an invalid MSIX version.

Updates only move forward. To roll back, release the old code under a higher version.

## 2. Verify

```sh
npm run lint
npm test
npm run package
```

Start `out/Knothole-win32-x64/Knothole.exe` with a fresh `--storage`, create a room,
and close it. Module resolution differs between development and packaged builds, so
this is the check that matters for worker changes.

## 3. GitHub release (ZIP)

```sh
npm run make:zip
sha256sum out/make/zip/win32/x64/Knothole-win32-x64-<version>.zip
gh release create knothole-<version> out/make/zip/win32/x64/Knothole-win32-x64-<version>.zip \
  --target main --title "Knothole <version>" --notes-file <notes.md>
```

- Tags are named `knothole-<version>`.
- Include install steps, the SHA-256 and known limits in the notes.
- The ZIP is not code-signed: Windows SmartScreen asks users to confirm on first run.
- Check the uploaded asset's digest on the release page matches your SHA-256.

## 4. Signed MSIX

Over-the-air updates need an installed, signed MSIX.

**One-time setup**

1. Install the Windows SDK signing and packaging tools (`makeappx`, `makepri`,
   `signtool`). The SDK installer features `OptionId.SigningTools` and
   `OptionId.UWPManaged` are enough.
2. Have a code-signing certificate in `Cert:\CurrentUser\My` whose subject matches the
   manifest's `Publisher` (`CN=Knothole`). **The Publisher must never change between
   releases**, or Windows refuses to update installed copies.

**Build**

```sh
KNOTHOLE_SIGN_SHA1=<certificate thumbprint> npm run make
```

The MSIX maker's own signing is turned off; `postMake` signs `out/make/msix/x64/Knothole.msix`
with `signtool` and fails the build unless Windows reports the manifest's Publisher as
the signer. No `.pfx` is ever written. Without `KNOTHOLE_SIGN_SHA1` the MSIX is
unsigned.

The file must be named `Knothole.msix` (the updater addresses the bundle as
`<productName>.msix`); the Forge config sets this.

> The current builds use a self-signed test certificate, which each machine must trust
> before installing. Public distribution of the MSIX needs a certificate from a trusted
> authority.

## 5. Publish over Pear

Knothole's installed copies follow the `pear://` link in `package.json#upgrade`. Pear's
pipeline has three links:

| Link          | Role                                                                    |
| ------------- | ----------------------------------------------------------------------- |
| **Stage**     | Where each build is staged first (`pear touch` mints one locally).      |
| **Provision** | The link installs follow; the value of `package.json#upgrade`.          |
| **Multisig**  | Optional production link signed by several keys (`pear.json#multisig`). |

```sh
# Build the deployment directory from the signed MSIX (keep it outside the repo).
pear build --package=./package.json \
  --win32-x64-app ./out/make/msix/x64/Knothole.msix \
  --target ../deploy/knothole-<version>

# Stage it. Prints the versioned stage link, pear://0.<length>.<stage key>.
pear stage <stage-link> ../deploy/knothole-<version>

# Provision that version onto the link installs follow.
pear provision <versioned-stage-link> <provision-link> pear://0.0.<provision key>

# Keep it available: at least one seeder must be online and reachable.
pear seed <provision-link>
```

Run each `stage` and `provision` with `--dry-run` first.

**Seeding notes**

- Installed apps download but never seed. Keep dedicated `pear seed` processes running,
  ideally on more than one machine.
- "announced" is not proof of reachability. If installs never receive an update, look
  the topic up on the DHT; if the seeder is missing, run `pear sidecar shutdown` and
  seed again.
- A seeder behind a firewall or symmetric NAT can stage and provision locally but never
  serves anyone. Seed from a host with a public address or a cone NAT.
- Multisig (`pear multisig`) needs the source seeded by **two other machines** before
  `verify` and `commit` will run.

**What users see:** a release appended within 60 s of their app starting downloads at
once; otherwise after a random delay of up to an hour. The sidebar then offers
**Update ready, restart**, which closes the app and reopens it on the new version.

Pear's own guide: [Deploying and releasing apps](https://docs.pears.com/explanation/deployment-releasing-apps-p2p).

## 6. Landing page

The site at [knothole.vercel.app](https://knothole.vercel.app/) is the static page in
`site/` (one HTML file and its images, no build step). The Vercel project `knothole` is
connected to this repository with **Root Directory** `site`:

- A push to `main` that changes `site/` deploys to production automatically.
- Pushes that don't touch `site/` are skipped (Ignored Build Step:
  `git diff --quiet HEAD^ HEAD -- .`).
- To deploy again without a change, use **Redeploy** in the Vercel dashboard, or
  `vercel redeploy <deployment-url> --target production`.
- If a deploy breaks the site, `vercel promote <last-good-deployment-url>` puts the
  previous one back.

On each release, update the download link, version and size in `site/index.html`.

## Continuous integration

| Workflow                                                      | Trigger                         | Does                                                                                                                                             |
| ------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`integrate.yml`](../.github/workflows/integrate.yml)         | Push and pull request to `main` | Installs dependencies, runs `npm run lint` (Prettier, lunte, TypeScript) and `npm test`.                                                         |
| [`build-release.yml`](../.github/workflows/build-release.yml) | Manual                          | Multi-platform distributables from the Pear template, gated on a `release` environment with signing secrets. Not used for Knothole releases yet. |
