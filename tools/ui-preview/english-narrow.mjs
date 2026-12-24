import { addPages, photo, video } from '../renderer-preview/readings-boards.mjs'
import { slidesBoard } from './slides-toolbar-scenario.mjs'
import { centre, pointerSteps, still } from './steps.mjs'

// Narrow windows in English (#539): each width just under one where the interface lays itself out
// anew (DESIGN.md: shortcuts-breakpoint; ui-show-breakpoint and minimap-breakpoint; compact-breakpoint
// and film-bar-breakpoint; navigation-breakpoint), on a board with one of each kind of thing.
// Everything chosen, then each kind chosen in turn and brought into view; each time every button
// there that opens something is opened, with its submenus, and the right-click menu too. Then the
// slides shown, and the keyboard shortcuts. english-walk.mjs reads the page after each step.
export const narrowWidths = [1000, 820, 620, 560]
// Each of those starts from the board as it was opened, so a width goes in pieces: everything chosen is the first
// round, each kind of thing one, and the slides shown with the shortcuts the last; a piece takes every so many-th.
export const narrowPieces = 6
export const roundsOf = (rounds, piece, pieces = narrowPieces) => rounds.filter((_, index) => index % pieces === piece - 1)

// The board: the three shapes (readings-boards.mjs), and a picture, a video, a web page, a film and
// the slide sets (slides-toolbar-scenario.mjs), none over another.
export async function narrowBoard(api, id, at) {
  const operations = [photo('probe-photo.svg', 100, 900, 320, 220), ...video(500, 900)]
  at = (await api(`/api/canvas/operations?conversation=${id}`, 'POST', { expectedRevision: at, operations })).revision
  at = await addPages(api, id, at, { page: [900, 100], film: [900, 700] })
  return slidesBoard(api, id, at)
}

const aside = [40, 300]
// Runs in the page: a box [x, y, w, h], or null.
const boxOf = selector => `(e => e && (r => [r.x, r.y, r.width, r.height])(e.getBoundingClientRect()))(document.querySelector(${JSON.stringify(selector)}))`
const openers = `[...document.querySelectorAll('.ui-root button[aria-haspopup]:not([aria-haspopup="false"]), .ui-root button[aria-expanded]')]
  .filter(button => button.getClientRects().length && !button.disabled)`
const openMenus = `[...document.querySelectorAll('[role=menu], [role=dialog], [role=listbox]')].filter(e => e.getClientRects().length).length`
const submenus = `[...document.querySelectorAll('[role=menu] [aria-haspopup]:not([aria-haspopup="false"])')].filter(e => e.getClientRects().length)
  .map(e => (r => [r.x, r.y, r.width, r.height])(e.getBoundingClientRect()))`
// One of each kind on the board, outermost only (a slide's page is in its set): the shapes but one,
// the empty slide set and the note aside.
const things = `[...document.querySelectorAll('[data-shape-id]')].filter(e => !e.parentElement.closest('[data-shape-id]'))
  .map(e => e.dataset.shapeId).filter(id => !['shape:b', 'shape:c', 'shape:probe-slides-empty', 'shape:probe-note'].includes(id))`
// Where a thing is pressed to choose it: a slide set by its name above it (a press inside lands on a
// page, as in slides-toolbar-scenario.mjs), anything else in its middle; null when it is not shown.
const pressAt = id => `(set => {
  const e = document.querySelector('[data-shape-id="' + ${JSON.stringify(id)} + '"]')
  if (!e) return null
  const title = set && e.querySelector('[data-frame-title]'), r = (title || e).getBoundingClientRect()
  return title ? [r.x + 8, r.y + r.height / 2] : [r.x + r.width / 2, r.y + r.height / 2]
})(${id === 'shape:probe-slides'})`

export const walkNarrow = piece => async (walk, driver, { theme }) => {
  const steps = pointerSteps(walk.driver, { key: 150, letter: 150 })
  const press = async point => {
    await walk.driver.click(...point)
    await still(driver)
  }
  const view = async digit => {
    await walk.driver.key(digit, `Digit${digit}`, 8, { vk: 48 + Number(digit) })
    await still(driver)
  }
  const shut = async () => {
    for (let tries = 0; tries < 3 && await driver.run(openMenus); tries++) {
      await steps.key('Escape')
      await still(driver)
    }
    if (await driver.run(openMenus)) await press(aside)
  }
  // Each submenu of what is open, pointed at in turn.
  const openSubmenus = async what => {
    for (const sub of await driver.run(submenus)) {
      await steps.move(centre(sub), 300)
      await still(driver)
      await walk.look(`${what}的子菜单`)
    }
  }
  // Every button that opens something, one at a time, by name (opening one can change the others).
  const openEach = async () => {
    const names = await driver.run(`${openers}.map(e => e.dataset.testid || e.getAttribute('aria-label'))`)
    for (const name of names) {
      const box = await driver.run(`(e => e && (r => [r.x, r.y, r.width, r.height])(e.getBoundingClientRect()))(${openers}
        .find(e => (e.dataset.testid || e.getAttribute('aria-label')) === ${JSON.stringify(name)}))`)
      if (!box) continue
      await press(centre(box))
      await walk.look(`打开 ${name}`)
      await openSubmenus(`${name} `)
      await shut()
    }
  }
  const everything = async () => {
    await walk.driver.key('a', 'KeyA', 4, { vk: 65 })
    await still(driver)
    await openEach()
  }
  const thing = id => async () => {
    await steps.key('Escape')
    await view('1')
    const point = await driver.run(pressAt(id))
    if (!point) return
    await press(point)
    await view('2')
    await walk.look(`选中 ${id}`, { picture: true })
    await openEach()
    const at = await driver.run(pressAt(id))
    if (!at) return
    await steps.rightClick(at)
    await walk.look(`${id} 的右键菜单`, { picture: true })
    await openSubmenus(`${id} 右键`)
    await shut()
  }
  // The slides shown, from their set's toolbar; then the keyboard shortcuts, from the main menu.
  const shown = async () => {
    await steps.key('Escape')
    await view('1')
    const set = await driver.run(pressAt('shape:probe-slides'))
    if (set) {
      await press(set)
      const present = await driver.run(boxOf('[data-testid="tool.cowart-slides-present"]'))
      if (present) {
        await press(centre(present))
        await walk.look('幻灯片演示', { picture: true })
        await steps.key('Escape')
        await still(driver)
      }
    }
    const menu = await driver.run(boxOf('[data-testid="main-menu.button"]'))
    if (!menu) return
    await press(centre(menu))
    const row = await driver.run(boxOf('[data-testid="main-menu.keyboard-shortcuts-button"]'))
    if (row) {
      await press(centre(row))
      await walk.look('键盘快捷方式', { picture: true })
    }
    await shut()
  }
  await steps.start(theme, aside)
  const rounds = [everything, ...(await driver.run(things)).map(thing), shown]
  for (const round of roundsOf(rounds, piece)) await round()
}
