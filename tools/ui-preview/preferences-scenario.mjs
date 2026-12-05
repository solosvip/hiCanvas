import { menuSteps } from './main-menu-scenario.mjs'

// 偏好 in the main menu (#458), met the way a person meets it: the menu and its three submenus
// opened by the pointer, each where it is painted, how wide, its separators and each row (on or
// off, greyed, its keys, where it lies, what is in it); each switch pressed (does the menu stay
// open, where are the keys, what is on afterwards); 输入设备's choices, and 反转鼠标缩放 lit only for
// a mouse; 主题's choices; the page loaded again, and what it remembers. 键盘快捷方式 off: a letter
// and ⌘. do nothing. 专注模式 from its row: what is left on the screen, the one button at the top
// left (its look at rest and under the pointer, its name), and pressed, the interface back and
// where the keys are; then ⌘. on and off. In both themes. The same steps run on the old interface,
// to take the readings kept in preferences-readings.json, and on the new editor, to check it
// against them. Rows with no test id of their own are found by their place in their menu; the
// words are each interface's own (#434), so the menus they make wide are compared without their
// widths (readings-parts.mjs).

const prefs = ['preferences-button'], sub = id => [...prefs, `help menu ${id}-button`]
const subs = { accessibility: sub('accessibility'), input: sub('input-mode'), theme: sub('color-scheme') }
// The rows of 偏好 by place: the switches, 专注模式 the fifth of them.
const switches = [0, 1, 2, 3, 5, 6, 7], focusRow = 4
// Each row of the menu opened last: on or off, and whether it can be pressed.
const states = `t => !t.menus().length ? null : [...t.menus().at(-1).querySelectorAll('[role^="menuitem"]')]
  .filter(e => e.closest('[role="menu"]') === t.menus().at(-1))
  .map(e => [e.getAttribute('aria-checked') ?? '', e.matches('[data-disabled], :disabled') ? 0 : 1])`
// The parts of the interface on the screen, by their test ids.
const shown = `t => [...document.querySelectorAll('[data-testid]')].filter(e => e.getBoundingClientRect().width)
  .map(e => e.dataset.testid).filter(id => /^(main-menu|quick-actions|tools\\.|minimap\\.)/.test(id))`
// The tool chosen, by its button's test id.
const tool = `t => [...document.querySelectorAll('[data-testid^="tools."][aria-pressed="true"]')].map(e => e.dataset.testid)`
// The button left at the top left in 专注模式, marked so that it can be read as the others are.
const mark = `t => { const e = document.elementFromPoint(21, 20)?.closest('button'); if (!e) return null; e.dataset.testid = 'focus-button'; return true }`

export async function readPreferences(driver, { theme = 'light' } = {}) {
  const s = menuSteps(driver), r = {}
  // A row of the menu at the end of `path`, by its place, pressed: whether the menus stay open,
  // where the keys are, and how each row of it shows afterwards.
  const press = async (path, place) => {
    await s.through(path, { keepOpen: true })
    const row = await s.read(`t => t.box([...t.menus().at(-1).querySelectorAll('[role^="menuitem"]')][${place}])`)
    await s.move(s.centre(row), 300); await s.click(s.centre(row))
    const value = [await s.read('t => t.open()'), await s.read('t => t.active()'), await s.read(states)]
    await s.closeMenu()
    return value
  }
  const each = async () => {
    const found = {}
    for (const path of [prefs, ...Object.values(subs)]) {
      await s.through(path, { keepOpen: true }); found[path.join(' > ')] = await s.read(states); await s.closeMenu()
    }
    return found
  }
  await s.start(theme)
  r.menus = {}
  for (const path of [prefs, ...Object.values(subs)]) r.menus[path.join(' > ')] = await s.through(path)
  r.switches = []
  for (const place of switches) r.switches.push(await press(prefs, place))
  r.accessibility = [await press(subs.accessibility, 0), await press(subs.accessibility, 2)]
  r.input = []
  for (const place of [2, 3, 1, 0, 2]) r.input.push(await press(subs.input, place))
  const own = theme === 'dark' ? 1 : 0
  r.theme = [await press(subs.theme, 2), await press(subs.theme, 1 - own), await press(subs.theme, own)]

  // What the page remembers once loaded again.
  await s.reload(`document.querySelector('[data-testid="main-menu.button"]')`)
  r.remembered = await each()

  // 键盘快捷方式 off: R and ⌘. do nothing; then on again.
  r.shortcutsOff = await press(subs.accessibility, 1)
  await s.choose(s.away); await s.letter('r'); await s.key('.', 4)
  r.shortcutsOff.push(await s.read(tool), (await s.read(shown)).length)
  r.shortcutsOn = await press(subs.accessibility, 1)

  // 专注模式 from its row, then the button left at the top left.
  r.focus = await press(prefs, focusRow)
  r.focus.push(await s.read(shown), await s.read(mark))
  if (r.focus.at(-1)) {
    await s.move(s.away, 300)
    r.focusButton = { ...await s.read("t => t.look('focus-button')"), title: await s.read("t => t.find('focus-button').title") }
    const button = s.centre(await s.read("t => t.box(t.find('focus-button'))"))
    await s.move(button, 900)
    r.focusHovered = { look: await s.read("t => t.look('focus-button')"), hint: await s.read("t => t.tooltip('focus-button')") }
    await s.click(button)
    r.focusOff = [(await s.read(shown)).length, await s.read('t => t.active()')]
  }
  await s.choose(s.away)
  await s.key('.', 4); r.focusKey = [(await s.read(shown)).length]
  await s.key('.', 4); r.focusKey.push((await s.read(shown)).length)
  return r
}
