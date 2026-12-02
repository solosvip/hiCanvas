import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { nativeChecks, shard } from './run-native-checks.mjs'
import { shareOf } from './run-test-shard.mjs'

// The whole check runs on several CI machines at once (#316). These keep the shares
// together equal to the whole, so nothing drops out when a machine is added or a
// check is added.
const workflow = readFileSync(new URL('../.github/workflows/checks.yml', import.meta.url), 'utf8')
const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts
const times = JSON.parse(readFileSync(new URL('./native-check-times.json', import.meta.url), 'utf8'))
const job = name => workflow.split(/\n {2}(?=[a-z]+:\n)/).find(block => block.startsWith(`${name}:`))
const parts = name => job(name).match(/part: \[([\d, ]+)\]/)[1].split(',').map(Number)

test('真机检查：分到几台机器的合起来正好是全部上云端的，不漏不重；每台和最多的那台差不到一项', () => {
  const cloud = nativeChecks.filter(check => check.cloud)
  for (const count of [1, 3, 8, 12]) {
    const shares = Array.from({ length: count }, (_, i) => shard(cloud, times, i + 1, count).map(check => check.id))
    assert.deepEqual(shares.flat().sort(), cloud.map(check => check.id).sort(), `${count} 台`)
    const loads = shares.map(ids => ids.reduce((sum, id) => sum + times[id], 0)), longest = Math.max(...cloud.map(check => times[check.id]))
    assert.ok(Math.max(...loads) - Math.min(...loads) <= longest, `${count} 台：${loads}`)
  }
})

test('真机检查：名字不重，检查文件都在，上云端的都有实测时间，时间表里没有多余的', () => {
  const ids = nativeChecks.map(check => check.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const check of nativeChecks) assert.ok(check.id === 'renderer-smoke' || existsSync(new URL(`./renderer-preview/${check.file}-check.mjs`, import.meta.url)), check.id)
  assert.deepEqual(Object.keys(times).sort(), nativeChecks.filter(check => check.cloud).map(check => check.id).sort())
  // Every check script in the folder is one of them, or said why not.
  const files = readdirSync(new URL('./renderer-preview/', import.meta.url)).filter(name => name.endsWith('-check.mjs')).map(name => name.replace('-check.mjs', ''))
  const used = new Set(nativeChecks.map(check => check.file)), parts = ['export', 'flatten', 'output'], kept = ['clip-visibility']
  assert.deepEqual(files.filter(name => !used.has(name) && !parts.includes(name) && !kept.includes(name)), [])
})

test('单元测试：几份合起来正好是全部测试文件，不漏不重', () => {
  const files = ['tools', 'server'].flatMap(dir => readdirSync(new URL(`../${dir}/`, import.meta.url)).filter(name => name.endsWith('.test.mjs')).map(name => `${dir}/${name}`))
  for (const count of [1, 2, 5]) {
    const shares = Array.from({ length: count }, (_, i) => shareOf(files, i + 1, count))
    assert.deepEqual(shares.flat().sort(), [...files].sort(), `${count} 份`)
    assert.ok(Math.max(...shares.map(share => share.length)) - Math.min(...shares.map(share => share.length)) <= 1)
  }
})

test('CI 跑的就是完整检查的全部：规则与构建、每一份单元测试、每一台的真机检查', () => {
  assert.equal(scripts.check, 'npm test && npm run check:rules --')
  assert.equal(scripts.test, 'node tools/check.mjs && node tools/run-tests.mjs')
  assert.match(workflow, /npm run check:rules -- --base/)
  const tests = parts('tests'), native = parts('native'), counting = list => Array.from({ length: list.length }, (_, i) => i + 1)
  assert.deepEqual(tests, counting(tests))
  assert.ok(job('tests').includes(`node tools/run-test-shard.mjs \${{ matrix.part }}/${tests.length}\n`))
  assert.deepEqual(native, counting(native))
  assert.ok(job('native').includes(`run-native-checks.mjs --where cloud --shard \${{ matrix.part }}/${native.length}\n`))
  // The rules job also runs check.mjs, which npm test begins with.
  assert.match(scripts['check:rules'], /node tools\/check\.mjs$/)
})

test('缓存：每台机器的 npm 缓存不看版本号，main 上存的 Electron 缓存和真机检查用的是同一份 (#318)', () => {
  const key = `jq 'del(.version, .packages[""].version)' package-lock.json > .scratch/npm-cache-key.json`
  for (const name of ['rules', 'tests', 'native']) {
    const block = job(name)
    assert.ok(block.indexOf(key) !== -1 && block.indexOf(key) < block.indexOf('actions/setup-node'), `${name} 先算好不含版本号的缓存认法`)
    assert.ok(block.includes('cache-dependency-path: .scratch/npm-cache-key.json'), `${name} 用这个认法`)
  }
  const electron = block => block.slice(block.indexOf('path: |', block.indexOf('id: electron'))).split('\n').slice(0, 4).join('\n')
  assert.equal(electron(job('rules')), electron(job('native')))
  assert.match(electron(job('native')), /key: electron-/)
})
