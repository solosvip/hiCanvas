import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { nativeChecks, readArguments, usage } from './run-native-checks.mjs'

const runner = fileURLToPath(new URL('./run-native-checks.mjs', import.meta.url))

test('真机检查入口：云端、合并命令和 README 里的各种写法都认', () => {
  for (const args of [
    [], ['--all'], ['--where', 'local', '--list'], ['--where', 'linux', '--shard', '18/24', '--select', '.scratch/cloud-records', '--list'],
    ['--only', 'eraser,snapping', '--shard', '18/24', '--record', '.scratch/cloud-records'], ['--only', 'host', '--list'],
    ['--where', 'local', '--lanes', '4', '--port', '43500'], ['--only', ''],
  ]) assert.equal(readArguments(args), null, args.join(' '))
  assert.equal(readArguments(['--help']), 'help')
  assert.equal(readArguments(['--where', 'local', '--help']), 'help')
})

test('真机检查入口：不认识的参数、该带值却没带的，开跑之前就报错（#622：--help 曾经开跑了整套本机检查）', () => {
  assert.throws(() => readArguments(['-h']), /不认识的参数：-h/)
  assert.throws(() => readArguments(['--where', 'local', '--dry-run']), /不认识的参数：--dry-run/)
  assert.throws(() => readArguments(['host']), /不认识的参数：host/)
  assert.throws(() => readArguments(['--only']), /--only 后面要写名字,名字/)
  assert.throws(() => readArguments(['--shard', '--list']), /--shard 后面要写第几份\/共几份/)
  for (const name of ['--where', '--only', '--shard', '--lanes', '--port', '--select', '--record', '--all', '--list', '--help']) {
    assert.ok(usage.includes(name), name)
  }
})

// The runner itself, started as a person would. --list rides along, so that if the check above ever
// let a wrong argument through, this lists the checks instead of running them.
test('真机检查入口：照人那样启动，--help 只打印用法；不认识的参数打印用法、退出码 2，一项都不跑', () => {
  const run = (...args) => spawnSync(process.execPath, [runner, ...args, '--list'], { encoding: 'utf8', timeout: 60000 })
  const help = run('--help')
  assert.equal(help.status, 0, help.stderr)
  assert.equal(help.stdout.trim(), usage)
  const wrong = run('--bogus')
  assert.equal(wrong.status, 2)
  assert.match(wrong.stderr, /^不认识的参数：--bogus\n\n用法：/)
  assert.equal(wrong.stdout, '')
})

test('真机检查入口：在云端的步骤里 --list 把名字和要开的浏览器记成那一步的输出，机器照着装；外壳的检查不用浏览器（#618、#918）', () => {
  const folder = mkdtempSync(join(tmpdir(), 'hicanvas-told-')), told = join(folder, 'output')
  const list = only => {
    writeFileSync(told, '')
    const env = { ...process.env, GITHUB_OUTPUT: told }
    const { stdout } = spawnSync(process.execPath, [runner, '--only', only, '--list'], { encoding: 'utf8', timeout: 60000, env })
    return [stdout.trimEnd(), readFileSync(told, 'utf8')]
  }
  const shell = nativeChecks.find(check => check.where === 'shell').id
  try {
    assert.deepEqual(list('host,eraser'), ['eraser host', 'ids=eraser,host\nbrowsers=webkit\n'])
    assert.deepEqual(list(shell), [shell, `ids=${shell}\nbrowsers=\n`])
  } finally { rmSync(folder, { recursive: true, force: true }) }
})
