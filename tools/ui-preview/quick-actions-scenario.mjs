import { measure } from './scenario.mjs'
import { appeared, centre, pointerSteps } from './steps.mjs'

// The quick buttons at the top left and the 操作 panel (#439), met the way a person meets them: the
// row at rest in the zone it lies in, with nothing to undo yet; something changed and then nothing,
// one, two and three objects and a group chosen, each time which buttons are greyed in the row and
// in the panel; the panel opened, where it is painted and placed under its button, its buttons and
// their keys, where the focus goes and how the arrows and Home and End move it, a choice leaving it
// open, Tab, a click outside closing it; 编辑链接 closing it and opening the link's editing; the
// panel's button while it is open; a hint in the row and in the panel; undo and redo, duplicate and
// delete pressed, and how many shapes are left; what each Esc closes. In both themes. The same steps run on the
// old interface, to take the readings kept in quick-actions-readings.json, and on the new editor, to
// check it against them; parts are found by the old app's test ids, which the new one keeps. Places
// are taken from the undo button's left edge: in the old row the main menu and three more buttons
// come before it; the new one has the main menu (#457) but not the other three yet (#446).

const row = ['quick-actions.undo', 'quick-actions.redo', 'quick-actions.delete', 'quick-actions.duplicate', 'actions-menu.button']

// Runs in the page, given the parts' helpers (scenario.mjs): what the steps read.
const quick = parts => {
  const { box, style, find, look, painted, tooltip, drawn } = parts
  const round = v => Math.round(v * 10000) / 10000
  const from = () => box(find('quick-actions.undo'))
  const short = id => id.replace(/^(quick-actions|actions-menu)\./, '')
  // The keys a name tells of: what follows its words (the words are each interface's own).
  const keys = e => e.getAttribute('aria-label')?.split(' — ')[1] ?? null
  // A part as it shows, placed from the undo button, its name's keys instead of its words.
  const seen = id => {
    const e = find(id), value = e && look(id)
    if (!value) return null
    const { box: b, label, words, ...rest } = value, u = from()
    return { ...rest, at: [round(b[0] - u[0]), round(b[1] - u[1]), b[2], b[3]], keys: keys(e), disabled: e.disabled }
  }
  // Which of the row's or the panel's buttons can be pressed, and the colour each shows.
  const states = buttons => buttons.map(e => [short(e.dataset.testid), e.disabled ? 0 : 1, getComputedStyle(e).color])
  const rowStates = () => states(['quick-actions.undo', 'quick-actions.redo', 'quick-actions.delete', 'quick-actions.duplicate', 'actions-menu.button']
    .map(find).filter(Boolean))
  // The zone the row lies in, as far right as it reaches from the undo button's left edge.
  const zone = () => {
    const undo = find('quick-actions.undo')
    let e = undo?.parentElement
    while (e && e.parentElement && !painted(e)) e = e.parentElement
    const p = e && painted(e), u = from()
    return p && { right: round(p.box[0] + p.box[2] - u[0]), top: p.box[1], bottom: round(p.box[1] + p.box[3]), color: p.color, radius: p.radius, rim: p.rim }
  }
  const content = () => find('actions-menu.content')
  const panelButtons = () => [...(content()?.querySelectorAll('button') ?? [])].filter(e => e.getBoundingClientRect().width)
  // The panel: where it is painted, centred under its button and how far below, its buttons'
  // places in it, and which can be pressed.
  const panel = () => {
    const c = content()
    if (!c) return null
    let e = c
    while (e && e.parentElement && !painted(e)) e = e.parentElement
    const p = painted(e), t = box(find('actions-menu.button'))
    const buttons = panelButtons().map(b => {
      const r = box(b)
      return [short(b.dataset.testid), round(r[0] - p.box[0]), round(r[1] - p.box[1]), r[2], r[3], keys(b)]
    })
    return {
      centre: round(p.box[0] + p.box[2] / 2 - t[0] - t[2] / 2), below: round(p.box[1] - t[1] - t[3]), size: p.box.slice(2), color: p.color, radius: p.radius,
      rim: p.rim, ...style(e, ['box-shadow']), buttons, states: states(panelButtons()),
    }
  }
  const panelLooks = () => panelButtons().map(b => { const { at, keys: k, ...rest } = seen(b.dataset.testid); return [short(b.dataset.testid), rest] })
  const active = () => short(document.activeElement?.dataset?.testid ?? document.activeElement?.tagName.toLowerCase() ?? '')
  // A hint by where it is centred and how far below, so that its width, which its words make, is
  // left out; the same for its point.
  const hint = id => {
    const t = find(id) && tooltip(id)
    if (!t) return null
    const { at, point, text, ...rest } = t, tip = document.querySelector('[role="tooltip"]').parentElement
    const b = box(find(id)), centre = r => r && [round(r[0] + r[2] / 2 - b[2] / 2), r[1], r[3]]
    return { at: centre(at), point: centre(point), ...rest, ...style(tip, drawn) }
  }
  // The button whose hint shows, if one does (one opened unseen is hidden in the new interface and
  // put out of the window in the old one). The hint is told of by the button, or in the old one by
  // a frame laid over it: the button whose centre is nearest.
  const onScreen = e => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth }
  const mid = e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }
  const owner = t => {
    const e = document.querySelector(`[aria-describedby="${t.id}"]`)
    if (!e) return '?'
    const [x, y] = mid(e), apart = b => Math.hypot(mid(b)[0] - x, mid(b)[1] - y)
    const near = [...document.querySelectorAll('button[data-testid^="quick-actions."], button[data-testid^="actions-menu."]')]
      .filter(b => b.getBoundingClientRect().width).sort((a, b) => apart(a) - apart(b))[0]
    return near ? short(near.dataset.testid) : '?'
  }
  const showing = t => onScreen(t.parentElement) && t.parentElement.checkVisibility({ visibilityProperty: true })
  const shown = () => [...document.querySelectorAll('[role="tooltip"]')].filter(showing).map(owner)
  const shapes = () => document.querySelectorAll('[data-shape-type]').length
  return { seen, rowStates, zone, panel, panelLooks, active, hint, shown, shapes, open: () => Boolean(content()), box, find }
}

async function read(driver, expression) {
  const answer = await driver.run(`(() => { try { const t = (${quick})((${measure})()); return { value: (${expression})(t) } }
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

export async function readQuickActions(driver, { theme = 'light' } = {}) {
  const r = {}, { move, key, letter, choose, start } = pointerSteps(driver, { key: 200, letter: 500, choose: 400 })
  const at = async id => centre(await appeared(driver, () => read(driver, `t => t.box(t.find(${JSON.stringify(id)}))`), `找不到 ${id}`))
  const press = async id => { await driver.click(...await at(id)); await driver.wait(600) }
  // The row's greying, and the panel's opened and then closed again by its button.
  const greying = async () => {
    const value = { row: await read(driver, 't => t.rowStates()') }
    await press('actions-menu.button')
    value.panel = await read(driver, 't => t.panel()?.states')
    await press('actions-menu.button')
    return value
  }
  await start(theme, away)
  r.rest = { zone: await read(driver, 't => t.zone()'), row: await Promise.all(row.map(id => read(driver, `t => t.seen(${JSON.stringify(id)})`))) }

  // Something changed (moved there and back), then nothing chosen: there is something to undo.
  await choose(first)
  for (const name of ['ArrowRight', 'ArrowLeft']) await key(name)
  await driver.wait(400); await choose(away)
  r.none = await greying()
  await choose(first)
  r.one = await greying()
  await choose(second, 8)
  r.two = await greying()
  await letter('a', 4)
  r.three = { row: await read(driver, 't => t.rowStates()') }
  await press('actions-menu.button')
  r.three.panel = await read(driver, 't => t.panel()')
  r.three.looks = await read(driver, 't => t.panelLooks()')
  r.three.button = await read(driver, "t => t.seen('actions-menu.button')")
  // The focus on opening (no hint shows for it), then after a rest the first hint the pointer
  // finds, at once; then the arrows round the panel and Home and End.
  r.keys = [await read(driver, 't => t.active()')]
  await move(away, 1000)
  r.quietHint = await read(driver, 't => t.shown()')
  await move(await at('actions-menu.align-top'), 150)
  r.quickHint = await read(driver, 't => t.shown()')
  for (const name of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'End', 'ArrowRight', 'Home', 'ArrowLeft']) {
    await key(name); r.keys.push([name, await read(driver, 't => t.active()')])
  }
  await move(await at('actions-menu.distribute-horizontal'), 900)
  r.panelHint = {
    look: await read(driver, "t => t.seen('actions-menu.distribute-horizontal')"),
    hint: await read(driver, "t => t.hint('actions-menu.distribute-horizontal')"),
  }
  await move(await at('actions-menu.button'), 400)
  r.openButton = await read(driver, "t => t.seen('actions-menu.button')")
  await press('actions-menu.align-left')
  r.choice = [await read(driver, 't => t.open()'), await read(driver, 't => t.active()')]
  await key('Tab')
  r.tab = [await read(driver, 't => t.open()'), await read(driver, 't => t.active()')]
  await choose(away)
  r.outside = [await read(driver, 't => t.open()'), await read(driver, 't => t.active()')]
  // 编辑链接 with one object chosen closes the panel and opens the link's editing: Esc then closes
  // the editing and leaves the object chosen (on the board it would let go of it).
  await choose(first)
  await press('actions-menu.button')
  await press('actions-menu.edit-link')
  r.link = [await read(driver, 't => t.open()')]
  await key('Escape'); await driver.wait(300)
  r.link.push(await read(driver, 't => t.rowStates()'))
  await choose(away)

  await letter('a', 4); await letter('g', 4)
  r.group = await greying()
  // Undo and redo by their buttons, and what they leave chosen (#460), read as the panel greys: the
  // three shapes after the undo (aligning lit, 组合), the group after the redo (aligning grey, 解组).
  await press('quick-actions.undo')
  r.undone = await greying()
  await press('quick-actions.redo')
  r.redone = await greying()
  // Let go first: the click below then chooses the group, as from nothing chosen.
  await choose(away)
  await choose(first)
  // A hint in the row, below its button: one with room either side, the buttons before it in the
  // row pushing it right (the main menu in both, three more in the old one, #446).
  await move(await at('quick-actions.duplicate'), 900)
  r.rowHint = { look: await read(driver, "t => t.seen('quick-actions.duplicate')"), hint: await read(driver, "t => t.hint('quick-actions.duplicate')") }
  await press('quick-actions.duplicate')
  r.duplicated = [await read(driver, 't => t.rowStates()'), await read(driver, 't => t.shapes()')]
  await press('quick-actions.delete')
  r.deleted = [await read(driver, 't => t.rowStates()'), await read(driver, 't => t.shapes()')]
  // Esc closes what lies on top first (#461), each read as [panel open, focus, hints showing]: the
  // first cell's hint (opened unseen), the panel, then a while later the 操作 button's hint, then the
  // board. What it leaves chosen is not compared: closing the panel lets go of it in the old one only.
  const now = async () => [await read(driver, 't => t.open()'), await read(driver, 't => t.active()'), await read(driver, 't => t.shown()')]
  await letter('a', 4); await press('actions-menu.button'); await move(away, 300)
  r.escapes = [await now()]
  for (const wait of [0, 0, 1200, 0, 0]) {
    if (wait) await driver.wait(wait); else await key('Escape')
    r.escapes.push(await now())
  }
  return r
}
