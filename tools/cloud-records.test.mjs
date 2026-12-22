import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { kept, retriesFile, retryingAgain, settle, withRun } from './cloud-records.mjs'
import { decide } from './main-alarm.mjs'
import { cloudRules, selectRules } from './native-select-rules.mjs'
import { selectChecks } from './native-select.mjs'
import { nativeChecks } from './run-native-checks.mjs'

// On the cloud a pull request runs only the native checks its change touches, by the
// records main's run left; main's run is the net (#329).
const rule = (rules, path) => rules.find(([pattern]) => pattern.test(path))?.slice(1)

test('云端按改动挑：改云端检查的设置在云端全跑、在本机不用跑；别的和本机一样', () => {
  assert.deepEqual(rule(cloudRules, '.github/workflows/checks.yml'), ['all', '云端检查的设置'])
  assert.equal(rule(selectRules, '.github/workflows/checks.yml')[0], 'none')
  for (const path of ['README.md', 'package.json', 'tools/run-native-checks.mjs', 'tools/x.test.mjs', 'docs/a.md', '.claude/settings.json'])
    assert.deepEqual(rule(cloudRules, path), rule(selectRules, path), path)
})

test('云端按改动挑：取不到 main 的记录就全跑', () => {
  const store = mkdtempSync(join(tmpdir(), 'cloud-records-')), cloud = nativeChecks.filter(check => check.cloud).slice(0, 3)
  try {
    const { ids, lines } = selectChecks(fileURLToPath(new URL('../', import.meta.url)), store, cloud, { rules: cloudRules })
    assert.deepEqual(ids, cloud.map(check => check.id)); assert.match(lines[0], /全跑/)
  } finally { rmSync(store, { recursive: true, force: true }) }
})

test('每类机器的第 1 台各写各的重试次数：真外壳那台和普通 Mac 同号也不同名，收到一起不会互相盖掉（#369、#788）', () => {
  const kinds = [...new Set(nativeChecks.map(check => check.where))], folder = mkdtempSync(join(tmpdir(), 'cloud-records-'))
  assert.ok(kinds.includes('mac') && kinds.includes('shell') && kinds.includes('linux'))
  try {
    for (const kind of kinds) {
      const checks = nativeChecks.filter(check => check.where === kind)
      writeFileSync(join(folder, retriesFile(checks, '1/4')), JSON.stringify(Object.fromEntries(checks.map(check => [check.id, 0]))))
    }
    settle(folder, { commit: 'a' })
    const [{ retries }] = JSON.parse(readFileSync(join(folder, 'retry-history.json'), 'utf8'))
    assert.deepEqual(Object.keys(retries).sort(), nativeChecks.map(check => check.id).sort())
  } finally { rmSync(folder, { recursive: true, force: true }) }
})

test('main 的记录：各台的重试次数并进历史、只留最近几次，记下全部通过；同一项最近 5 次里有 3 次要重试就报', () => {
  const folder = mkdtempSync(join(tmpdir(), 'cloud-records-'))
  try {
    const linux = share => retriesFile([{ where: 'linux' }], share)
    writeFileSync(join(folder, linux('1/24')), '{"embeds": 1, "frame": 0}')
    writeFileSync(join(folder, linux('2/24')), '{"note": 0}')
    writeFileSync(join(folder, retriesFile([{ where: 'mac' }], '1/3')), '{"outlines-2": 0}')
    writeFileSync(join(folder, 'retry-history.json'), JSON.stringify([{ commit: 'a', retries: { embeds: 1 } }, { commit: 'b', retries: { embeds: 0 } }]))
    assert.deepEqual(settle(folder, { commit: 'c', now: new Date('2026-12-02T00:00:00Z') }), [])
    const history = JSON.parse(readFileSync(join(folder, 'retry-history.json'), 'utf8'))
    assert.deepEqual(history.at(-1), { commit: 'c', at: '2026-12-02T00:00:00.000Z', retries: { embeds: 1, frame: 0, note: 0, 'outlines-2': 0 } })
    assert.ok(!existsSync(join(folder, linux('1/24'))), '并进去的就删掉')
    assert.ok(existsSync(join(folder, 'last-full.json')), '记下全部通过，24 小时内按改动挑')
    writeFileSync(join(folder, linux('1/24')), '{"embeds": 1}')
    assert.deepEqual(settle(folder, { commit: 'd' }), [{ id: 'embeds', times: 3, of: 4 }])
  } finally { rmSync(folder, { recursive: true, force: true }) }
  const runs = Array.from({ length: 12 }, (_, i) => ({ commit: String(i), retries: { x: i < 9 ? 1 : 0 } }))
  assert.equal(runs.reduce(withRun, []).length, kept)
  assert.deepEqual(retryingAgain(runs), [], '只看最近 5 次：后 3 次没重试，前面的不算')
})

test('main 兜底：没过就开工单，已有开着的就记进去，再次全过就关掉；被下一次推送取消的不管', () => {
  const pass = { rules: { result: 'success' }, tests: { result: 'success' }, native: { result: 'success' }, records: { result: 'success' } }
  assert.deepEqual(decide(pass, []), { act: 'none', failed: [] })
  assert.deepEqual(decide(pass, [50]), { act: 'close', failed: [] })
  const broken = { ...pass, native: { result: 'failure' }, records: { result: 'skipped' } }
  assert.deepEqual(decide(broken, []), { act: 'open', failed: ['native'] })
  assert.deepEqual(decide(broken, [50]), { act: 'add', failed: ['native'] })
  assert.deepEqual(decide({ ...pass, records: { result: 'failure' } }, []), { act: 'open', failed: ['records'] }, '反复重试也算没过')
  assert.deepEqual(decide({ ...broken, tests: { result: 'cancelled' } }, [50]), { act: 'none', failed: [] })
})
