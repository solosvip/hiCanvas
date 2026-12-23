import assert from 'node:assert/strict'
import { realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assertLines } from './shell-lines.mjs'
import { assertRing } from './shell-ring.mjs'
import { assertArrowHint, assertGridRing } from './shell-arrows.mjs'
import { assertPanelTab } from './shell-panel-tab.mjs'
import { checkFirstSelection, noteBeats } from './shell-first-selection.mjs'
import { desktopWords } from '../../desktop/words.mjs'

// The window of the Swift shell as it opens (./shell-check.mjs): what the WebKit pages of #618 cannot show. Where it
// is, the page's bridge to the shell, the first thing selected, and where the keys go in the toolbar and its panels.
// What the shell does for the page after that is in ./shell-panel-steps.mjs.

// Opened by a hicanvas: link, as the system hands one to the app: the link's board, in a window where
// Electron's opened (the middle of the main screen, #628), titled as the page is, drawn and running.
async function assertOpened(it) {
  const { shell, until, canvasWindow } = it, report = {}, opened = await canvasWindow(), [main] = await shell.screens()
  // Behind other windows WebKit would hold the page hidden and draw nothing (#630). A slow machine draws
  // little while the board is still opening (#733): half a second with ten frames has to come, not at once.
  const seen = await until(() => shell.evaluate(`let frames = 0, on = true
    const tick = () => { frames++; if (on) requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
    await new Promise(resolve => setTimeout(resolve, 500))
    on = false
    return { title: document.title, visible: document.visibilityState, frames }`), now => now.frames >= 10, '页面半秒里画够 10 帧')
  report.opened = { url: opened.url, frame: opened.frame, title: opened.title, ...seen }
  // The page takes the board's own address once it has read the language asked of it (src/new-editor/opening.js).
  assert.equal(opened.url, `${it.url}/${it.board}`, '打开的不是链接里的画板')
  const [left, top, width, height] = main.frame
  assert.deepEqual(opened.frame, [left + Math.round((width - 1440) / 2), top + Math.round((height - 940) / 2), 1440, 940], '窗口没开在主屏幕正中')
  assert.equal(opened.title, seen.title, '窗口标题不是页面的标题')
  assert.match(seen.title, /^合成外壳检查/)
  assert.equal(seen.visible, 'visible')
  writeFileSync(join(it.output, 'opened.png'), (await shell.snapshot()).png)
  return report.opened
}

// What the window has as it opens, none of it drawn on: the lines of its words and the page's bridge to the shell.
async function assertAsOpened(it) {
  const { shell, until } = it, report = { opened: await assertOpened(it) }
  report.text = await assertLines(shell)

  // The page's bridge to the shell, `window.hiCanvasDesktop`: the names, the
  // Skill as the shell set it up, and a frame inside the page refused. Two more, the shell's own, which
  // Electron needed not: the system's paste for the page's own 粘贴 (#635, ./shell-paste-steps.mjs), and
  // the page's print (#644, ./shell-panel-steps.mjs).
  // The shell sees to the Skill once the board has opened.
  const bridge = await until(() => shell.evaluate(`const desktop = window.hiCanvasDesktop
    return { names: Object.keys(desktop), languages: desktop.systemLanguages, status: await desktop.skillStatus() }`),
  seen => seen.status.status === 'installed', '页面从外壳问到装好的 Skill')
  report.bridge = { names: bridge.names, status: bridge.status.status }
  assert.deepEqual(bridge.names, ['systemLanguages', 'skillStatus', 'chooseSkillDirectory', 'copySkillPrompt', 'setLanguage', 'paste', 'asPressed', 'print'])
  assert.ok(bridge.languages.length && bridge.languages.every(tag => typeof tag === 'string'), '没给页面电脑的语言')
  assert.equal(bridge.status.directory, realpathSync(it.skills))
  const refused = await shell.evaluate(`const frame = document.createElement('iframe')
    frame.srcdoc = '<p>frame</p>'
    const loaded = new Promise(resolve => { frame.onload = resolve })
    document.body.append(frame)
    await loaded
    try { await frame.contentWindow.webkit.messageHandlers.hiCanvasDesktop.postMessage({ method: 'skillStatus' }); return 'answered' }
    catch (error) { return String(error?.message ?? error) } finally { frame.remove() }`)
  assert.equal(refused, desktopWords('zh-cn').notAllowed, '页面里的框也拿到了外壳的回答')

  return report
}

export async function windowSteps(it) {
  await noteBeats(it)
  const report = await assertAsOpened(it)
  // The first thing selected after the app opens does not hold the page (#845): before anything else is. It may open
  // the app again.
  report.firstSelection = await checkFirstSelection(it)
  report.ring = await assertRing(it.shell)
  report.arrows = await assertArrowHint(it)
  report.grid = await assertGridRing(it)
  report.tab = await assertPanelTab(it)
  return report
}
