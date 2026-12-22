import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('边记录边跑没过的检查再跑一次（照样记录），第二次算数并记下重跑；不记录的不重跑；真坏的两次都没过；main 上记录两次都过不了的不记录再跑一次 (#329)', async () => {
  const { attempt } = await import('./run-native-checks.mjs')
  const fake = codes => {
    const calls = [], aside = []
    const start = async (check, env, recording) => { calls.push(recording); return { id: check.id, code: codes[calls.length - 1], seconds: 10 } }
    return { calls, aside, options: { start, read: () => 'out\n', aside: id => aside.push(id), clear: () => {} } }
  }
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
  assert.deepEqual((await attempt({ id: 'connection-3' }, {}, '/rec', { ...run.options, fallback: true })).result,
    { id: 'connection-3', code: 0, seconds: 30, rerun: true, unrecorded: true })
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
