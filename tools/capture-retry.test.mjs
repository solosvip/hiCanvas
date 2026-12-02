import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readdirSync, readFileSync } from 'node:fs'
import { installCaptureRetry, retryCapture } from './renderer-preview/capture-retry.mjs'

// A screenshot Chromium could not take because no frame was ready (#331) is taken again,
// and only that one; every Electron entry of the native checks installs the retry.
const viz = () => Object.assign(new Error('UnknownVizError'))

test('截图：遇到 UnknownVizError 重画后再截，最多再截两次，每次都打出来；别的错误照常抛出', async () => {
  const lines = [], repaints = []
  let calls = 0
  const flaky = failures => async () => { calls++; if (calls <= failures) throw viz(); return 'png' }
  const options = { wait: 0, log: line => lines.push(line) }
  assert.equal(await retryCapture(flaky(2), () => repaints.push(calls), options), 'png')
  assert.deepEqual([calls, repaints, lines.length], [3, [1, 2], 2])
  assert.match(lines[0], /^NATIVE-RETRY .*UnknownVizError.*第 1 次/)
  calls = 0; lines.length = 0
  await assert.rejects(retryCapture(flaky(3), () => {}, options), /UnknownVizError/)
  assert.deepEqual([calls, lines.length], [3, 2], '第三次还失败就报错')
  calls = 0; lines.length = 0
  await assert.rejects(retryCapture(async () => { calls++; throw new Error('Object has been destroyed') }, () => {}, options), /destroyed/)
  assert.deepEqual([calls, lines.length], [1, 0], '别的错误不重试')
})

test('装上以后，每个新开的页面截图都会重试；装两次也只包一层', async () => {
  const app = new EventEmitter(), output = []
  installCaptureRetry(app); installCaptureRetry(app)
  assert.equal(app.listenerCount('web-contents-created'), 1)
  let calls = 0, painted = 0
  const contents = { capturePage: async () => { calls++; if (calls === 1) throw viz(); return 'png' }, invalidate: () => { painted++ }, isDestroyed: () => false }
  app.emit('web-contents-created', {}, contents)
  const log = console.log
  console.log = line => output.push(line)
  try { assert.equal(await contents.capturePage(), 'png') } finally { console.log = log }
  assert.deepEqual([calls, painted, output.length], [2, 1, 1])
})

test('真机检查起的每个 Electron 入口都装了截图重试', () => {
  const folder = new URL('./renderer-preview/', import.meta.url), entries = new Set()
  const scripts = [...readdirSync(folder).filter(name => name.endsWith('-check.mjs')).map(name => new URL(name, folder)), new URL('./renderer-smoke.mjs', import.meta.url)]
  for (const script of scripts) for (const [, path] of readFileSync(script, 'utf8').matchAll(/spawnElectron\([^,]+,\s*\[\s*(?:resolve|join)\(root,\s*'tools\/renderer-preview\/([^']+\.mjs)'/g)) entries.add(path)
  assert.ok(entries.has('electron.mjs') && entries.size >= 5, [...entries].join(' '))
  for (const entry of entries) assert.match(readFileSync(new URL(entry, folder), 'utf8'), /\ninstallCaptureRetry\(app\)\n/, entry)
})
