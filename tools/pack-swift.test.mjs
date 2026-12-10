import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appBundleId, mcpLauncher } from './pack-swift.mjs'
import { infoPlist } from './swift-shell.mjs'

// The packed Swift app (#620) is the app the person installs: it has the app's identity, takes the
// hicanvas: links and needs macOS 26; its MCP launcher runs on the app's own Node and files.
test('打出的 Swift 版用正式应用的身份、接 hicanvas: 链接、最低 macOS 26，Info.plist 是合法的', t => {
  const plist = infoPlist({ version: '1.2.3', bundleId: appBundleId, links: true })
  assert.equal(appBundleId, 'com.suxingxing.hicanvas')
  assert.match(plist, /<key>CFBundleIdentifier<\/key><string>com\.suxingxing\.hicanvas<\/string>/)
  assert.match(plist, /<key>CFBundleURLTypes<\/key><array><dict><key>CFBundleURLName<\/key><string>hiCanvas canvas<\/string>/)
  assert.match(plist, /<key>CFBundleURLSchemes<\/key><array><string>hicanvas<\/string><\/array><\/dict><\/array>/)
  assert.match(plist, /<key>LSMinimumSystemVersion<\/key><string>26\.0<\/string>/)
  if (process.platform !== 'darwin') return
  const folder = mkdtempSync(join(tmpdir(), 'hicanvas-pack-swift-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  writeFileSync(join(folder, 'Info.plist'), plist)
  const read = JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', join(folder, 'Info.plist')], { encoding: 'utf8' }))
  assert.deepEqual(read.CFBundleURLTypes, [{ CFBundleURLName: 'hiCanvas canvas', CFBundleURLSchemes: ['hicanvas'] }])
  assert.equal(read.CFBundleShortVersionString, '1.2.3')
  // Plain http to *.localhost alone, where the content pages are (#654): nothing broader.
  assert.deepEqual(read.NSAppTransportSecurity, { NSExceptionDomains: { localhost: { NSIncludesSubdomains: true, NSExceptionAllowsInsecureHTTPLoads: true } } })
})

test('MCP 启动器用包里的 Node 跑包里的 MCP，参数原样转交，不靠电脑上装的 Node', t => {
  const folder = mkdtempSync(join(tmpdir(), 'hicanvas-pack-swift-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const resources = join(folder, 'hiCanvas.app', 'Contents', 'Resources')
  mkdirSync(join(resources, 'node', 'bin'), { recursive: true })
  // A stand-in for the app's Node: says what it was started with and where it was told the app is.
  writeFileSync(join(resources, 'node', 'bin', 'node'), '#!/bin/sh\necho "$0|$1|$2|$HICANVAS_APP_ROOT|$HICANVAS_DESKTOP_APP"\n')
  chmodSync(join(resources, 'node', 'bin', 'node'), 0o755)
  writeFileSync(join(resources, 'hicanvas-mcp'), mcpLauncher)
  chmodSync(join(resources, 'hicanvas-mcp'), 0o755)
  const said = execFileSync(join(resources, 'hicanvas-mcp'), ['--flag'], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } }).trim()
  const real = execFileSync('/bin/sh', ['-c', 'cd "$1" && pwd', 'sh', resources], { encoding: 'utf8' }).trim()
  assert.equal(said, [`${real}/node/bin/node`, `${real}/app/runtime/mcp.mjs`, '--flag', `${real}/app`, `${real}/../..`].join('|'))
  assert.equal(readFileSync(join(resources, 'hicanvas-mcp'), 'utf8').includes('ELECTRON_RUN_AS_NODE'), false)
})
