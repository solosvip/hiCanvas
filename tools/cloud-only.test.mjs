import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// As on the person's own computer: nothing there says GitHub, and no test runner stands around what is started.
const here = { ...process.env }
for (const name of ['GITHUB_ACTIONS', 'NODE_TEST_CONTEXT']) delete here[name]
const run = args => spawnSync(process.execPath, args, { cwd: root, env: here, encoding: 'utf8' })

test('不在 GitHub 的机器上：单条测试、整套测试、真机检查、试打好的应用，都在第一步停下，说清改到哪里跑（#882）', () => {
  for (const args of [
    ['tools/test-sandbox.mjs'],
    ['--test', 'tools/work-queue.test.mjs'],
    ['tools/run-tests.mjs'],
    ['tools/run-tests.mjs', 'tools/work-queue.test.mjs'],
    ['tools/run-native-checks.mjs', '--only', 'host'],
    ['tools/run-native-checks.mjs', '--where', 'local'],
    ['tools/renderer-preview/host-check.mjs'],
    ['tools/smoke-desktop.mjs'],
  ]) {
    const { status, stdout, stderr } = run(args)
    assert.equal(status, 1, args.join(' '))
    assert.match(stdout + stderr, /停：测试和检查一条都不在这台电脑上跑[\s\S]+gh workflow run checks\.yml/, args.join(' '))
  }
})

test('只列名字不跑、看用法，在哪都行', () => {
  const list = run(['tools/run-native-checks.mjs', '--only', 'host,tests-1', '--list'])
  assert.equal(list.status, 0, list.stderr)
  assert.match(list.stdout, /host/)
  assert.equal(run(['tools/run-native-checks.mjs', '--help']).status, 0)
})

// Every test loads the sandbox first (tools/check.mjs holds that); the checks in the real browser are held here.
test('每一项真机检查，自己敲也先过这一道', () => {
  const goal = join(root, 'tools/test-sandbox.mjs'), known = new Map([[goal, true]])
  const reaches = file => {
    if (known.has(file)) return known.get(file)
    known.set(file, false)
    const imports = [...readFileSync(file, 'utf8').matchAll(/^import\s+(?:[^'"]*?\sfrom\s+)?['"](\.[^'"]+)['"]/gm)]
    known.set(file, imports.map(found => resolve(dirname(file), found[1])).filter(existsSync).some(reaches))
    return known.get(file)
  }
  const folder = join(root, 'tools/renderer-preview')
  const checks = readdirSync(folder).filter(name => name.endsWith('-check.mjs')).map(name => join(folder, name))
  assert.ok(checks.length > 30, `找到 ${checks.length} 项检查`)
  assert.deepEqual(checks.filter(file => !reaches(file)).map(file => relative(root, file)), [])
})
