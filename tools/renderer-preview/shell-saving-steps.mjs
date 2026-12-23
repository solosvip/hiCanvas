import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { userInfo } from 'node:os'
import { join } from 'node:path'

// The board saved before the window closes or the app quits (./shell-check.mjs), on a slow local service (`saves.slow`,
// ./shell-saves.mjs; on one that cannot save at all: ./shell-unsaved.mjs); and the app ending quietly when it crashes.
// The app is opened again on the way, and has ended when this is done.

// Where a shape's top left is drawn in the page, as the view opened (the board at 100%, its origin at the page's).
const cornerOf = it => async id => (await it.drawn(id)).slice(0, 2).map(Math.round)
// The crash reports the system keeps for the person, the shell's among them were it to crash for the system.
const reports = join(userInfo().homedir, 'Library', 'Logs', 'DiagnosticReports')
const crashReports = () => { try { return readdirSync(reports).filter(name => /^hiCanvas/i.test(name)) } catch { return [] } }

export async function savingSteps(it, saves) {
  const { until } = it, corner = cornerOf(it), report = {}
  let { shell } = it
  // A drag with the mouse on a slow service, and at once ⌘W: the page has its go at the key and leaves it to the
  // menu, and the window closes only once the board is saved; the app stays, with no window.
  assert.deepEqual(await corner('shape:a'), [100, 100], '第一个方块不在打开时的位置')
  saves.slow = true
  await shell.mouse('move', 101, 140)
  await shell.drag([[101, 140], [131, 160], [191, 200], [251, 240]])
  await it.noteScripts()
  await shell.press('w', 13, ['command'])
  await until(async () => (await shell.windows()).some(window => window.kind === 'canvas'), open => !open, '⌘W 关掉画板窗口')
  saves.slow = false
  report.savedOnClose = await it.saved('shape:a')
  assert.deepEqual(report.savedOnClose, [250, 200], '关窗前那一下拖动没存上')
  // Anything the shell told is an error it would have shown.
  report.closeEvents = it.told()
  assert.deepEqual(report.closeEvents, [], '关窗时外壳报了错')

  // A crash of the development shell in a check ends it quietly (ControlSystem.swift): 128 and the signal,
  // its line said, and no report kept or reopening asked on the person's screen (looked at below).
  const before = crashReports(), crashed = performance.now()
  report.crashed = await shell.crash()
  assert.ok(Number.isInteger(report.crashed) && report.crashed > 128, `外壳崩掉时不是安静地结束：${report.crashed}\n${shell.said()}`)
  assert.match(shell.said(), /crashed under the control port/)

  // Opened again on the same link, the board is as it was saved. A drag of the other, slow again, and at
  // once ⌘Q: the app ends only once that is saved too (applicationShouldTerminate).
  shell = await it.open()
  assert.deepEqual(await corner('shape:a'), [250, 200], '再次打开时第一个方块不在存下的位置')
  saves.slow = true
  await shell.mouse('move', 401, 160)
  await shell.drag([[401, 160], [421, 200], [441, 240]])
  await it.noteScripts()
  await shell.press('q', 12, ['command'])
  report.quit = await shell.ended()
  assert.equal(report.quit, 0, `⌘Q 之后外壳没有好好退出：${report.quit}\n${shell.said()}`)
  report.quitEvents = it.told()
  assert.deepEqual(report.quitEvents, [], '退出时外壳报了错')
  saves.slow = false
  report.savedOnQuit = await it.saved('shape:b')
  assert.deepEqual(report.savedOnQuit, [440, 200], '退出前那一下拖动没存上')

  // The system writes a report within two seconds of a crash; opening the app again took longer than that.
  await new Promise(resolve => setTimeout(resolve, Math.max(0, 2000 - (performance.now() - crashed))))
  const kept = crashReports().filter(name => !before.includes(name))
  assert.deepEqual(kept, [], '外壳崩掉时系统留了崩溃报告，会在用户屏幕上问要不要重开')
  return report
}
