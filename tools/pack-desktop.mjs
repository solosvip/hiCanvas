import { build } from 'esbuild'
import { packager } from '@electron/packager'
import { cp, mkdir, readFile, rm, writeFile, chmod } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import {stageContentChannelAssets} from './content-channel-assets.mjs'
import { channelBundleFiles } from '../server/content-channel-assets.mjs'
import { readWebFiles } from './bundled-packages.mjs'
import { NOTICES_DIRECTORY, RUNTIME_LICENSES, checkNotices, writeNotices } from './third-party-notices.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const stage = join(root, 'build', 'desktop-stage')
const notices = join(root, 'build', NOTICES_DIRECTORY)
const bundledFiles = []
const requireNotices = (directory, options) => { const problems = checkNotices(root, directory, options); if (problems.length) throw new Error(`第三方许可声明不完整：\n${problems.join('\n')}`) }
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
// 上一版留下、这一版不再需要的文件不进安装包。
await rm(stage, { recursive: true, force: true })
await mkdir(join(stage, 'runtime'), { recursive: true })
await mkdir(join(stage, 'desktop'), { recursive: true })
// 服务端依赖打入应用；Node/Electron 保持外部引用。esbuild 只用于源码宿主，
// 桌面已预打包 capture.js，运行时不会导入它（独立新进程回归守住）。
for (const [entry, output] of [['desktop/main.mjs', 'desktop/main.mjs'], ['bin/hicanvas-service.mjs', 'runtime/service.mjs'], ['bin/hicanvas-mcp.mjs', 'runtime/mcp.mjs']]) {
  const { metafile } = await build({ entryPoints: [join(root, entry)], outfile: join(stage, output), metafile: true, bundle: true, platform: 'node', format: 'esm', target: 'node24', external: ['electron','esbuild'], banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" } })
  bundledFiles.push(...Object.keys(metafile.inputs).map(path => resolve(path)))
}
await cp(join(root, 'desktop/preload.cjs'), join(stage, 'desktop/preload.cjs'))
await cp(join(root, 'skills'), join(stage, 'skills'), { recursive: true })
await cp(join(root, 'dist'), join(stage, 'dist'), { recursive: true })
await stageContentChannelAssets(stage)
// Server geometry now shapes text from the same original font bytes. Preserve
// their stable path for bundled service/MCP/desktop hosts as well as source runs.
await cp(join(root, 'renderer/fonts/files'), join(stage, 'renderer/fonts/files'), { recursive: true })
// fontkit's Node branch reads unicode-properties' public trie asset relative to
// the bundled module. Both service/MCP and the desktop main bundle need it.
const unicodeTrie = fileURLToPath(import.meta.resolve('unicode-properties/data.trie'))
for (const directory of ['runtime', 'desktop']) await cp(unicodeTrie, join(stage, directory, 'data.trie'))
await writeFile(join(stage, 'package.json'), JSON.stringify({ name: 'hicanvas', productName: 'hiCanvas', version: pkg.version, private: true, type: 'module', main: 'desktop/main.mjs', description: pkg.description }))
// The notices stay outside app.asar so the runtime's own license files can join them.
await writeNotices(root, [...readWebFiles(root), ...bundledFiles, ...await channelBundleFiles()], notices)
requireNotices(notices)
if (process.argv.includes('--bundle-only')) { console.log(stage); process.exit(0) }
if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Error('当前安装包仅支持 Apple 芯片 Mac。')
const identity = process.env.HICANVAS_SIGN_IDENTITY || 'Developer ID Application: Feng Shu (5QS2RDW5AK)'
const identities = execFileSync('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' })
if (!identities.includes(`"${identity}"`)) throw new Error('找不到指定 Developer ID 签名，未生成未签名安装包。')
const paths = await packager({ dir: stage, out: join(root, 'build', 'desktop'), name: 'hiCanvas', executableName: 'hiCanvas', platform: 'darwin', arch: 'arm64', electronVersion: pkg.devDependencies.electron, appBundleId: 'com.suxingxing.hicanvas', appCategoryType: 'public.app-category.graphics-design', appVersion: pkg.version, overwrite: true, asar: true, prune: false, extraResource: [notices], icon: join(root, 'build', 'hiCanvas.icns'), extendInfo: { CFBundleURLTypes: [{ CFBundleURLName: 'hiCanvas canvas', CFBundleURLSchemes: ['hicanvas'] }], NSHighResolutionCapable: true }, osxSign: { identity, hardenedRuntime: true, optionsForFile: () => ({ entitlements: join(root, 'desktop', 'entitlements.plist') }) } })
for (const path of paths) {
  const app = join(path, 'hiCanvas.app')
  const launcher = join(app, 'Contents', 'Resources', 'hicanvas-mcp')
  await writeFile(launcher, `#!/bin/sh\nHICANVAS_RESOURCES_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"\nexport HICANVAS_APP_ROOT="$HICANVAS_RESOURCES_DIR/app.asar"\nexport HICANVAS_DESKTOP_APP="$HICANVAS_RESOURCES_DIR/../.."\nexport ELECTRON_RUN_AS_NODE=1\nexec "$HICANVAS_RESOURCES_DIR/../MacOS/hiCanvas" "$HICANVAS_APP_ROOT/runtime/mcp.mjs" "$@"\n`)
  await chmod(launcher, 0o755)
  const shipped = join(app, 'Contents', 'Resources', NOTICES_DIRECTORY)
  await cp(join(path, 'LICENSE'), join(shipped, RUNTIME_LICENSES.electron))
  await cp(join(path, 'LICENSES.chromium.html'), join(shipped, RUNTIME_LICENSES.chromium))
  requireNotices(shipped, { runtime: true })
  // 启动器和运行环境许可都在 Resources 中，加入后重新封签主 bundle。
  execFileSync('/usr/bin/codesign', ['--force', '--sign', identity, '--options', 'runtime', '--entitlements', join(root, 'desktop', 'entitlements.plist'), app])
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])
  const zip = resolve(root, 'build', `hiCanvas-${pkg.version}-mac-arm64.zip`)
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', app, zip])
  console.log(`应用：${app}\n压缩包：${zip}`)
}
