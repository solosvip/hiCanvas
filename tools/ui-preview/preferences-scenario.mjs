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
// against them. Rows with no test id of their own are found by their place in their menu. The two
// rows renamed (#434) are as wide as the old ones', so the menus' widths are compared too.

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

export async function readPreferences(driver, { theme = 'light', stage }) {
  const s = menuSteps(driver), r = {}
  // A row of the menu at the end of `path`, by its place, pressed: whether the menus stay open,
  // where the keys are, and how each row of it shows afterwards.
  const press = async (path, place) => {
    await s.through(path, { keepOpen: true })
    const row = await s.read(`t => t.box([...t.menus().at(-1).querySelectorAll('[role^="menuitem"]')][${place}])`)
    await s.move(s.centre(row))
    await s.click(s.centre(row))
    const value = [await s.read('t => t.open()'), await s.read('t => t.active()'), await s.read(states)]
    await s.closeMenu()
    return value
  }
  // The switches an earlier stage pressed, pressed again in one opening of their menu, not read.
  const pressed = async (path, places) => {
    await s.through(path, { keepOpen: true })
    for (const place of places) await s.click(s.centre(await s.read(`t => t.box([...t.menus().at(-1).querySelectorAll('[role^="menuitem"]')][${place}])`)))
    await s.closeMenu()
  }
  await s.start(theme)
  await preferencesStages[stage].walk(r, { ...s, press, pressed }, theme)
  return r
}

async function readSwitches(r, { through, press }) {
  r.menus = {}
  for (const path of [prefs, ...Object.values(subs)]) r.menus[path.join(' > ')] = await through(path)
  r.switches = []
  for (const place of switches) r.switches.push(await press(prefs, place))
}

const inputs = [2, 3, 1, 0, 2]
async function readChoices(r, { press, pressed }) {
  await pressed(prefs, switches)
  r.accessibility = [await press(subs.accessibility, 0), await press(subs.accessibility, 2)]
  r.input = []
  for (const place of inputs) r.input.push(await press(subs.input, place))
}

async function readRemembered(r, { through, read, closeMenu, reload, press, pressed }, theme) {
  await pressed(prefs, switches); await pressed(subs.accessibility, [0, 2]); await pressed(subs.input, inputs)
  const own = theme === 'dark' ? 1 : 0
  r.theme = [await press(subs.theme, 2), await press(subs.theme, 1 - own), await press(subs.theme, own)]

  // What the page remembers once loaded again.
  await reload(`document.querySelector('[data-testid="main-menu.button"]')`)
  r.remembered = {}
  for (const path of [prefs, ...Object.values(subs)]) {
    await through(path, { keepOpen: true }); r.remembered[path.join(' > ')] = await read(states); await closeMenu()
  }
}

async function readShortcutsAndFocus(r, { read, move, click, key, letter, choose, centre, away, press, pressed }) {
  await pressed(subs.accessibility, [0, 2])
  // 键盘快捷方式 off: R and ⌘. do nothing; then on again.
  r.shortcutsOff = await press(subs.accessibility, 1)
  await choose(away); await letter('r'); await key('.', 4)
  r.shortcutsOff.push(await read(tool), (await read(shown)).length)
  r.shortcutsOn = await press(subs.accessibility, 1)

  // 专注模式 from its row, then the button left at the top left.
  r.focus = await press(prefs, focusRow)
  r.focus.push(await read(shown), await read(mark))
  if (r.focus.at(-1)) {
    await move(away)
    r.focusButton = { ...await read("t => t.look('focus-button')"), title: await read("t => t.find('focus-button').title") }
    const button = centre(await read("t => t.box(t.find('focus-button'))"))
    await move(button, 900)
    r.focusHovered = { look: await read("t => t.look('focus-button')"), hint: await read("t => t.tooltip('focus-button')") }
    await click(button)
    r.focusOff = [(await read(shown)).length, await read('t => t.active()')]
  }
  await choose(away)
  await key('.', 4); r.focusKey = [(await read(shown)).length]
  await key('.', 4); r.focusKey.push((await read(shown)).length)
}

export const preferencesStages = {
  switches: { seconds: 8, walk: readSwitches, gives: ['menus', 'switches'] },
  choices: { seconds: 14, walk: readChoices, gives: ['accessibility', 'input'] },
  remembered: { seconds: 13, walk: readRemembered, gives: ['theme', 'remembered'] },
  focus: { seconds: 8, walk: readShortcutsAndFocus, gives: ['shortcutsOff', 'shortcutsOn', 'focus', 'focusButton', 'focusHovered', 'focusOff', 'focusKey'] },
}
