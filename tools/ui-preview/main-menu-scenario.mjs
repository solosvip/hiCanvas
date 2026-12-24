import { measure } from './scenario.mjs'
import { appeared, centre, pointerSteps, reloaded, still } from './steps.mjs'

// The main menu (#457), met the way a person meets it: its button at rest, under the pointer and
// with its hint; the menu and each of its submenus opened by the pointer with nothing chosen, and
// 编辑 again with one, two and a group chosen and after locking one; each menu where it is painted,
// how wide and placed from what opened it, its separators, and each row by its test id: greyed or
// not, a menu of its own or not, on or not, its keys, where it lies and how high, and what is in it.
// Its rows pressed: 复制副本 and 删除 (one shape more, then one fewer), 组合 and 解组, 锁定 and 全部
// 解锁, a text of fixed width's 自动大小 and a frame's 编辑 (#549), 视图's 放大 and 恢复 100%, 选中全部 and 删除 again,
// which empties the board, where the menus are read once more; each closes the menu and gives the
// keys back to its button. The keyboard:
// where the focus goes on opening, down a row, into a submenu and out, Esc. 透明: does the menu stay
// open, is it remembered. In both themes. The same steps run on the old interface, to take the
// readings kept in main-menu-readings.json, and on the new editor, to check it against them; parts
// are found by the old app's test ids, which the new one keeps. Rows whose words are each
// interface's own (#434) make their menus' widths their own (readings-parts.mjs). In stages (stages.mjs).

// Runs in the page, given the parts' helpers (scenario.mjs): what the steps read.
const mainMenu = parts => {
  const { box, style, find, look, tooltip, shape } = parts
  const round = v => Math.round(v * 10000) / 10000
  const menus = () => [...document.querySelectorAll('[role="menu"]')].filter(m => m.getBoundingClientRect().width)
  const keysOf = e => e.querySelector('kbd')?.textContent.replace(/\s/g, '') ?? ''
  const short = e => (e.dataset.testid ?? '').replace(/^(main|context)-menu(-sub)?\./, '') || e.getAttribute('role')
  // What is in a row, from its edges (its width is the words'): where the words start, the icon
  // before them from the left or after them from the right, with its drawing, and where the keys end.
  const inside = e => {
    const r = box(e), right = r[0] + r[2]
    const words = [...e.querySelectorAll('span')].find(s => !s.children.length && s.textContent.trim() && !s.closest('kbd'))
    const start = words && box(words)[0], i = e.querySelector('svg, .ui-icon'), keys = e.querySelector('kbd')
    const b = i && box(i), before = b && start != null && b[0] < start
    const place = b && [before ? 'left' : 'right', round(before ? b[0] - r[0] : right - b[0] - b[2]), round(b[1] - r[1]), b[2], b[3]]
    return [start == null ? null : round(start - r[0]), place, shape(e), keys && round(right - box(keys)[0] - box(keys)[2])]
  }
  // A menu's rows, by name, and how each shows: greyed however it is marked (the old one's rows are
  // buttons, disabled), opening a menu, on or off, its keys, its top from the menu's and its
  // height (adjusted by these places in readings-parts.mjs), its colour, and what is in it.
  const rows = m => {
    const top = box(m)[1]
    return [...m.querySelectorAll('[role^="menuitem"]')].filter(e => e.closest('[role="menu"]') === m).map(e => {
      const r = box(e)
      return [short(e), e.matches('[data-disabled], :disabled') ? 0 : 1, e.getAttribute('aria-haspopup') ?? '', e.getAttribute('aria-checked') ?? '', keysOf(e),
        round(r[1] - top), r[3], getComputedStyle(e).color, ...inside(e)]
    })
  }
  // The separators across a menu that show: from its top, how thick, in what colour (their length
  // is the width's). The old one keeps an empty group hidden, its line with it.
  const lines = m => {
    const top = box(m)[1], found = []
    for (const e of m.querySelectorAll('*')) {
      const s = getComputedStyle(e), r = box(e)
      if (!r[2] || !r[3]) continue
      for (const [side, y] of [['top', r[1]], ['bottom', r[1] + r[3]]]) {
        const width = parseFloat(s.getPropertyValue(`border-${side}-width`))
        if (width && s.getPropertyValue(`border-${side}-style`) !== 'none') {
          found.push([round((side === 'top' ? y : y - width) - top), width, s.getPropertyValue(`border-${side}-color`)])
        }
      }
    }
    return found.sort((a, b) => a[0] - b[0])
  }
  // The menu opened last, placed from what opened it: the button's bottom left corner for the
  // menu (or `point`, where the right-click menu was asked for), the right edge of the menu it
  // opened from and the top of its row for a submenu. A menu lands on a whole pixel, and the edge
  // it opens from is where the words put it, so its place is read in whole pixels.
  const menu = (trigger, point) => {
    const all = menus(), m = all.at(-1)
    if (!m) return null
    const b = box(m), t = trigger && box(find(trigger))
    const from = all.length > 1 ? [box(all.at(-2))[0] + box(all.at(-2))[2], t[1]] : point ?? [t[0], t[1] + t[3]]
    return {
      at: [Math.round(b[0] - from[0]), Math.round(b[1] - from[1])], width: b[2], height: b[3],
      ...style(m, ['background-color', 'border-radius', 'box-shadow', 'padding']), lines: lines(m), rows: rows(m),
    }
  }
  const active = () => {
    const e = document.activeElement
    if (!e || e === document.body) return 'body'
    return e.dataset?.testid ? short(e) : e.getAttribute('role') ?? e.tagName.toLowerCase()
  }
  const open = () => menus().length
  const zoom = () => find('minimap.zoom-menu-button')?.textContent.trim()
  const lit = id => find(id) && !find(id).disabled
  const shapes = () => document.querySelectorAll('[data-shape-type]').length
  // 透明: whether it is on, and its icon's drawing, which shows which.
  const checked = () => {
    const e = menus().at(-1)?.querySelector('[role="menuitemcheckbox"]')
    return e ? [e.getAttribute('aria-checked'), shape(e)] : null
  }
  return { box, find, look, tooltip, menus, menu, active, open, zoom, lit, shapes, checked, drawnRing: parts.drawnRing }
}

async function readPage(driver, expression) {
  const answer = await driver.run(`(() => { try { const t = (${mainMenu})((${measure})()); return { value: (${expression})(t) } }
    catch (error) { return { error: String(error.stack) } } })()`)
  if (answer.error) throw new Error(`页面里读 ${expression} 出错：${answer.error}`)
  return answer.value
}
// Empty board, below the new style panel at its tallest for these shapes (#441): a press there
// chooses nothing in both, the old hiding its panel under the select tool.
const away = [1300, 650]
// On the synthetic board (readings-check.mjs gives the old app and the new editor the same one): a
// rectangle, a blue one and an ellipse.
const first = [300, 300], second = [600, 300]
// A text dragged out 700 across below them (#549), and a point in its first word; the right-click
// menu's steps use them too. A frame dragged out right of them.
export const textFrom = [150, 720], textTo = [850, 720], textIn = [158, 736]
const frameFrom = [950, 560], frameTo = [1150, 700]
const submenus = [['edit-button'], ['view-button'], ['export-all-as-button'], ['edit-button', 'copy-as-button'], ['edit-button', 'export-as-button']]

// The steps the main menu is met with, for its readings and for those of the menus in it (偏好,
// preferences-scenario.mjs): reading the page (an expression given the helpers above), the pointer
// and the keys, the menu opened and closed, its submenus opened by resting on their rows. Each
// waits until what it waits for has come and the page holds still, rather than a fixed time
// (#480); a rest given in ms is kept as it is (a hint shows after a timer, with nothing changing).
export function menuSteps(driver) {
  const read = expression => readPage(driver, expression)
  const steps = pointerSteps(driver, { key: 0, letter: 0, choose: 0 })
  const settled = step => async (...args) => { await step(...args); await still(driver) }
  const key = settled(steps.key), letter = settled(steps.letter), choose = settled(steps.choose)
  const drag = settled(steps.drag), fixedText = settled(steps.fixedText)
  const move = (point, ms) => ms ? steps.move(point, ms) : settled(driver.mouse)('mouseMoved', ...point)
  // Until `expression` holds (at most 3 s), then until the page holds still.
  const until = async expression => {
    for (const end = Date.now() + 3000; !(await read(expression)) && Date.now() < end;) await driver.wait(30)
    await still(driver)
  }
  const at = async id => centre(await appeared(driver, () => read(`t => t.box(t.find(${JSON.stringify(id)}))`), `找不到 ${id}`))
  // A part by its test id, or a point.
  const click = async target => {
    const point = Array.isArray(target) ? target : await at(target)
    await driver.mouse('mouseMoved', ...point)
    await driver.mouse('mousePressed', ...point)
    await settled(driver.mouse)('mouseReleased', ...point)
  }
  // Opened by its button and closed by it again (Esc on the old one lets go of what is chosen, #461);
  // one left open (the old one's stays open after 恢复 100%) is closed first.
  const closeMenu = async () => {
    if (!(await read('t => t.open()'))) return
    await click('main-menu.button')
    await until('t => !t.open()')
  }
  const openMenu = async () => {
    await closeMenu()
    await click('main-menu.button')
    await until('t => t.open()')
    await move(away)
  }
  // A submenu opened by resting the pointer on its row, `depth` menus open then.
  const rest = async (trigger, depth) => {
    await move(await at(trigger))
    await until(`t => t.menus().length >= ${depth}`)
  }
  // Each submenu on the way opened by resting the pointer on its row; the last menu read, and closed
  // unless `keepOpen`.
  const through = async (path, { keepOpen = false } = {}) => {
    await openMenu()
    let trigger = 'main-menu.button'
    for (const [i, id] of path.entries()) {
      trigger = `main-menu-sub.${id}`
      await rest(trigger, i + 2)
    }
    const value = await read(`t => t.menu(${JSON.stringify(trigger)})`)
    if (!keepOpen) await closeMenu()
    return value
  }
  // The board chosen away from the shapes, made dark by ⌘/ for the dark readings, the pointer away.
  const start = async theme => { await steps.start(theme, away); await still(driver) }
  // The page loaded again, until `ready` (an expression) holds.
  const reload = ready => reloaded(driver, ready)
  return { read, move, at, click, key, letter, choose, drag, fixedText, closeMenu, openMenu, rest, through, start, reload, centre, away }
}

export async function readMainMenu(driver, { theme = 'light', stage }) {
  const r = {}, s = menuSteps(driver)
  // A row of 编辑 or 视图 chosen: whether the menu is still open and where the focus is.
  const pick = async (sub, id) => {
    await s.openMenu()
    await s.rest(`main-menu-sub.${sub}`, 2)
    await s.move(await s.at(`main-menu.${id}`))
    await s.click(`main-menu.${id}`)
    return [await s.read('t => t.open()'), await s.read('t => t.active()')]
  }
  // Something changed (moved there and back), so that both have something to undo.
  const changed = async () => { await s.choose(first); await s.key('ArrowRight'); await s.key('ArrowLeft'); await s.choose(away) }
  await s.start(theme)
  await mainMenuStages[stage].walk(r, { ...s, pick, changed, shapes: () => s.read('t => t.shapes()') })
  return r
}

async function readRows(r, { read, move, at, choose, through, pick, changed, shapes }) {
  r.button = { ...await read("t => t.look('main-menu.button')"), title: await read("t => t.find('main-menu.button').title") }
  await move(await at('main-menu.button'), 900)
  r.hovered = { look: await read("t => t.look('main-menu.button')"), hint: await read("t => t.tooltip('main-menu.button')") }
  await move(away, 300)

  await changed()
  r.none = { top: await through([]) }
  for (const path of submenus) r.none[path.join(' > ')] = await through(path)
  await choose(first)
  r.one = await through(['edit-button'])
  // 复制副本 chooses the copy, which 删除 then takes away.
  r.duplicated = [...await pick('edit-button', 'duplicate'), await shapes()]
  r.deleted = [...await pick('edit-button', 'delete'), await shapes()]
}

async function readSeveral(r, { read, letter, choose, through, pick, changed }) {
  await changed(); await choose(first)
  await choose(second, 8)
  r.two = await through(['edit-button'])
  await letter('a', 4)
  r.grouped = await pick('edit-button', 'group')
  r.group = await through(['edit-button'])
  r.ungrouped = [...await pick('edit-button', 'ungroup'), (await through(['edit-button'])).rows.map(row => row[0])]
  await choose(away); await choose(first)
  r.lockedBy = await pick('edit-button', 'toggle-lock')
  r.locked = await through(['edit-button'])
  r.unlockedBy = await pick('edit-button', 'unlock-all')
  await choose(away); await choose(first)
  r.unlocked = await read("t => t.lit('quick-actions.delete')")
}

async function readTextAndFrame(r, { read, key, letter, choose, drag, fixedText, openMenu, through, pick, shapes }) {
  // A text of fixed width below the shapes (#549, E07): 编辑 has 自动大小 (the old one's 切换自动大小),
  // which makes it follow its words, the row gone after; then it is chosen again and taken away.
  // Then a frame, just drawn and so chosen: 编辑 has 移除画框 (⌘⇧F), and without anything in it no
  // 画框适配内容; it is taken away too.
  await fixedText(textFrom, textTo, 'Ab')
  r.fixedText = await through(['edit-button'])
  r.autoSized = [...await pick('edit-button', 'toggle-auto-size'), (await through(['edit-button'])).rows.map(row => row[0])]
  await choose(away); await choose(textIn)
  r.textRemoved = [...await pick('edit-button', 'delete'), await shapes()]
  await choose(away)
  await letter('f'); await drag(frameFrom, frameTo)
  r.frame = await through(['edit-button'])
  r.frameRemoved = [...await pick('edit-button', 'delete'), await shapes()]
  await choose(away)

  // The keyboard: where the focus is once it opens, a row down, into 编辑 and back out, then Esc.
  await openMenu()
  r.keys = [await read('t => t.active()')]
  for (const name of ['ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'Escape']) {
    await key(name); r.keys.push([name, await read('t => t.active()'), await read('t => t.open()')])
  }
}

async function readEmptied(r, { read, click, choose, closeMenu, openMenu, rest, through, pick, shapes }) {
  const zoom = () => read('t => t.zoom()')
  r.zoomIn = [...await pick('view-button', 'zoom-in'), await zoom()]
  r.zoomReset = [...await pick('view-button', 'zoom-to-100'), await zoom()]
  r.selectAll = [...await pick('edit-button', 'select-all'), await zoom(), await read("t => t.lit('quick-actions.delete')")]
  // Everything taken away: the menus of an empty board.
  r.cleared = [...await pick('edit-button', 'delete'), await shapes()]
  r.empty = {}
  for (const path of [[], ['edit-button'], ['view-button'], ['export-all-as-button']]) r.empty[path.join(' > ') || 'top'] = await through(path)

  // 透明 in 全部导出为: whether choosing it leaves the menu open, and whether it is remembered.
  await openMenu()
  await rest('main-menu-sub.export-all-as-button', 2)
  const box = await read(`t => t.box([...document.querySelectorAll('[role="menuitemcheckbox"]')].find(e => e.getBoundingClientRect().width))`)
  await click(centre(box))
  r.transparent = [await read('t => t.open()'), await read('t => t.checked()'), await read('t => t.active()')]
  await closeMenu()
  await openMenu()
  await rest('main-menu-sub.export-all-as-button', 2)
  r.transparent.push(await read('t => t.checked()'))
  const again = await read(`t => t.box([...document.querySelectorAll('[role="menuitemcheckbox"]')].find(e => e.getBoundingClientRect().width))`)
  await click(centre(again))
  await closeMenu()
  await choose(away)
}

export const mainMenuStages = {
  rows: { seconds: 8, walk: readRows, gives: ['button', 'hovered', 'none', 'one', 'duplicated', 'deleted'] },
  several: { seconds: 10, walk: readSeveral, gives: ['two', 'grouped', 'group', 'ungrouped', 'lockedBy', 'locked', 'unlockedBy', 'unlocked'] },
  texts: { seconds: 12, walk: readTextAndFrame, gives: ['fixedText', 'autoSized', 'textRemoved', 'frame', 'frameRemoved', 'keys'] },
  emptied: { seconds: 10, walk: readEmptied, gives: ['zoomIn', 'zoomReset', 'selectAll', 'cleared', 'empty', 'transparent'] },
}
