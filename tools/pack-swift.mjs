// Packs the Swift app (ADR 0025, #620) into build/swift/hiCanvas.app and its zip: the shell built for
// release; in its resources the app's files (app/, tools/desktop-stage.mjs),
// Node's own build (node/bin/node, tools/bundled-node.mjs), the notices with Node's license, and the
// hicanvas-mcp launcher that runs MCP on that Node. Both are signed with the Developer ID and the
// hardened runtime; only Node gets the JIT it needs (desktop/mac/node.entitlements). Not notarized:
// that sends the app to Apple, and is asked of the person first. Needs npm run build and
// build/hiCanvas.icns (npm run desktop:pack-swift does both, checks the release first and tries the app).
// With --bundle-only (npm run desktop:bundle) it stops short of the app: the app's files staged into
// build/desktop-stage and the notices into build/third-party-licenses, as the checks and the
// development shell's notices window need them.
import { chmodSync, cpSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NOTICES_DIRECTORY, RUNTIME } from './third-party-notices.mjs'
import { requireNotices, signingIdentity, stageApp } from './desktop-stage.mjs'
import { bundledNode, nodeCompiles } from './bundled-node.mjs'
import { infoPlist } from './swift-shell.mjs'
import { holdControlPort } from './shell-control.mjs'

export const appBundleId = 'com.suxingxing.hicanvas'

// The MCP launcher AI tools are given (Contents/Resources/hicanvas-mcp): MCP on the app's own Node,
// from the app's own files, whatever Node the computer has or lacks.
export const mcpLauncher = `#!/bin/sh
HICANVAS_RESOURCES_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
export HICANVAS_APP_ROOT="$HICANVAS_RESOURCES_DIR/app"
export HICANVAS_DESKTOP_APP="$HICANVAS_RESOURCES_DIR/../.."
exec "$HICANVAS_RESOURCES_DIR/node/bin/node" "$HICANVAS_APP_ROOT/runtime/mcp.mjs" "$@"
`

const root = fileURLToPath(new URL('../', import.meta.url))
const megabytes = bytes => `${(bytes / 1e6).toFixed(1)} MB`

export async function bundleSwift() {
  const stage = join(root, 'build', 'desktop-stage')
  await stageApp({ root, stage, notices: join(root, 'build', NOTICES_DIRECTORY) })
  console.log(stage)
}

export async function packSwift() {
  const identity = signingIdentity()
  const icon = join(root, 'build', 'hiCanvas.icns')
  if (!existsSync(icon)) throw new Error('没有 build/hiCanvas.icns：先运行 npm run desktop:icon。')
  const packageDirectory = join(root, 'desktop', 'mac')
  execFileSync('swift', ['build', '-c', 'release', '--package-path', packageDirectory], { stdio: 'inherit' })
  const built = execFileSync('swift', ['build', '-c', 'release', '--package-path', packageDirectory, '--show-bin-path'], { encoding: 'utf8' })
  const binary = join(built.trim(), 'hiCanvas')
  // The checks' control port is in the development build only (#621).
  holdControlPort(binary, false)
  const out = join(root, 'build', 'swift'), app = join(out, 'hiCanvas.app'), contents = join(app, 'Contents')
  const resources = join(contents, 'Resources'), notices = join(resources, NOTICES_DIRECTORY)
  rmSync(out, { recursive: true, force: true })
  mkdirSync(join(contents, 'MacOS'), { recursive: true })
  cpSync(binary, join(contents, 'MacOS', 'hiCanvas'))
  const { version } = await stageApp({ root, stage: join(resources, 'app'), notices })
  writeFileSync(join(contents, 'Info.plist'), infoPlist({ version, bundleId: appBundleId, links: true }))
  cpSync(icon, join(resources, 'hiCanvas.icns'))
  const node = await bundledNode(), shippedNode = join(resources, 'node', 'bin', 'node')
  mkdirSync(join(resources, 'node', 'bin'), { recursive: true })
  cpSync(node.node, shippedNode)
  cpSync(node.license, join(notices, RUNTIME.licenses.node))
  requireNotices(root, notices, { packed: true })
  writeFileSync(join(resources, 'hicanvas-mcp'), mcpLauncher)
  chmodSync(join(resources, 'hicanvas-mcp'), 0o755)
  // Inside out: Node first, with its own entitlements, then the app, which seals everything in it.
  const entitlements = join(packageDirectory, 'node.entitlements')
  const signing = ['--force', '--sign', identity, '--options', 'runtime']
  execFileSync('/usr/bin/codesign', [...signing, '--identifier', `${appBundleId}.node`, '--entitlements', entitlements, shippedNode])
  execFileSync('/usr/bin/codesign', [...signing, app])
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])
  if (!nodeCompiles(shippedNode)) throw new Error('包里的 Node 在强化运行时下跑不了即时编译的代码。')
  const zip = join(out, `hiCanvas-${version}-mac-arm64.zip`)
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', app, zip])
  const installed = Number(execFileSync('/usr/bin/du', ['-sk', app], { encoding: 'utf8' }).split('\t')[0]) * 1024
  console.log(`应用：${app}\n压缩包：${zip}\n压缩包 ${megabytes(statSync(zip).size)}，装好后 ${megabytes(installed)}，Node ${node.version}`)
  return { app, zip }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await (process.argv.includes('--bundle-only') ? bundleSwift() : packSwift())
