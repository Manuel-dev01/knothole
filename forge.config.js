const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')
const plink = require('pear-link')

const pkg = require('./package.json')
const appName = pkg.productName ?? pkg.name

/** @returns {{ version: string, binDir: string } | undefined} newest installed Windows SDK */
function getWindowsKit() {
  const programFiles = process.env['PROGRAMFILES(X86)'] || process.env.PROGRAMFILES
  if (!programFiles) return undefined
  const kitsDir = path.join(programFiles, 'Windows Kits')
  try {
    for (const kit of fs.readdirSync(kitsDir).sort().reverse()) {
      const binDir = path.join(kitsDir, kit, 'bin')
      if (!fs.existsSync(binDir)) continue
      const version = fs
        .readdirSync(binDir)
        .filter((d) => /^\d+\.\d+\.\d+\.\d+$/.test(d))
        .sort()
        .pop()
      if (version) return { version, binDir: path.join(binDir, version) }
    }
  } catch {
    return undefined
  }
}

function getWindowsKitVersion() {
  return getWindowsKit()?.version
}

// MSIX signing (see agent_docs/packaging.md):
// - KNOTHOLE_SIGN_SHA1 = thumbprint of a code-signing cert in the CurrentUser\My store whose
//   subject equals the AppxManifest Publisher. postMake signs each .msix with the SDK's
//   signtool and checks the signer, failing the build if either goes wrong. No .pfx needed.
// - WINDOWS_SIGN_HOOK = the template's hook (CI), passed through to the MSIX maker.
// - Neither: the MSIX is left unsigned. (electron-windows-msix would otherwise create a
//   self-signed "dev cert" in the user's certificate store and export a .pfx, silently.)
const signSha1 = process.env.KNOTHOLE_SIGN_SHA1?.replace(/\s/g, '')
const appxManifest = path.join(__dirname, 'build', 'AppxManifest.xml')

function manifestPublisher() {
  const match = fs.readFileSync(appxManifest, 'utf-8').match(/<Identity [^>]*Publisher="([^"]*)"/)
  if (!match) throw new Error('No Identity Publisher in build/AppxManifest.xml')
  return match[1]
}

function signMsix(file) {
  const kit = getWindowsKit()
  if (!kit) throw new Error('KNOTHOLE_SIGN_SHA1 is set but no Windows SDK (signtool) was found')
  const signtool = path.join(kit.binDir, 'x64', 'signtool.exe')
  execFileSync(signtool, ['sign', '/sha1', signSha1, '/s', 'My', '/fd', 'SHA256', file], {
    stdio: 'inherit'
  })
  const signer = execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    `(Get-AuthenticodeSignature -LiteralPath '${file.replace(/'/g, "''")}').SignerCertificate.Subject`
  ])
    .toString()
    .trim()
  if (signer !== manifestPublisher()) {
    throw new Error(`${file} is signed by "${signer}", not "${manifestPublisher()}"`)
  }
}

let packagerConfig = {
  icon: 'build/icon',
  // UI sources, tests, build config and repo-only files stay out of the app; renderer/dist is what ships.
  // (Added to packager's default ignores; devDependencies are pruned separately.)
  ignore: [
    /^\/ui(\/|$)/,
    /^\/shared(\/|$)/,
    /^\/test(\/|$)/,
    // Repo-only content: docs and screenshots, the landing page, CI workflows.
    /^\/(docs|site|\.github)(\/|$)/,
    /^\/vite\.config\.mjs$/,
    /^\/tsconfig(\.\w+)?\.json$/
  ],
  protocols: [{ name: appName, schemes: [pkg.name] }],
  derefSymlinks: true,
  extendInfo: {
    ElectronTeamID: '1A2B3C4D5E'
  }
}

if (process.argv.includes('--platform=mas')) {
  packagerConfig = {
    ...packagerConfig,
    osxSign: {
      identity: process.env.MAS_DISTRIBUTION_IDENTITY,
      provisioningProfile: process.env.MAS_PROVISIONING_PROFILE,
      optionsForFile: (filePath) => {
        let entitlements
        if (filePath.includes('.app/')) {
          entitlements = path.join(__dirname, 'build', 'entitlements.mas.inherit.plist')
        } else {
          entitlements = path.join(__dirname, 'build', 'entitlements.mas.plist')
        }
        return { entitlements, hardenedRuntime: false }
      }
    }
  }
} else if (process.env.MAC_CODESIGN_IDENTITY) {
  packagerConfig = {
    ...packagerConfig,
    osxSign: {
      identity: process.env.MAC_CODESIGN_IDENTITY,
      optionsForFile: () => ({
        entitlements: path.join(__dirname, 'build', 'entitlements.mac.plist')
      })
    },
    osxNotarize: {
      tool: 'notarytool',
      keychainProfile: process.env.KEYCHAIN_PROFILE
    }
  }
}

module.exports = {
  packagerConfig,

  makers: [
    {
      name: '@electron-forge/maker-dmg',
      platforms: ['darwin'],
      config: {}
    },
    {
      name: '@electron-forge/maker-pkg',
      platforms: ['mas'],
      config: {
        identity: process.env.MAS_INSTALLER_DISTRIBUTION_IDENTITY
      }
    },
    {
      name: '@electron-forge/maker-msix',
      platforms: ['win32'],
      config: {
        // pear build requires the app file to be named <productName>.msix (the updater's
        // bundle name); the maker's default adds platform and version.
        outputFileName: appName,
        appManifest: path.join(__dirname, 'build', 'AppxManifest.xml'),
        packageAssets: path.join(__dirname, 'build', 'msix-assets'),
        windowsKitVersion: getWindowsKitVersion(),
        ...(process.env.WINDOWS_SIGN_HOOK && !signSha1
          ? {
              windowsSignOptions: {
                hookModulePath: process.env.WINDOWS_SIGN_HOOK
              }
            }
          : { sign: false }) // signed in postMake (KNOTHOLE_SIGN_SHA1), or not at all
      }
    },
    {
      // Unsigned ZIP of the packaged app, for testing on another Windows machine
      // without the Windows SDK or a certificate: `npm run make:zip`, unzip, run
      // Knothole.exe. OTA updates stay off outside an MSIX install.
      name: '@electron-forge/maker-zip',
      platforms: ['win32'],
      config: {}
    },
    {
      name: 'pear-electron-forge-maker-appimage',
      platforms: ['linux'],
      config: {
        icons: [
          { file: 'build/icon/icon-16x16.png', size: 16 },
          { file: 'build/icon/icon-32x32.png', size: 32 },
          { file: 'build/icon/icon-64x64.png', size: 64 },
          { file: 'build/icon/icon-128x128.png', size: 128 },
          { file: 'build/icon/icon-256x256.png', size: 256 },
          { file: 'build/icon/icon-512x512.png', size: 512 }
        ]
      }
    },
    {
      name: 'pear-electron-forge-maker-flatpak',
      platforms: ['linux'],
      config: {
        appId: 'io.github.manuel_dev01.Knothole',
        icon: `${packagerConfig.icon}.png`,
        comment: 'Peer-to-peer chat with no server',
        categories: ['Network', 'Chat']
      }
    },
    {
      name: 'pear-electron-forge-maker-snap',
      platforms: ['linux'],
      config: {
        icon: `${packagerConfig.icon}.png`,
        snapcraft: {
          summary: 'Peer-to-peer chat with no server',
          description:
            'Join a room by invite, see who is online, and send messages that wait until the other person is back. Built on Pear (Hyperswarm, Autobase).',
          contact: 'https://github.com/Manuel-dev01/knothole/issues',
          license: 'Apache-2.0',
          issues: 'https://github.com/Manuel-dev01/knothole/issues',
          website: 'https://github.com/Manuel-dev01/knothole',
          app: {
            extensions: ['gnome'],
            plugs: [
              'desktop',
              'desktop-legacy',
              'home',
              'x11',
              'wayland',
              'audio-playback',
              'audio-record',
              'camera',
              'opengl',
              'network',
              'network-bind',
              'browser-support',
              'network-status'
            ],
            environment: {
              TMPDIR: '$XDG_RUNTIME_DIR'
            }
          },
          part: {
            'stage-packages': ['libatomic1']
          }
        }
      }
    }
  ],

  hooks: {
    // Build the React UI into renderer/dist before start, package and make.
    // With PEAR_DEV_SERVER_URL set, Electron loads the Vite dev server instead.
    generateAssets: async () => {
      if (process.env.PEAR_DEV_SERVER_URL) return
      const { build } = await import('vite')
      await build({ configFile: path.join(__dirname, 'vite.config.mjs'), logLevel: 'warn' })
    },
    readPackageJson: async (forgeConfig, packageJson) => {
      if (process.env.UPGRADE_KEY) {
        packageJson.upgrade = process.env.UPGRADE_KEY
      }

      try {
        plink.parse(packageJson.upgrade)
      } catch {
        throw new Error('Use `pear touch` to get a valid upgrade key for package.json#upgrade')
      }

      return packageJson
    },
    preMake: async () => {
      fs.rmSync(path.join(__dirname, 'out', 'make'), { recursive: true, force: true })

      const manifest = path.join(__dirname, 'build', 'AppxManifest.xml')
      const msixVersion = pkg.version.replace(/^(\d+\.\d+\.\d+)$/, '$1.0')
      const xml = fs.readFileSync(manifest, 'utf-8')
      fs.writeFileSync(manifest, xml.replace(/Version="[^"]*"/, `Version="${msixVersion}"`))
    },
    postMake: async (forgeConfig, results) => {
      for (const result of results) {
        if (result.platform !== 'win32') continue
        for (const artifact of result.artifacts) {
          if (!artifact.endsWith('.msix')) continue
          if (signSha1) signMsix(artifact)
          const standardDir = path.join(__dirname, 'out', `${appName}-win32-${result.arch}`)
          fs.mkdirSync(standardDir, { recursive: true })
          const dest = path.join(standardDir, path.basename(artifact))
          fs.renameSync(artifact, dest)
          fs.mkdirSync(path.dirname(artifact), { recursive: true })
          fs.copyFileSync(dest, artifact)
          result.artifacts[result.artifacts.indexOf(artifact)] = dest
        }
      }
    }
  },

  plugins: [
    {
      name: 'electron-forge-plugin-universal-prebuilds',
      config: {}
    },
    {
      name: 'electron-forge-plugin-prune-prebuilds',
      config: {}
    }
  ]
}
