import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { sep } from 'node:path'
import { slidesBoard } from '../ui-preview/slides-toolbar-scenario.mjs'
import { pressable } from './shell-rest.mjs'

// #907: an export goes on once its button is gone and is told by a short notice; while one is under way ⌘W, ⌘Q,
// 重新加载 and another board all ask first. 取消 keeps the window, the page and the export, and nothing else is said;
// 离开 closes the window and the export goes no further. A part of ./shell-check.mjs, with what `heldExports` returns
// asked first by the board's server.
const MESSAGE = '正在导出，现在离开会中断。仍要离开？'

// Holds every file the service is asked to save until the check lets it go, so an export is under way exactly as long
// as the check says, and counts what it is asked. `first`: what the board's server asks first (../page-server.mjs).
export function heldExports() {
  const held = { waiting: [], holding: false, asked: 0 }
  held.first = (request, response, next) => {
    if (request.method !== 'POST' || !request.url.startsWith('/api/exports/file')) return next()
    held.asked += 1
    if (!held.holding) return next()
    let gone = false
    response.once('close', () => { gone = true })
    held.waiting.push(() => gone ? request.socket.destroy() : next())
  }
  held.release = () => { held.holding = false; for (const go of held.waiting.splice(0)) go() }
  held.again = () => { held.holding = true }
  return held
}

// A slide set is put on the board that is open. The app is opened again on the way, on a new board, as it was found.
export const exportSteps = held => async it => {
  const report = {}
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
  const exported = () => readdirSync(process.env.HICANVAS_CANVAS_DIR, { recursive: true })
    .filter(path => path.includes(`${sep}exports${sep}`) && path.endsWith('.png')).sort()
  const before = exported(), saved = () => exported().filter(path => !before.includes(path))
  // What the shell would have shown the person (ControlPort.reported) since this part began.
  const mark = it.shell.events.length
  const errors = () => it.shell.events.slice(mark).filter(event => event.event === 'error').map(event => event.text)
  const command = (key, code) => it.shell.press(key, code, ['command'])
  const windowOpen = async () => Boolean(await it.canvasWindow())

  // The middle of the element `selector` finds, or null.
  const middle = selector => it.shell.evaluate(`const found = document.querySelector(selector)
    if (!found) return null
    const r = found.getBoundingClientRect()
    return [r.left + r.width / 2, r.top + r.height / 2]`, { selector })
  // Pressed once it stands still: a toolbar just come up is still being put in its place, and the press would miss it.
  const still = selector => {
    let last = null
    return async () => {
      const now = await middle(selector), same = now && last && now.every((value, i) => value === last[i])
      last = now
      return same ? now : null
    }
  }
  const click = async (selector, what, options) => it.shell.click(...await it.until(still(selector), Boolean, what), options)
  // Time for what is not to happen: a second box, a window that did not wait to be gone, another board. Once it may,
  // each is there within 0.1 s on a Mac of GitHub's (./shell-unsaved.mjs).
  const meanwhile = () => pause(500)
  // Where the menu item that says `text` is.
  const choice = text => pressable(it.shell, '[role="menuitem"]', text, { whole: true })

  const button = '[data-testid^="tool.cowart-export-slides"]'
  const state = () => it.shell.evaluate(`return document.querySelector(selector)?.dataset.status ?? null`, { selector: button })
  const notices = () => it.shell.evaluate(`return [...document.querySelectorAll('.hicanvas-toast-title')].map(title => title.textContent)`)
  const startExport = async () => {
    held.again()
    const [left, top] = await it.shell.evaluate(`const r = document.querySelector('[data-shape-id="shape:probe-slides"]').getBoundingClientRect()
      return [r.left, r.top]`)
    await it.shell.click(left + 20, top - 14)
    await click(button, '选中幻灯片后出现导出按钮')
    await it.shell.click(...await it.until(() => choice('导出为图片'), Boolean, '菜单里的「导出为图片」'))
    await it.until(async () => held.waiting.length, count => count === 1, '第一张图交到本机服务')
    assert.equal(await state(), 'sending', '按钮上说正在导出')
  }
  // The shell asks on the window: its words, its two buttons, 取消 the one Escape presses.
  const asked = async what => {
    const alert = await it.until(() => it.shell.alert(), Boolean, `${what}：问要不要离开`)
    assert.deepEqual([alert.texts.filter(Boolean), alert.buttons.toSorted(), alert.cancel], [[MESSAGE], ['取消', '离开'], '取消'], what)
  }
  const stayed = async what => {
    await asked(what)
    await it.shell.pressAlert('取消')
    await it.until(() => it.shell.alert(), value => value === null, `${what}：取消后框收起`)
    await meanwhile()
    assert.equal(await it.shell.alert(), null, `${what}：取消以后又弹了别的框`)
    assert.equal(await windowOpen(), true, `${what}：取消了，窗口却不在了`)
    assert.deepEqual(errors(), [], `${what}：取消不是出错`)
    assert.equal(held.waiting.length, 1, `${what}：导出被打断了`)
  }

  const id = new URLSearchParams(it.board).get('conversation')
  const { revision } = await it.api(`/api/canvas${it.board}`)
  await slidesBoard(it.api, id, revision)
  await it.until(() => middle('[data-shape-id="shape:probe-slides"]'), Boolean, '页面画出幻灯片')
  await it.api('/api/conversations/open', 'POST', { createNew: true, title: '另一块画板' })

  // ⌘W, then ⌘Q and 重新加载: 取消 each time, the same export still waiting.
  await startExport()
  await command('w', 13)
  await stayed('⌘W')
  await command('q', 12)
  await stayed('⌘Q')
  await it.shell.evaluate(`window.hiCanvasNotReloaded = true`)
  await command('r', 15)
  await stayed('重新加载')
  assert.equal(await it.shell.evaluate(`return window.hiCanvasNotReloaded === true`), true, '取消了，页面却重新加载了')
  assert.equal(await state(), 'sending', '留下后按钮还说正在导出')

  // Another board from the board menu: the page asks, in the shell's confirm box.
  await click('.hc-conversation-trigger', '画板菜单按钮')
  await click('.hc-board-open:not([aria-current])', '菜单里的另一块画板', { asks: true })
  const confirm = await it.until(() => it.shell.alert(), Boolean, '换画板：问要不要离开')
  assert.deepEqual(confirm.texts.filter(Boolean), [MESSAGE])
  report.confirm = confirm.buttons
  await it.shell.pressAlert('取消')
  await meanwhile()
  assert.equal(await it.shell.evaluate(`return document.querySelector('.hc-board-popover .hc-model-error') !== null`), false, '取消了却显示出错')
  assert.equal(await it.shell.evaluate(`return location.search.includes(id)`, { id }), true, '取消了却换了画板')
  await it.shell.press('\u{1b}', 53)
  await it.until(() => middle('.hc-board-popover'), value => value === null, '画板菜单收起')

  // Its button gone (the set let go of), the export still finishes, and a short notice says so.
  // A point with nothing on it, as the slide set's own walk-through uses (slides-toolbar-scenario.mjs).
  await it.shell.click(700, 120)
  await it.until(state, status => status === null, '点别处后按钮收起')
  assert.equal(held.waiting.length, 1, '按钮收起，导出被打断了')
  held.release()
  await it.until(notices, titles => titles.includes('幻灯片导出完成'), '提示条说导出完成')
  report.saved = saved()
  assert.equal(report.saved.length, 2, `两页应各有一张图：${report.saved}`)

  // 离开: the window closes and the export goes no further: what was already handed over may still be saved.
  await startExport()
  await command('w', 13)
  await asked('⌘W 离开')
  await it.noteScripts()
  await it.shell.pressAlert('离开')
  await it.until(windowOpen, open => !open, '选「离开」后窗口关掉')
  const handed = held.asked
  held.release()
  await pause(2000)
  assert.equal(held.asked, handed, '离开以后页面还在导出')
  assert.deepEqual(errors(), [], '离开不是出错')

  // The part after this one finds an app with a window, on a board of two squares.
  assert.equal(await it.shell.quit(), 0, '外壳没有好好退出')
  await it.newBoard()
  await it.open()
  return report
}
