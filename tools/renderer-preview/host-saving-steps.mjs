import assert from 'node:assert/strict'
import { hasChinese } from '../check-language.mjs'
import { switchLanguage } from './host-language-steps.mjs'
import { old } from './host-old-looks.mjs'
import { selected, until, wait } from './host-window.mjs'

// A part of the window check (./host-check.mjs) on a board of its own (./host-window.mjs): edits the local service does
// not take, first while it answers nothing (#397), the 界面语言 changed meanwhile (#548), then in a conflict (#398).
const gaps = times => times.slice(1).map((time, i) => time - times[i])
const unanswered = ['POST /api/canvas/operations', 'GET /api/canvas']

export async function saving(it, report) {
  const { run, press, saved, beside, writes } = it
  await it.open()
  // The first rectangle selected, as whoever pulls at its edge has it.
  press([101, 140])
  await until(() => beside('selection'), value => selected(value) === 'shape:a', '选中第一个矩形')
  await until(() => writes.includes('PUT /api/selection'), Boolean, '选中写过')
  // #397: while the service answers neither saves nor reads, an edit (the selected first
  // rectangle's left edge pulled 50 to the right) stays on screen under the old app's notice,
  // is tried again by itself, waiting longer each time, and leaving is held back; once the
  // service answers, the edit is saved by itself and the notice goes.
  const notices = () => run(`[...document.querySelectorAll('.hicanvas-save-feedback')].map(notice => notice.textContent)`)
  const stacked = () => run(`(([a, b]) => b.top >= a.bottom)(
    [...document.querySelectorAll('.hicanvas-save-feedback')].map(notice => notice.getBoundingClientRect()))`)
  const leave = () => run(`window.hiCanvasPrepareNavigation().then(() => '放行', error => error.message)`)
  it.block(unanswered)
  press([101, 140], [[121, 140], [151, 140]])
  await until(notices, list => list.length > 0, '出现尚未保存的提示')
  report.retries = gaps(await until(() => it.refused('POST /api/canvas/operations'), times => times.length >= 3, '自动再存两次'))
  // One notice, after two retries: the editor's own error line leaves the held work to it.
  const unsaved = report.unsaved = { notices: await notices(), slower: report.retries.map((gap, i) => gap >= [450, 950][i]) }
  // Undo has to save the held edit first, so it fails too: its error gets its own line, under
  // the notice, and stays until the next action.
  it.undo()
  unsaved.withError = (await until(notices, list => list.length === 2, '撤销失败的提示')).map(text => text.startsWith('操作失败：'))
  unsaved.stacked = await stacked()
  await it.picture('unsaved')
  // #548: the 界面语言 changed twice while the edit is held, which it leaves be.
  report.language = await switchLanguage(it, { writes, notices })
  unsaved.leave = await leave()
  unsaved.held = await saved('shape:a')
  it.block([])
  unsaved.saved = await until(() => saved('shape:a'), at => at[0] === 150, '服务答复后自动存上', 15000)
  unsaved.after = (await until(notices, list => list.length === 1, '尚未保存的提示消失')).map(text => text.startsWith('操作失败：'))
  unsaved.leaveAfter = await leave()
  // #397: while the service does not answer, the old app's notice (the same in both), tried again
  // by itself, waiting longer each time (the old one every 500 ms), a failed undo's error line
  // stacked under it; leaving held back, saying why (the old one passes on the save's own
  // error); then saved by itself.
  const notice = '画板修改尚未保存。请保持页面打开，检查本机服务后重试。重试保存'
  assert.deepEqual(unsaved, {
    notices: [notice], slower: [true, true], withError: [false, true], stacked: true,
    leave: '画板修改尚未保存：本机服务没有回应，改动先留在窗口里。', held: [100, 100], saved: [150, 100],
    after: [true], leaveAfter: '放行',
  })
  // #548: 语言 in the main menu, its two rows each in its own words, English and back while the edit
  // is held: the words change, the board, the view, the canvas and the held edit (saved above) stay.
  const { english: { notices: englishNotices, ...english }, ...language } = report.language
  assert.deepEqual({ ...language, english }, {
    labels: ['语言', 'Language'],
    rows: [[['简体中文', 'true', 'zh-CN'], ['English', 'false', 'en']], [['简体中文', 'false', 'zh-CN'], ['English', 'true', 'en']]],
    english: { lang: 'en', same: true }, back: { lang: 'zh-CN', notices: true, same: true }, canvas: true, written: [],
  })
  assert.equal(englishNotices[0], 'Not saved yet: board changes. Keep this page open, check the local service and try again.Retry Saving')
  assert.ok(englishNotices.length === 2 && !englishNotices.some(hasChinese), englishNotices.join(' / '))

  // #398: the same edge pulled back 30 while the service answers nothing, and someone else moves
  // that rectangle meanwhile: the edit no longer fits the board and is stuck. The notice asks
  // for a backup first; once it is saved, the latest board is loaded, and undo leaves it be.
  it.block(unanswered)
  press([151, 140], [[141, 140], [121, 140]])
  await until(notices, list => list.some(text => text.includes('尚未保存')), '又出现尚未保存的提示')
  await it.elsewhere([{ type: 'update', id: 'shape:a', changes: { y: 300 } }])
  it.block([])
  report.conflict = await resolveConflict(it, '.hicanvas-conflict-notice', 'shape:a')
  assertConflict(report.conflict)
  // The history went with the load: undo finds nothing (it would otherwise trip on the edit the
  // conflict touched), and, as in the old app, says nothing (#415).
  report.afterLoad = await notices()
  assert.deepEqual(report.afterLoad, [])
  // The service's answer to the edit stuck in a conflict.
  return { refusedWith: ['409'] }
}

// Backs up, loads the latest board, then undoes: what each step showed. `selector` finds the notice.
async function resolveConflict(it, selector, shape) {
  const { run, press, centre, saved, downloads } = it, step = {}
  // `focused`: the button the keyboard is on, if it is in the notice.
  const notice = () => run(`(notice => notice && {
    text: notice.firstChild.textContent, buttons: [...notice.querySelectorAll('button')].map(button => [button.textContent, button.disabled]),
    first: !notice.previousElementSibling, focused: notice.contains(document.activeElement) ? document.activeElement.textContent : null,
  })(document.querySelector(${JSON.stringify(selector)}))`)
  step.asked = await until(notice, Boolean, '出现冲突提示')
  await it.picture('conflict')
  // How the notice looks, as the page lays it out.
  step.looks = await run(`(notice => {
    const box = element => (r => [Math.round(r.width), Math.round(r.height)])(element.getBoundingClientRect())
    const style = element => (s => [s.fontFamily, s.fontSize, s.lineHeight, s.padding, s.borderWidth, s.borderRadius].join(' | '))(getComputedStyle(element))
    return {
      notice: [box(notice), style(notice), getComputedStyle(notice).boxShadow],
      buttons: [...notice.querySelectorAll('button')].map(button => [box(button), style(button)]),
    }
  })(document.querySelector(${JSON.stringify(selector)}))`)
  press(await centre(`${selector} button:nth-of-type(1)`))
  const [backup] = await until(() => downloads.splice(0), list => list.length === 1, '备份下载完')
  const kept = it.readDownload(backup).store[shape]
  step.backup = { name: /^hicanvas-unsaved-\d+\.json$/.test(backup.name), state: backup.state, at: [kept.x, kept.y].map(Math.round) }
  step.backedUp = await until(notice, value => value?.buttons[1][1] === false, '备份后能加载')
  press(await centre(`${selector} button:nth-of-type(2)`))
  step.gone = await until(notice, value => value === null, '加载后提示消失')
  step.loaded = await saved(shape)
  it.undo()
  // An undo that did something would be saved within one request; nothing says that it did nothing.
  await wait(800)
  step.afterUndo = await saved(shape)
  return step
}

// #398: the edit stuck in a conflict: the old app's words and buttons, 「加载最新画布」 only once
// the backup holds what the window showed, then the latest board, which undo leaves be. Unlike
// the old app, the 「尚未保存」 notice goes and the view stays; the notice comes first in its
// column (the old one floated over), and after the backup the keyboard stays on its button if
// the press gave it the keyboard.
function assertConflict({ looks, ...conflict }) {
  const ask = '画布已被其他操作更新，当前修改尚未保存。请先备份，再加载最新画布。'
  const saved = '备份已保存到下载目录。现在可以加载最新画布。'
  // A press on a button gives it the keyboard in WebKit on Linux (and in Chromium), not on a Mac, as
  // in Safari: there the keyboard stays where it was, and the notice has nothing to hand back.
  const focused = process.platform === 'darwin' ? null : '备份当前修改'
  assert.deepEqual(conflict, {
    asked: { text: ask, buttons: [['备份当前修改', false], ['加载最新画布', true]], first: true, focused: null },
    backup: { name: true, state: 'completed', at: [120, 100] },
    backedUp: { text: saved, buttons: [['备份当前修改', false], ['加载最新画布', false]], first: true, focused },
    gone: null, loaded: [150, 300], afterUndo: [150, 300],
  })
  // The old notice's padding, border, corners and shadow; its words at the column's size, its
  // buttons as 「重试保存」 (the old ones are the system's own).
  const frame = style => style.split(' | ').slice(3).join(' | '), [oldNotice, oldShadow] = old.conflictNotice
  assert.deepEqual([frame(looks.notice[1]), looks.notice[2]], [frame(oldNotice), oldShadow])
  assert.deepEqual([looks.notice[1].split(' | ')[1], oldNotice.split(' | ')[1]], ['14px', '16px'])
  assert.deepEqual(looks.buttons.map(([, style]) => frame(style)), ['8px 12px | 2px | 6px', '8px 12px | 2px | 6px'])
}
