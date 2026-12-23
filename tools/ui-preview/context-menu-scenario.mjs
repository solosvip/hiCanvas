import { menuSteps, textFrom, textIn, textTo } from './main-menu-scenario.mjs'
import { pointerSteps } from './steps.mjs'

// The right-click menu (#440), met the way a person meets it, on the synthetic board's three
// shapes: opened beside them, on one, on two, on three, on a group and on a text of fixed width
// (#549), each menu where it is painted and how wide (placed from the point the right press was at,
// a submenu from its row),
// its separators and each row by its test id as the main menu's are read (main-menu-scenario.mjs);
// by the window's right edge and bottom; a row chosen (复制副本: one shape more, the menu shut, the
// focus back on the board); ⌘⇧Enter on one shape (the menu in the selection's middle, the focus on
// its first row) and with nothing chosen, the keys moving in it, Esc; a second right press while it
// is open; a locked shape's own menu and unlocking it there (#482); on the board once it is empty;
// a right press with the pen in hand; a left press while it is open. In both themes. The same steps run on the old interface, to take the readings kept in
// context-menu-readings.json, and on the new editor, to check it against them.

// On the synthetic board (readings-check.mjs): a rectangle, a blue one and an ellipse.
const first = [300, 260], second = [560, 280], third = [420, 480], beside = [1000, 600]
const right = [1430, 300], low = [1200, 800]

export async function readContextMenu(driver, { theme = 'light', stage }) {
  const r = {}, s = menuSteps(driver)
  const { read, move, at } = s
  const { key, letter, rightClick, fixedText } = pointerSteps(driver, { key: 300, letter: 400 })
  // Where the focus is, either board read as one (the old one's has the role application, the
  // new one's is the canvas element).
  const active = () => read(`t => document.activeElement?.matches('[role="application"], .hicanvas-new-editor-canvas') ? 'board' : t.active()`)
  const shapes = () => read('t => t.shapes()')
  // Whether anything is chosen, as the quick 删除 button says.
  const chosen = () => read("t => t.lit('quick-actions.delete')")
  const open = () => read('t => t.open()')
  const top = point => read(`t => t.menu(null, ${JSON.stringify(point)})`)
  // A submenu opened by resting on its row, entered from its left end, out of the way of the one open
  // before (the old menu keeps that one open while the pointer may be on its way to it).
  const sub = async id => {
    const [x, y] = await at(`context-menu-sub.${id}`)
    await move([x - 40, y], 450); await move([x - 30, y], 700)
    return read(`t => t.menu(${JSON.stringify(`context-menu-sub.${id}`)})`)
  }
  // Opened at `point`, the menu and the submenus `subs`, then shut by Esc.
  const survey = async (point, subs) => {
    await rightClick(point)
    const result = { top: await top(point) }
    for (const id of subs) result[id] = await sub(id)
    await key('Escape'); await move(s.away, 200)
    return result
  }
  await s.start(theme)
  await contextMenuStages[stage].walk(r, { ...s, driver, key, letter, rightClick, fixedText, active, shapes, chosen, open, top, sub, survey })
  return r
}

async function readMenus(r, { away, choose, letter, open, chosen, active, survey }) {
  r.beside = await survey(beside, ['copy-as-button', 'export-as-button'])
  r.one = await survey(first, ['edit-button', 'reorder-button'])
  // Shut by Esc: what is chosen stays chosen, the focus back on the board.
  r.escaped = [await open(), await chosen(), await active()]
  await choose(away); await choose(first); await choose(second, 8)
  r.two = await survey(first, ['edit-button', 'arrange-button'])
  await choose(third, 8)
  r.three = await survey(first, ['arrange-button'])
  await letter('g', 4)
  r.group = await survey(first, ['edit-button', 'arrange-button'])
}

async function readPlacesAndRows(r, s) {
  const { driver, read, move, at, click, choose, away, key, letter, rightClick, fixedText, active, shapes, chosen, open, survey } = s
  r.edge = (await survey(right, [])).top
  r.low = (await survey(low, [])).top
  // A text of fixed width below the shapes (#549, E07): its 编辑 has 自动大小; Esc leaves it chosen,
  // ⌫ takes it away again.
  await fixedText(textFrom, textTo, 'Ab')
  r.fixedText = await survey(textIn, ['edit-button'])
  await key('Backspace')
  r.textRemoved = await shapes()

  // A row chosen: 复制副本 on the first shape.
  await rightClick(first)
  await move(await at('context-menu.duplicate'), 300); await click('context-menu.duplicate'); await driver.wait(300)
  r.duplicated = [await open(), await active(), await shapes()]
  await letter('z', 4); await choose(away)

  // The keys: ⌘⇧Enter on the second shape, then down a row, into 编辑's menu and back, Esc.
  await choose(second)
  await key('Enter', 4 | 8)
  const box = await read(`t => t.box(t.menus().at(-1))`)
  r.keys = { at: box && [Math.round(box[0]), Math.round(box[1])], steps: [await active()] }
  for (const name of ['ArrowDown', 'ArrowRight', 'ArrowLeft', 'Escape']) {
    await key(name); r.keys.steps.push([name, await active(), await open()])
  }
  r.keys.chosen = await chosen()
  await choose(away)
  await key('Enter', 4 | 8)
  r.noneByKeys = [await open(), await active()]
}

async function readLockedAndEmpty(r, s) {
  const { driver, move, at, click, choose, away, key, letter, rightClick, active, shapes, chosen, open, top, sub, survey } = s
  // What is locked (#482): ⇧L on the first shape; a right press on it chooses it for a menu of its
  // own (its 编辑 not read: the old one's 扁平化 is left out on purpose), which Esc shuts, letting
  // it go; 锁定/解锁 from 编辑 unlocks it, chosen still.
  await choose(first); await letter('L', 8); await choose(away)
  r.locked = (await survey(first, [])).top
  r.lockedEscaped = [await open(), await chosen(), await shapes()]
  await rightClick(first); await sub('edit-button')
  await move(await at('context-menu.toggle-lock'), 300); await click('context-menu.toggle-lock'); await driver.wait(400)
  r.unlocked = [await open(), await chosen(), await active(), await shapes()]
  await choose(away)

  // While it is open, a right press on a shape opens it there.
  await rightClick(beside); await rightClick(first)
  r.again = [await open(), (await top(first))?.rows.length, await chosen()]
  await key('Escape'); await choose(away)
  // The board emptied: only 粘贴.
  await letter('a', 4); await driver.key('Backspace', 'Backspace', 0, { vk: 8 }); await driver.wait(400)
  r.empty = [await shapes(), (await survey(beside, [])).top]
  await letter('z', 4); await choose(away)
  // With the pen in hand, nothing opens. Last: the old one is left holding an empty menu of its
  // own, which keeps the next right press from opening anything.
  await letter('d'); await rightClick(first)
  r.pen = [await open(), await chosen()]
  await key('Escape'); await letter('v'); await choose(away)
  // While it is open, a left press only shuts it. Last: after that the old one opens no more
  // (a difference on purpose, the new one opens again).
  await rightClick(beside); await choose(first)
  r.leftBeside = [await open(), await chosen()]
  await choose(away)
}

export const contextMenuStages = {
  menus: { seconds: 12, walk: readMenus, gives: ['beside', 'one', 'escaped', 'two', 'three', 'group'] },
  rows: { seconds: 10, walk: readPlacesAndRows, gives: ['edge', 'low', 'fixedText', 'textRemoved', 'duplicated', 'keys', 'noneByKeys'] },
  locked: { seconds: 9, walk: readLockedAndEmpty, gives: ['locked', 'lockedEscaped', 'unlocked', 'again', 'empty', 'pen', 'leftBeside'] },
}
