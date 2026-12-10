import { packager } from '@electron/packager'
import { cp, writeFile, chmod } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { NOTICES_DIRECTORY, RUNTIMES } from './third-party-notices.mjs'
import { requireNotices, signingIdentity, stageApp } from './desktop-stage.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const stage = join(root, 'build', 'desktop-stage')
const notices = join(root, 'build', NOTICES_DIRECTORY)
// The Swift app is packed by tools/pack-swift.mjs (#620), from the same staged files.
const pkg = await stageApp({ root, stage, notices, shell: 'desktop/main.mjs', runtime: 'electron' })
await cp(join(root, 'desktop/preload.cjs'), join(stage, 'desktop/preload.cjs'))
if (process.argv.includes('--bundle-only')) { console.log(stage); process.exit(0) }
const identity = signingIdentity()
const paths = await packager({ dir: stage, out: join(root, 'build', 'desktop'), name: 'hiCanvas', executableName: 'hiCanvas', platform: 'darwin', arch: 'arm64', electronVersion: pkg.devDependencies.electron, appBundleId: 'com.suxingxing.hicanvas', appCategoryType: 'public.app-category.graphics-design', appVersion: pkg.version, overwrite: true, asar: true, prune: false, extraResource: [notices], icon: join(root, 'build', 'hiCanvas.icns'), extendInfo: { CFBundleURLTypes: [{ CFBundleURLName: 'hiCanvas canvas', CFBundleURLSchemes: ['hicanvas'] }], NSHighResolutionCapable: true }, osxSign: { identity, hardenedRuntime: true, optionsForFile: () => ({ entitlements: join(root, 'desktop', 'entitlements.plist') }) } })
for (const path of paths) {
  const app = join(path, 'hiCanvas.app')
  const launcher = join(app, 'Contents', 'Resources', 'hicanvas-mcp')
  await writeFile(launcher, `#!/bin/sh\nHICANVAS_RESOURCES_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"\nexport HICANVAS_APP_ROOT="$HICANVAS_RESOURCES_DIR/app.asar"\nexport HICANVAS_DESKTOP_APP="$HICANVAS_RESOURCES_DIR/../.."\nexport ELECTRON_RUN_AS_NODE=1\nexec "$HICANVAS_RESOURCES_DIR/../MacOS/hiCanvas" "$HICANVAS_APP_ROOT/runtime/mcp.mjs" "$@"\n`)
  await chmod(launcher, 0o755)
  const shipped = join(app, 'Contents', 'Resources', NOTICES_DIRECTORY)
  await cp(join(path, 'LICENSE'), join(shipped, RUNTIMES.electron.licenses.electron))
  await cp(join(path, 'LICENSES.chromium.html'), join(shipped, RUNTIMES.electron.licenses.chromium))
  requireNotices(root, shipped, { runtime: 'electron' })
  // 启动器和运行环境许可都在 Resources 中，加入后重新封签主 bundle。
  execFileSync('/usr/bin/codesign', ['--force', '--sign', identity, '--options', 'runtime', '--entitlements', join(root, 'desktop', 'entitlements.plist'), app])
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])
  const zip = resolve(root, 'build', `hiCanvas-${pkg.version}-mac-arm64.zip`)
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', app, zip])
  console.log(`应用：${app}\n压缩包：${zip}`)
}
