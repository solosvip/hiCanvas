import { menuSteps } from './main-menu-scenario.mjs'
import { pointerSteps } from './steps.mjs'

// 键盘快捷方式 (#459), met the way a person meets it: opened by ⌘⌥/; the dialog where it is painted,
// how big, its colours, its title bar and close button, its body's columns, the first group's
// heading, its first row, the row's words and keys, and where each column starts; then the focus
// and its ring on opening, Tab, ⇧Tab and Tab, the wheel and ↓ (does the body scroll), R, ⌘⌥/ and
// ⌘. (do they reach the board), Esc (closed, and where the focus goes), a click outside, and the
// main menu's row. In both themes. The same steps run on the old interface, to take the readings
// kept in shortcuts-dialog-readings.json, and on the new editor, to check it against them. Which
// rows there are and their words are each interface's own (the unit test holds the rows to the
// editing layer's keys), so the first group's height is left out (readings-parts.mjs).

// Runs in the page: the open dialog, each box from the one it lies in.
function dialogReading(t) {
  const d = document.querySelector('[role="dialog"]')
  if (!d) return null
  const round = v => Math.round(v * 100) / 100
  const at = (e, from) => { const a = t.box(e), b = t.box(from); return [a[0] - b[0], a[1] - b[1], a[2], a[3]].map(round) }
  const css = (e, names) => Object.fromEntries(names.map(name => [name, getComputedStyle(e).getPropertyValue(name)]))
  const header = d.children[0], body = d.children[1], title = header.querySelector('h2'), close = header.querySelector('button')
  const groups = [...body.children], first = groups[0], heading = first.querySelector('h2'), keys = first.querySelector('kbd')
  const row = keys.closest('.ui-shortcuts-row'), words = row.firstElementChild
  const text = ['color', 'font-size', 'font-weight', 'line-height']
  return {
    box: t.box(d).map(round), overlay: css(d.parentElement, ['background-color']),
    ...css(d, ['background-color', 'border-radius', 'box-shadow']),
    header: [at(header, d), css(header, ['border-bottom'])], title: [at(title, d), title.textContent, css(title, text)],
    close: [at(close, d), css(close, ['color', 'background-color']), at(close.firstElementChild, close)],
    body: [at(body, d), css(body, ['padding', 'column-count', 'column-gap'])],
    columns: [...new Set(groups.map(g => round(t.box(g)[0] - t.box(body)[0])))],
    group: [at(first, body), css(first, ['padding-bottom'])], heading: [at(heading, first), heading.textContent, css(heading, text)],
    row: at(row, first), words: [at(words, row), words.textContent, css(words, text)],
    keys: [at(keys, row), [...keys.children].map(mark => [at(mark, keys), mark.textContent, css(mark, ['padding', 'border-radius', ...text])])],
  }
}

export async function readShortcutsDialog(driver, { theme = 'light' } = {}) {
  const s = menuSteps(driver), r = {}, { key: bare, tapToScroll } = pointerSteps(driver)
  const toggle = async () => { await bare('/', 1 | 4); await driver.wait(700) }
  const tool = "t => [...document.querySelectorAll('[data-testid^=\"tools.\"][aria-pressed=\"true\"]')].map(e => e.dataset.testid)"
  // How far the body has scrolled, to the nearest 10: WebKit's scroll to a key is animated and comes to
  // rest a pixel or two short of the 240 by chance (#716, #914). The old one's readings are all tens.
  const scroll = "t => (b => b ? [10 * Math.round(b.scrollTop / 10), b.clientHeight] : null)(document.querySelector('[role=\"dialog\"]')?.children[1])"
  // How the focus shows on what has it: its ring, if any (the old one shows none until the keys move the focus).
  const ring = `t => {
    const at = document.activeElement, own = getComputedStyle(at), drawn = t.drawnRing(at)
    return drawn ? [drawn.style, drawn.width, drawn.color, drawn.offset] : [own.outlineStyle, own.outlineWidth, own.outlineColor, own.outlineOffset]
  }`
  const state = async () => [await s.read("t => Boolean(document.querySelector('[role=\"dialog\"]'))"), await s.read('t => t.active()'),
    await s.read(tool), await s.read(scroll), await s.read(ring)]
  await s.start(theme)
  await toggle()
  r.dialog = await s.read(String(dialogReading))
  r.steps = [['open', ...await state()]]
  const step = async (name, act) => { await act(); r.steps.push([name, ...await state()]) }
  await step('tab', () => bare('Tab'))
  await step('⇧Tab', () => bare('Tab', 8))
  await step('tab again', () => bare('Tab'))
  await step('wheel', async () => {
    await driver.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 720, y: 500, deltaX: 0, deltaY: 200 }); await driver.wait(500)
  })
  await step('↓', async () => {
    await tapToScroll('ArrowDown', "document.querySelector('[role=\"dialog\"]').children[1]"); await driver.wait(500)
  })
  await step('R', () => s.letter('r'))
  await step('⌘⌥/', toggle)
  await step('⌘.', () => s.key('.', 4))
  await step('Esc', () => s.key('Escape'))
  await toggle()
  await step('click outside', () => s.choose([200, 450]))
  await step('menu row', async () => { await s.openMenu(); await s.click('main-menu.keyboard-shortcuts-button'); await driver.wait(400) })
  await step('Esc after the menu', () => s.key('Escape'))
  return r
}
