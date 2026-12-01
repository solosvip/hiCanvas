import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { electronArgs, spawnElectron } from './electron-launch.mjs'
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
