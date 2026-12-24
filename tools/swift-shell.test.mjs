import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { devBundleId, devEnvironment, infoPlist, shellBinary, shellLocalizations } from './swift-shell.mjs'

// The Swift shell while developing (#617) runs beside the person's installed app: it must keep to
// folders and a port of its own and never take the app's identity or its hicanvas: links.
test('开发版外壳只用自己的目录、技能目录和端口，不顶替正式应用的身份，也不接 hicanvas: 链接', () => {
  const base = join('/tmp', 'swift-shell-test')
  const env = devEnvironment(base, '43238')
  for (const name of ['HICANVAS_DESKTOP_CONFIG_DIR', 'HICANVAS_PROJECT_DIR', 'HICANVAS_CANVAS_DIR', 'HICANVAS_SETTINGS_DIR', 'HICANVAS_SKILL_HOME']) {
    assert.ok(env[name].startsWith(`${base}/`), `${name}: ${env[name]}`)
  }
  assert.equal(env.HICANVAS_URL, 'http://127.0.0.1:43238')
  assert.notEqual(new URL(devEnvironment(base).HICANVAS_URL).port, '43218')
  const plist = infoPlist({ version: '1.2.3' })
  assert.notEqual(devBundleId, 'com.suxingxing.hicanvas')
  assert.match(plist, new RegExp(`<key>CFBundleIdentifier</key><string>${devBundleId.replace(/\./g, '\\.')}</string>`))
  assert.doesNotMatch(plist, /CFBundleURLTypes|CFBundleURLSchemes|hicanvas</)
  assert.match(plist, /<key>CFBundleShortVersionString<\/key><string>1\.2\.3<\/string>/)
  assert.match(plist, /<key>LSMinimumSystemVersion<\/key><string>26\.0<\/string>/)
  // The development build loads the content pages' *.localhost origins as the packed app does (#654).
  assert.match(plist, /<key>NSAppTransportSecurity<\/key><dict><key>NSExceptionDomains<\/key><dict><key>localhost<\/key><dict>/)
  assert.doesNotMatch(plist, /NSAllowsArbitraryLoads/)
  // The system's own menu items and buttons come in the computer's language, as Electron's did.
  assert.ok(['en', 'zh_CN', 'zh_TW'].every(language => shellLocalizations.includes(language)))
  assert.match(plist, /<key>CFBundleLocalizations<\/key><array><string>af<\/string>/)
})

test('编好的外壳程序存在说好的地方，下次有它就不再编；没说放哪就照常编 (#883)', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'shell-binary-')), built = join(folder, 'built'), kept = join(folder, 'kept/hiCanvas')
  let times = 0
  const build = () => { times++; return built }
  try {
    await writeFile(built, 'program')
    assert.equal(shellBinary('', build), built)
    assert.deepEqual([shellBinary(kept, build), await readFile(kept, 'utf8'), times], [kept, 'program', 2])
    assert.deepEqual([shellBinary(kept, build), times], [kept, 2], '存着的直接拿')
  } finally { await rm(folder, { recursive: true, force: true }) }
})
