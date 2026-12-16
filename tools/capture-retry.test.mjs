import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
  // Not a count: the entries go one by one as their checks move to WebKit (#622).
  assert.ok(entries.has('electron.mjs'), [...entries].join(' '))
  for (const entry of entries) assert.match(readFileSync(new URL(entry, folder), 'utf8'), /\ninstallCaptureRetry\(app\)\n/, entry)
})

test('一次运行里同一项截图重试超过 1 次就判失败，1 次照常通过并记下；本来就失败的不变 (#337)', async () => {
  const { settle } = await import('./run-native-checks.mjs')
  const { retriesIn } = await import('./renderer-preview/capture-retry.mjs')
  const line = 'NATIVE-RETRY 截图遇到 UnknownVizError，重画后再截（第 1 次）', passed = { id: 'embeds', code: 0, seconds: 50 }
  assert.equal(retriesIn(`a\n${line}\nb\n  ${line}\n`), 1, '只数行首的')
  assert.equal(settle(passed, 'all good\n'), passed)
  assert.deepEqual(settle(passed, `${line}\n`), { ...passed, retries: 1 })
  assert.deepEqual(settle(passed, `${line}\nx\n${line}\n`), { ...passed, code: 1, retries: 2 })
  assert.deepEqual(settle({ ...passed, code: 3 }, `${line}\n${line}\n`), { ...passed, code: 3, retries: 2 })
})

test('起 Electron 的地方都把它的输出交给检查日志，重试的行才数得到 (#337)', () => {
  const files = [...readdirSync(new URL('./renderer-preview/', import.meta.url)).map(name => `renderer-preview/${name}`), ...readdirSync(new URL('./', import.meta.url))].filter(name => name.endsWith('.mjs') && !name.endsWith('.test.mjs'))
  const found = []
  for (const name of files) {
    const text = readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')
    if (name === 'electron-launch.mjs' || !text.includes('spawnElectron(')) continue
    found.push(name)
    const spawns = [...text.matchAll(/spawnElectron\(/g)].map(({ index }) => { const rest = text.slice(index, index + 800), end = rest.indexOf('})'); return end === -1 ? rest : rest.slice(0, end) }).join('\n')
    for (const [, stdio] of spawns.matchAll(/stdio\s*:\s*(\[[^\]]*\]|'[^']*'|"[^"]*")/g)) {
      const parts = stdio.startsWith('[') ? stdio.slice(1, -1).split(',').map(part => part.trim().replace(/['"]/g, '')) : [stdio.replace(/['"]/g, '')]
      assert.equal(parts.length === 1 ? parts[0] : parts[1], 'inherit', `${name}：${stdio}`)
    }
  }
  // Not a count: it shrinks with every check moved to WebKit (#622) and is none once Electron goes (#624).
  // Some in each folder shows the scan reached both.
  assert.ok(found.some(name => name.startsWith('renderer-preview/')), `renderer-preview 里没找到起 Electron 的文件：${found}`)
  assert.ok(found.some(name => !name.includes('/')), `tools 里没找到起 Electron 的文件：${found}`)
})

test('边记录边跑没过的检查再跑一次（照样记录），第二次算数并记下重跑；不记录的不重跑；真坏的两次都没过；main 上记录两次都过不了的不记录再跑一次 (#329)', async () => {
  const { attempt } = await import('./run-native-checks.mjs')
  const fake = codes => { const calls = [], aside = []; return { calls, aside, options: { start: async (check, env, recording) => { calls.push(recording); return { id: check.id, code: codes[calls.length - 1], seconds: 10 } }, read: () => 'out\n', aside: id => aside.push(id), clear: () => {} } } }
  let run = fake([1, 0])
  assert.deepEqual((await attempt({ id: 'connection-3' }, {}, '/rec', run.options)).result, { id: 'connection-3', code: 0, seconds: 20, rerun: true })
  assert.deepEqual([run.calls, run.aside], [['/rec', '/rec'], ['connection-3']])
  run = fake([1, 1])
  assert.equal((await attempt({ id: 'x' }, {}, '/rec', run.options)).result.code, 1)
  run = fake([1])
  assert.deepEqual((await attempt({ id: 'x' }, {}, null, run.options)).result, { id: 'x', code: 1, seconds: 10 }); assert.equal(run.calls.length, 1)
  run = fake([0])
  assert.equal((await attempt({ id: 'x' }, {}, '/rec', run.options)).result.rerun, undefined)
  // On main's cloud run one that fails twice recorded runs once more unrecorded, which decides.
  run = fake([1, 1, 0])
  assert.deepEqual((await attempt({ id: 'connection-3' }, {}, '/rec', { ...run.options, fallback: true })).result, { id: 'connection-3', code: 0, seconds: 30, rerun: true, unrecorded: true })
  assert.deepEqual([run.calls, run.aside], [['/rec', '/rec', null], ['connection-3', 'connection-3']])
  run = fake([1, 1, 1])
  assert.equal((await attempt({ id: 'x' }, {}, '/rec', { ...run.options, fallback: true })).result.code, 1)
  run = fake([1, 1])
  assert.equal((await attempt({ id: 'x' }, {}, '/rec', run.options)).result.unrecorded, undefined, '本机不退到不记录')
})

test('每项第一次跑之前清空它的记录文件夹：上一轮中途停掉留下的进程标记不算这一轮的 (#486)', async () => {
  const { attempt } = await import('./run-native-checks.mjs')
  const folder = mkdtempSync(join(tmpdir(), 'native-record-')), stale = join(folder, 'node', 'started-123')
  mkdirSync(join(folder, 'node'))
  writeFileSync(stale, '')
  const seen = []
  const start = async check => { seen.push(existsSync(stale)); return { id: check.id, code: 0, seconds: 10 } }
  try {
    const { result } = await attempt({ id: 'toolbar' }, {}, folder, { start, read: () => 'out\n', aside: () => {} })
    assert.deepEqual([result.code, seen], [0, [false]])
  } finally { rmSync(folder, { recursive: true, force: true }) }
  // Not recording: nothing to empty.
  const cleared = []
  await attempt({ id: 'toolbar' }, {}, null, { start, read: () => 'out\n', aside: () => {}, clear: path => cleared.push(path) })
  assert.deepEqual(cleared, [])
})
