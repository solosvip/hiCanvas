import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lastRuns, retriesFile, settle } from './cloud-records.mjs'
import { selectLater, twins } from './native-later.mjs'
import { cloudRules } from './native-select-rules.mjs'
import { nativeChecks } from './run-native-checks.mjs'

// After a merge a Mac goes a second time through some of Linux's checks: those the change reaches, and all of them once
// a day (#906). One wrongly left out would let a change through that only a Mac shows to be broken.
const check = (id, file, { args = [], part, merged = false } = {}) => ({ id, file, args, part, merged, where: merged ? 'mac' : 'linux' })
const linux = [check('text-1', 'text', { part: '1/2' }), check('text-2', 'text', { part: '2/2' }), check('typing-1', 'text', { args: ['--typing'] }),
  check('menu', 'readings', { args: ['menu'] }), check('bar', 'readings', { args: ['bar'] })]
const later = [check('text-1-mac', 'text', { part: '1/1', merged: true }), check('menu-mac', 'readings', { args: ['menu'], merged: true }),
  check('bar-mac', 'readings', { args: ['bar'], merged: true })]
const others = [...linux, ...later]

function records(ran) {
  const folder = mkdtempSync(join(tmpdir(), 'native-later-'))
  writeFileSync(join(folder, 'last-run.json'), JSON.stringify(ran))
  return folder
}

test('合并后在 Mac 上再看的，对应 Linux 上同一个检查、同样参数的那几份；按段分的只算和它有同一段的 (#906)', () => {
  assert.deepEqual(later.map(one => twins(one, others).map(other => other.id)), [['text-1', 'text-2'], ['menu'], ['bar']])
  const pieces = one => ({ 'text-1': ['甲', '乙'], 'text-2': ['丙'], 'text-1-mac': ['乙'] })[one.id]
  assert.deepEqual(twins(later[0], others.filter(one => one.id !== 'typing-1'), pieces).map(other => other.id), ['text-1'])
})

test('合并后在 Mac 上再看的：改动碰得到的跑，碰不到又在一天里跑过的不跑，其余都跑 (#906)', () => {
  const now = Date.parse('2026-12-23T22:00:00Z'), hours = count => new Date(now - count * 3600000).toISOString()
  const store = records({ 'text-1-mac': hours(2), 'menu-mac': hours(2), 'bar-mac': hours(25) })
  const choosing = ids => ({ now, choose: (_root, folder, asked) => {
    assert.equal(folder, store)
    assert.deepEqual(asked.map(one => one.id), ['text-1', 'text-2', 'menu', 'bar'], '只问有份在 Mac 上再看的')
    return { ids, lines: [] }
  } })
  try {
    assert.deepEqual(selectLater('', store, later, others, choosing([])).ids, ['bar-mac'], '超过一天没跑过')
    assert.deepEqual(selectLater('', store, later, others, choosing(['text-2'])).ids, ['text-1-mac', 'bar-mac'], '对应的有一份碰得到就跑')
    const { lines } = selectLater('', store, later, others, choosing(['text-2']))
    assert.deepEqual(lines, ['text-1-mac：要跑，改动碰得到 text-2', 'menu-mac：不跑，改动碰不到，上次是 2026-12-23 20:00（UTC）',
      'bar-mac：要跑，一天里没在 GitHub 的 Mac 上跑过'])
    writeFileSync(join(store, 'last-run.json'), '{}')
    assert.deepEqual(selectLater('', store, later, others, choosing([])).ids, later.map(one => one.id), '没跑过的都跑')
    // One with nothing on Linux to go by.
    const alone = check('alone-mac', 'alone', { merged: true })
    writeFileSync(join(store, 'last-run.json'), JSON.stringify({ 'alone-mac': hours(1) }))
    assert.deepEqual(selectLater('', store, [alone], [...others, alone], { now, choose: () => ({ ids: [], lines: [] }) }).ids, ['alone-mac'])
  } finally { rmSync(store, { recursive: true, force: true }) }
})

test('合并后在 Mac 上再看的：取不到 main 的记录就全跑 (#906)', () => {
  const store = mkdtempSync(join(tmpdir(), 'native-later-')), all = nativeChecks.filter(one => one.merged)
  try {
    const { ids } = selectLater(fileURLToPath(new URL('../', import.meta.url)), store, all, nativeChecks, { rules: cloudRules })
    assert.deepEqual(ids, all.map(one => one.id))
  } finally { rmSync(store, { recursive: true, force: true }) }
})

test('main 整轮过了，记下每项是什么时候跑的；没轮到的留着上次的时间，超过一天的不留 (#906)', () => {
  const folder = records({ 'menu-mac': '2026-12-23T02:00:00.000Z', 'bar-mac': '2026-12-21T02:00:00.000Z' })
  try {
    writeFileSync(join(folder, retriesFile([{ where: 'mac' }], '1/3')), '{"text-1-mac": 0}')
    settle(folder, { commit: 'a', now: new Date('2026-12-23T22:00:00Z') })
    assert.deepEqual(lastRuns(folder), { 'menu-mac': '2026-12-23T02:00:00.000Z', 'text-1-mac': '2026-12-23T22:00:00.000Z' })
    assert.deepEqual(JSON.parse(readFileSync(join(folder, 'retry-history.json'), 'utf8')).map(run => run.commit), ['a'])
  } finally { rmSync(folder, { recursive: true, force: true }) }
})
