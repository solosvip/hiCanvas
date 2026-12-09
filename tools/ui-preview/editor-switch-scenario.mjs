import { menuSteps } from './main-menu-scenario.mjs'

// The trial's switch between the editors (#584), as the desktop app has it: the check gives the window
// the shell's own preload, so the page has hiCanvasDesktop. The main menu with nothing chosen, read as
// 主菜单's (main-menu-scenario.mjs) and held to the old one's but for its last row, 换回旧编辑器, which
// must look like 键盘快捷方式 above it (readings-parts.mjs). The row pressed: the page opens again in the
// old editor, every shape on the board as it was, the choice kept. The shell's menu then
// (window.hiCanvasSwitchEditor, which the shell calls) brings the new one back, the board again as it was.

const first = [300, 300]
// The board's shapes as the service keeps them, written one way, to tell whether anything changed.
const shapes = `(async () => {
  const id = new URLSearchParams(location.search).get('conversation')
  const answer = await fetch('/api/canvas?conversation=' + encodeURIComponent(id), { headers: { 'x-hicanvas-client': '1' } })
  const store = (await answer.json()).snapshot.store
  return JSON.stringify(Object.values(store).filter(r => r.typeName === 'shape').sort((a, b) => a.id < b.id ? -1 : 1)
    .map(({ id, type, x, y, rotation, parentId, index, props }) => [id, type, x, y, rotation, parentId, index, props]))
})()`
// Which editor the page shows now: the old one marks itself; the new one's main menu is in its own interface.
const newMenu = `document.querySelector('.ui-canvas [data-testid="main-menu.button"]')`
const shown = `window.__cowartEditor ? 'old' : ${newMenu} ? 'new' : null`

export async function readEditorSwitch(driver, { theme = 'light' } = {}) {
  const s = menuSteps(driver), r = {}
  const { choose, key, through, openMenu, move, at } = s
  await s.start(theme)
  // As 主菜单's readings were taken with nothing chosen: something moved there and back first.
  await choose(first)
  await key('ArrowRight'); await key('ArrowLeft'); await choose(s.away)
  r.top = await through([])
  const before = await driver.run(shapes)

  // 换回旧编辑器 pressed: the page loads again; the old editor's test ids are the same, so wait for its own mark.
  // Pressed without waiting for the page to hold still, which would wait on a page that is going away.
  await openMenu()
  const row = await at('main-menu.switch-to-old-editor')
  await move(row)
  await driver.run('window.__menuReloading = true; true')
  for (const type of ['mousePressed', 'mouseReleased']) await driver.mouse(type, ...row)
  const loaded = ready => `!window.__menuReloading && Boolean(${ready})`
  for (let i = 0; i < 100 && !(await driver.run(loaded('window.__cowartEditor')).catch(() => false)); i++) await driver.wait(150)
  await driver.wait(800)
  r.switched = [await driver.run(shown), await driver.run(shapes) === before, await driver.run("localStorage.getItem('hicanvas:editor')")]

  // The shell's menu item: the page's own switch, called as the shell calls it.
  await driver.run('window.__menuReloading = true; window.hiCanvasSwitchEditor(); true')
  for (let i = 0; i < 100 && !(await driver.run(loaded(`!window.__cowartEditor && ${newMenu}`)).catch(() => false)); i++) await driver.wait(150)
  await driver.wait(800)
  r.back = [await driver.run(shown), await driver.run(shapes) === before, await driver.run("localStorage.getItem('hicanvas:editor')")]
  return r
}

// In English (#539) only the menu is walked: the old editor it opens has only its 简体中文 words.
export async function walkEditorSwitch(walk, _driver, { theme = 'light' } = {}) {
  const s = menuSteps(walk.driver)
  await s.start(theme)
  await s.through([])
}

// The new menu held to the old one's (main-menu-readings.json, nothing chosen): its last row, 换回旧编辑器,
// must stand as 键盘快捷方式 does, one group further down with a line above it as between the old one's
// groups, look the same and be the same colour; then it and its line are taken out, the menu shortened
// by that step, and the rest compared. The old readings give what the switching must come to.
export function adjustEditorSwitch(reading, old) {
  if (old) {
    const top = reading.none.top
    for (const key of Object.keys(reading)) delete reading[key]
    Object.assign(reading, { top, last: '同键盘快捷方式', switched: ['old', true, 'old'], back: ['new', true, 'new'] })
    return
  }
  const { top } = reading, rows = top?.rows ?? [], row = name => rows.find(found => found[0] === name)
  const last = row('switch-to-old-editor'), keys = row('keyboard-shortcuts-button'), media = row('insert-media'), next = row('preferences-button')
  if (!last || !keys || !media || !next || !top.lines.length) { reading.last = { last, keys }; return }
  const step = next[5] - media[5], above = next[5] - top.lines[0][0]
  const expected = ['switch-to-old-editor', ...keys.slice(1, 5), keys[5] + step, ...keys.slice(6)]
  const line = [expected[5] - above, ...top.lines[0].slice(1)]
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  reading.last = same(last, expected) && same(top.lines.at(-1), line) && rows.at(-1) === last ? '同键盘快捷方式' : { last, expected, lines: top.lines, line }
  top.rows = rows.filter(found => found !== last)
  top.lines = top.lines.filter(found => !same(found, line))
  top.height -= step
}
