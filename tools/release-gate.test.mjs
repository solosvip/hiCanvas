import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stopped } from './merge-guard.mjs'
import { fingerprint, fullStamp, markFull } from './native-coverage.mjs'
import { asRollup, everyCheck, releaseVerdict } from './release-gate.mjs'

// A release is held to a full local pass on exactly its code and a green cloud on its
// commit, checked by the tools rather than remembered (#338).
const green = asRollup([{ name: '规则与构建', status: 'completed', conclusion: 'success' }, { name: '真机检查 1/18', status: 'completed', conclusion: 'skipped' }])

test('发版闸门：有没提交的改动、没全部通过过、全部通过是在别的代码上、云端没全绿，都不发版', () => {
  const stamp = { at: '2026-12-02T20:00:00.000Z', code: 'abc' }, rounds = [{ display_title: '整轮 full', conclusion: 'success' }]
  assert.equal(releaseVerdict({ dirty: '', stamp, code: 'abc', checks: green, rounds }), null)
  assert.match(releaseVerdict({ dirty: ' M package.json', stamp, code: 'abc', checks: green, rounds }), /没提交的改动/)
  assert.match(releaseVerdict({ dirty: '', stamp: null, code: 'abc', checks: green, rounds }), /还没有在这份代码上全部通过过/)
  assert.match(releaseVerdict({ dirty: '', stamp: { at: stamp.at }, code: 'abc', checks: green, rounds }), /还没有在这份代码上全部通过过/, '旧记录没有指纹')
  assert.match(releaseVerdict({ dirty: '', stamp, code: 'abd', checks: green, rounds }), /是在别的代码上/)
  // With no check left for this Mac (#716) no full pass is asked for; the cloud still is.
  assert.equal(releaseVerdict({ dirty: '', stamp: null, code: 'abc', checks: green, rounds, local: false }), null)
  assert.equal(releaseVerdict({ dirty: '', stamp, code: 'abd', checks: green, rounds, local: false }), null)
  assert.match(releaseVerdict({ dirty: '', stamp: null, code: 'abc', checks: [], local: false }), /云端检查还没开始/)
  assert.match(releaseVerdict({ dirty: '', stamp, code: 'abc', checks: [] }), /当前提交上云端检查还没开始.*再发版/)
  assert.match(releaseVerdict({ dirty: '', stamp, code: 'abc', checks: asRollup([{ name: '单元测试 2/3', status: 'completed', conclusion: 'failure' }]) }), /没全过：单元测试 2\/3/)
  assert.match(releaseVerdict({ dirty: '', stamp, code: 'abc', checks: asRollup([{ name: '规则与构建', status: 'in_progress', conclusion: null }]) }), /没跑完/)
})

test('发版闸门：合并后那一轮不是每项都跑（#906），发版前要有手动的整轮全跑过一次', () => {
  const asked = rounds => releaseVerdict({ dirty: '', stamp: null, code: 'abc', checks: green, rounds, local: false })
  const round = (title, conclusion) => ({ display_title: title, conclusion })
  assert.equal(asked([round('Merge pull request #1 from x/y', 'success'), round('整轮 full', 'success')]), null)
  const short = [[], [round('Merge pull request #1 from x/y', 'success')], [round('整轮 full', 'failure')], [round('整轮 full', null)],
    [round('整轮 record', 'success')]]
  for (const rounds of short) assert.match(asked(rounds), /整轮全跑、全过的一次：先运行 gh workflow run checks\.yml --ref main -f mode=full/)
})

test('发版闸门：全部通过的记录带上那份代码的指纹——和文件先后无关，任何一个文件变了就不同', () => {
  const files = new Map([['a.js', '1'], ['b.js', '2']])
  assert.equal(fingerprint(files), fingerprint(new Map([['b.js', '2'], ['a.js', '1']])))
  assert.notEqual(fingerprint(files), fingerprint(new Map([['a.js', '1'], ['b.js', '3']])))
  assert.notEqual(fingerprint(files), fingerprint(new Map([['a.js', '1']])))
  const store = mkdtempSync(join(tmpdir(), 'release-gate-'))
  try {
    markFull(store, 'abc'); assert.equal(JSON.parse(readFileSync(fullStamp(store), 'utf8')).code, 'abc')
    markFull(store); assert.equal(JSON.parse(readFileSync(fullStamp(store), 'utf8')).code, undefined, '跑的过程中代码变了就不记指纹')
  } finally { rmSync(store, { recursive: true, force: true }) }
})

test('everyCheck：分页读全、刚好一页、空结果、条数不足时抛错', () => {
  // 1. 分页读全：total=250，每页100，应请求3页并返回250条
  let calls = 0
  const askMultiPage = () => {
    calls++
    // 每页返回100条，名称用调用序号区分（run-1-0..run-1-99, run-2-0..）
    return { total_count: 250, check_runs: Array.from({ length: 100 }, (_, i) => ({ name: `run-${calls}-${i}` })) }
  }
  const result = everyCheck(askMultiPage, 'abc123')
  assert.equal(result.length, 250, '分页读全应拿到250条')
  assert.equal(result[0].name, 'run-1-0')
  assert.equal(result[100].name, 'run-2-0')
  assert.equal(result[200].name, 'run-3-0')
  assert.equal(calls, 3, '应请求3页')

  // 2. 刚好一页：total=50，一页就够
  const askOnePage = () => ({ total_count: 50, check_runs: Array.from({ length: 50 }, (_, i) => ({ name: `run-${i}` })) })
  assert.equal(everyCheck(askOnePage, 'abc123').length, 50)

  // 3. 空结果：total=0
  const askEmpty = () => ({ total_count: 0, check_runs: [] })
  assert.equal(everyCheck(askEmpty, 'abc123').length, 0)

  // 4. 条数不足：total=200 但只给150条（第1页100，第2页只50），抛错
  const askShort = path => {
    const page = Number(path.match(/page=(\d+)/)[1])
    return page === 1
      ? { total_count: 200, check_runs: Array.from({ length: 100 }, (_, i) => ({ name: `run-${i}` })) }
      : { total_count: 200, check_runs: Array.from({ length: 50 }, (_, i) => ({ name: `run-${100+i}` })) }
  }
  assert.throws(() => everyCheck(askShort, 'abc123'), /GitHub 说有 200 条检查结果，只给了 150 条/)
})

test('发版闸门：打包先过闸门；会话里手动建 GitHub 发布也先过闸门', () => {
  const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts
  assert.match(scripts['desktop:pack-swift'], /^node tools\/release-gate\.mjs && /)
  // The packed app is tried on GitHub's Mac, in the whole round the gate asks for, never on the person's computer (#882).
  assert.doesNotMatch(scripts['desktop:pack-swift'], /smoke-desktop/)
  const packed = readFileSync(new URL('../.github/workflows/checks.yml', import.meta.url), 'utf8').match(/\n {2}packed-app:\n[\s\S]*?(?=\n {2}\S)/)[0]
  assert.match(packed, /\n {4}if: \$\{\{ inputs\.mode == 'full' && !inputs\.try \}\}\n {4}runs-on: macos-26\n/)
  assert.match(packed, /node tools\/pack-swift\.mjs\n {6}- run: node tools\/smoke-desktop\.mjs build\/swift\/hiCanvas\.app\n/)
  assert.equal(scripts['desktop:pack'], 'npm run desktop:pack-swift')
  const branch = () => 'main'
  assert.match(stopped('gh release create v0.1.0 --notes x', branch, () => '本机还没有在这份代码上全部通过过真机检查'), /^不发版：本机还没有/)
  assert.equal(stopped('gh release create v0.1.0 --notes x', branch, () => null), null)
  assert.equal(stopped('gh release view v0.1.0', branch, () => 'x'), null, '只看不拦')
})
