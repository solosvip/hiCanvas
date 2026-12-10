import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { electronArgs, runElectron, spawnElectron } from './electron-launch.mjs'
import { checkElectronLaunch } from './check-electron-launch.mjs'

const check = (source, path = 'tools/renderer-preview/new-check.mjs') => checkElectronLaunch(path, source).length

test('系统不恢复上次的窗口：参数放在入口之后，清单仍是最后一个', () => {
  assert.deepEqual(electronArgs(['entry.mjs', '--flag', 'manifest.json']), ['entry.mjs', '-ApplePersistenceIgnoreState', 'YES', '--flag', 'manifest.json'])
  assert.deepEqual(electronArgs(['--inspect-brk=127.0.0.1:0']), ['--inspect-brk=127.0.0.1:0', '-ApplePersistenceIgnoreState', 'YES'])
})

test('启动的是应用而不是 Node：其余环境、选项和退出都照传', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'electron-launch-')), program = join(dir, 'app')
  t.after(() => rm(dir, { recursive: true }))
  await writeFile(program, '#!/bin/sh\nprintf "%s|" "$@" "${ELECTRON_RUN_AS_NODE-unset}" "$SEEN"\npwd -P\nexit 3\n', { mode: 0o755 })
  const run = async options => {
    const child = spawnElectron(program, ['entry.mjs', 'manifest.json'], { stdio: ['ignore', 'pipe', 'inherit'], ...options })
    let text = ''; child.stdout.on('data', data => { text += data })
    return [await new Promise((yes, no) => { child.once('error', no); child.once('close', yes) }), text.trim()]
  }
  const args = 'entry.mjs|-ApplePersistenceIgnoreState|YES|manifest.json|unset|', place = await realpath(dir)
  assert.deepEqual(await run({ cwd: dir, env: { PATH: process.env.PATH, ELECTRON_RUN_AS_NODE: '1', SEEN: 'yes' } }), [3, `${args}yes|${place}`])
  process.env.SEEN = 'inherited'; t.after(() => { delete process.env.SEEN })
  assert.deepEqual(await run({ cwd: dir }), [3, `${args}inherited|${place}`])
})

test('记录检查执行的代码时，入口照旧，记录器在入口之前加载，原有的 NODE_OPTIONS 保留', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'electron-launch-')), program = join(dir, 'app')
  t.after(() => rm(dir, { recursive: true }))
  await writeFile(program, '#!/bin/sh\nprintf "%s|%s" "$1" "$NODE_OPTIONS"\n', { mode: 0o755 })
  const run = async env => {
    const child = spawnElectron(program, ['entry.mjs', 'manifest.json'], { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'], env: { PATH: process.env.PATH, ...env } })
    let text = ''; child.stdout.on('data', data => { text += data })
    await new Promise((yes, no) => { child.once('error', no); child.once('close', yes) })
    return text.split('|')
  }
  assert.deepEqual(await run({}), ['entry.mjs', ''])
  const [entry, options] = await run({ HICANVAS_NATIVE_COVERAGE: join(dir, 'page'), NODE_OPTIONS: '--max-old-space-size=4096' })
  assert.equal(entry, 'entry.mjs')
  assert.match(options, /^--max-old-space-size=4096 --import=file:\/\/\S+\/tools\/renderer-preview\/coverage-main\.mjs$/)
})

test('入口脚本一载入就出错时马上结束，报出它的错误，不等到超时（#610）', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'electron-launch-')), program = join(dir, 'app')
  t.after(() => rm(dir, { recursive: true }))
  // As Electron does: the error on stderr, then it stays up with no window.
  await writeFile(program, '#!/bin/sh\nprintf "noise\\nApp threw an error during load\\nSyntaxError: Unexpected token\\n" >&2\nsleep 30\n', { mode: 0o755 })
  const started = Date.now()
  await assert.rejects(runElectron(program, ['entry.mjs'], { timeout: 20000, late: '超时', stdio: ['ignore', 'ignore', 'pipe'] }),
    error => /载入入口脚本出错/.test(error.message) && /SyntaxError: Unexpected token/.test(error.message) && !/noise/.test(error.message))
  assert.ok(Date.now() - started < 5000, `${Date.now() - started} ms`)
  // An app that loads and ends gives its exit code as before.
  await writeFile(program, '#!/bin/sh\nprintf "warning\\n" >&2\nexit 4\n', { mode: 0o755 })
  assert.equal(await runElectron(program, ['entry.mjs'], { timeout: 20000, late: '超时', stdio: ['ignore', 'ignore', 'pipe'] }), 4)
})

test('绕过它启动 Electron 的脚本报红', () => {
  for (const source of [
    "import { spawn } from 'node:child_process'\nspawn(executable, [entry, manifest])",
    "import { spawn as start } from 'node:child_process'\nstart(process.env.HICANVAS_TEST_ELECTRON, [entry])",
    "import { spawnSync } from 'child_process'\nspawnSync(electron, [])",
    "import { execFile } from 'node:child_process'\nexecFile(require('electron'), [entry])",
    "import { execFileSync } from 'node:child_process'\nif (x) { const y = () => execFileSync(executable) }",
    "import { fork } from 'node:child_process'\nfork(entry)",
    "import * as child_process from 'node:child_process'\nchild_process.spawn(executable, [])",
    "import { launchDesktopProcess } from '../content-host/desktop-process.mjs'\nlaunchDesktopProcess(executable, [entry], { env })",
    "import { runStrokeProcess as run } from '../perf/strokes-process.mjs'\nrun({ command: electron, args: [entry] })",
  ]) assert.equal(check(source), 1, source)
})

test('系统程序、本 Node、服务进程和经过它的启动可用', () => {
  for (const source of [
    "import { spawn } from 'node:child_process'\nspawn(process.execPath, ['--test'])",
    "import { execFileSync } from 'node:child_process'\nexecFileSync('git', [])\nconst command = (program, args) => execFileSync(program, args)",
    "import { spawnElectron } from '../electron-launch.mjs'\nspawnElectron(executable, [entry, manifest])",
    "import { launchDesktopProcess } from '../content-host/desktop-process.mjs'\nlaunchDesktopProcess(executable, [entry], { env: { ...env, ELECTRON_RUN_AS_NODE: '1' } })\nlaunchDesktopProcess(executable, electronArgs([entry]), { env })",
    'spawn(executable)\nconst text = /a/.exec(name)',
  ]) assert.equal(check(source), 0, source)
  for (const path of ['tools/electron-launch.mjs', 'tools/new.test.mjs', 'mcp/startup.mjs']) assert.equal(check("import { spawn } from 'node:child_process'\nspawn(executable)", path), 0, path)
})
