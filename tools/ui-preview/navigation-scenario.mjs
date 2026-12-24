import { measure } from './scenario.mjs'
import { appeared, centre, pointerSteps, reloaded } from './steps.mjs'

// The navigation at the bottom left and the button back to the content (#442), met the way a
// person meets them: at rest (where the panel is painted, and its rim), the zoom under the
// pointer with its hint, its menu by pointer and by keys, which of its rows are greyed, the
// minimap opened with its own zoom buttons and their hint below, the zoom
// changed by them, by a double click, by the menu and by Shift with - and = at the pointer, the
// board panned far away until the button back to the content shows, and that button taking the
// view back; the minimap button and then the whole panel across the window width where they go;
// the minimap left open, and closed, over a reload; then a stroke with a pen and the button out
// of the pen's mode (#550), with and without 返回内容 beside it; in both themes, and how the words
// are drawn (smoothing, legibility) as well as where. The same steps run on the old interface, to take
// the readings kept in navigation-readings.json, and on the new editor, to check it against
// them; parts are found by the old app's test ids, which the new one keeps.

// Runs in the page, given the parts' helpers (scenario.mjs): what the steps read.
const navigation = parts => {
  const { box, style, tooltip, find, look, painted, drawn } = parts
  const round = v => Math.round(v * 10000) / 10000
  const panel = () => {
    let e = find('minimap.zoom-menu-button')?.closest('[role="toolbar"]')
    while (e && e.parentElement && !painted(e)) e = e.parentElement
    return e && painted(e)
  }
  const buttons = () => [...(find('minimap.zoom-menu-button')?.closest('[role="toolbar"]')?.querySelectorAll('button') ?? [])]
    .filter(e => e.getBoundingClientRect().width).map(e => [e.dataset.testid, ...box(e)])
  const minimap = () => { const e = find('minimap.canvas'); return e && { box: box(e), label: Boolean(e.getAttribute('aria-label')), tab: e.tabIndex } }
  // The zoom menu: each row's test id, place, colour (greyed or not) and the keys it names.
  const menu = () => {
    const m = document.querySelector('[role="menu"]')
    if (!m) return null
    const keys = row => [...row.querySelectorAll('kbd')].filter(k => !k.querySelector('kbd')).map(k => k.textContent.trim()).join('') || null
    return { box: box(m), ...style(m, ['background-color', 'border-radius', 'box-shadow']),
      rows: [...m.querySelectorAll('[role="menuitem"]')].map(r => [r.dataset.testid, ...box(r), getComputedStyle(r).color, keys(r),
        Object.values(style(r, drawn)).join(' ')]) }
  }
  const active = () => document.activeElement?.dataset?.testid ?? document.activeElement?.tagName.toLowerCase()
  const zoom = () => find('minimap.zoom-menu-button')?.textContent.trim() ?? null
  const hint = id => {
    const seen = find(id) && tooltip(id), tip = seen && document.querySelector('[role="tooltip"]').parentElement
    return seen && { ...seen, ...style(tip, drawn) }
  }
  // A helper button, its top from the bottom of what is above the helpers in the column at the
  // top left (the menu zone, #439), or from the window's top while nothing is; the ones showing,
  // top to bottom.
  const helper = id => {
    const e = find(id), seen = e && look(id)
    if (!seen) return null
    const above = e.parentElement.previousElementSibling?.getBoundingClientRect().bottom ?? 0
    return { ...seen, box: [seen.box[0], round(seen.box[1] - above), seen.box[2], seen.box[3]] }
  }
  const back = () => helper('helper-buttons.back-to-content')
  const helpers = () => [...document.querySelectorAll('[data-testid^="helper-buttons."]')]
    .filter(e => e.getBoundingClientRect().width).map(e => e.dataset.testid)
  return { find, look, panel, buttons, minimap, menu, active, zoom, hint, back, helper, helpers, box }
}

async function read(driver, expression) {
  const answer = await driver.run(`(() => { try { const t = (${navigation})((${measure})()); return { value: (${expression})(t) } }
    catch (error) { return { error: String(error.stack) } } })()`)
  if (answer.error) throw new Error(`页面里读 ${expression} 出错：${answer.error}`)
  return answer.value
}
const away = [1300, 300]

// What the steps of every stage use.
function navigationSteps(driver) {
  const { move, key, letter: digit, start } = pointerSteps(driver)
  const at = async id => centre(await appeared(driver, () => read(driver, `t => t.box(t.find(${JSON.stringify(id)}))`), `找不到 ${id}`))
  const farAway = async () => {
    await driver.click(...away)
    for (let i = 0; i < 6; i++) {
      await driver.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 900, y: 400, deltaX: 0, deltaY: 1500 }); await driver.wait(80)
    }
    await driver.wait(700)
  }
  const all = async () => ({ panel: await read(driver, 't => t.panel()'), buttons: await read(driver, 't => t.buttons()'),
    minimap: await read(driver, 't => t.minimap()'), zoom: await read(driver, 't => t.zoom()') })
  // The minimap as the walk has it from the first stage on, without reading anything.
  const opened = async () => {
    if (await read(driver, 't => Boolean(t.minimap())')) return
    await driver.click(...await at('minimap.toggle-button')); await move(away, 600)
  }
  return { move, key, digit, start, at, farAway, all, opened }
}

// The stages (stages.mjs): each on a board of its own just opened, giving the readings it names.
export const navigationStages = {
  menu: { seconds: 8, walk: readMenu, gives: ['rest', 'zoomHovered', 'menu', 'toggleHint', 'open', 'zoomInHint'] },
  zoom: { seconds: 9, walk: readZooming, gives: ['zooms', 'fitted', 'shiftZoom'] },
  away: { seconds: 9, walk: readFarAway, gives: ['far', 'backHovered', 'returned', 'widths', 'remembered'] },
  pen: { seconds: 7, walk: readPen, gives: ['pen'] },
}

export async function readNavigation(driver, { theme = 'light', stage }) {
  const r = {}, s = navigationSteps(driver)
  await s.start(theme, away)
  await navigationStages[stage].walk(r, driver, s)
  return r
}

async function readMenu(r, driver, { move, key, at, all }) {
  r.rest = { ...await all(), zoomLook: await read(driver, "t => t.look('minimap.zoom-menu-button')"),
    toggle: await read(driver, "t => t.look('minimap.toggle-button')") }
  await move(await at('minimap.zoom-menu-button'), 900)
  r.zoomHovered = await read(driver, "t => [t.look('minimap.zoom-menu-button'), t.hint('minimap.zoom-menu-button')]")
  await driver.click(...await at('minimap.zoom-menu-button')); await driver.wait(400)
  r.menu = { menu: await read(driver, 't => t.menu()'), zoom: await read(driver, "t => t.look('minimap.zoom-menu-button')") }
  r.menu.keys = []
  for (const name of ['ArrowDown', 'ArrowDown']) { await key(name); r.menu.keys.push(await read(driver, 't => t.active()')) }
  await key('Escape'); await driver.wait(300)
  r.menu.escaped = [await read(driver, 't => Boolean(t.menu())'), await read(driver, 't => t.active()')]

  await move(await at('minimap.toggle-button'), 900)
  r.toggleHint = await read(driver, "t => t.hint('minimap.toggle-button')")
  await driver.click(...await at('minimap.toggle-button')); await move(away, 600)
  r.open = { ...await all(), toggle: await read(driver, "t => t.look('minimap.toggle-button')"),
    zoomIn: await read(driver, "t => t.look('minimap.zoom-in')"), zoomOut: await read(driver, "t => t.look('minimap.zoom-out')") }
  // With room below it, a hint opens there, over the minimap.
  await move(await at('minimap.zoom-in'), 900)
  r.zoomInHint = await read(driver, "t => t.hint('minimap.zoom-in')")
  await move(away, 400)
}

async function readZooming(r, driver, { move, key, digit, at, opened }) {
  await opened()
  // The zoom by its buttons, a double click on the percentage, and the menu.
  r.zooms = []
  for (const id of ['minimap.zoom-in', 'minimap.zoom-in', 'minimap.zoom-out', 'minimap.zoom-out', 'minimap.zoom-out']) {
    await driver.click(...await at(id)); await move(away, 700); r.zooms.push(await read(driver, 't => t.zoom()'))
  }
  const percent = await at('minimap.zoom-menu-button')
  await driver.doubleClick(...percent)
  await driver.wait(700)
  r.zooms.push([await read(driver, 't => t.zoom()'), await read(driver, 't => Boolean(t.menu())')])
  if (await read(driver, 't => Boolean(t.menu())')) await key('Escape')
  await driver.click(...away); await digit('1', 8); await driver.wait(800)
  r.zooms.push(await read(driver, 't => t.zoom()'))
  await driver.click(...await at('minimap.zoom-menu-button')); await driver.wait(400)
  r.fitted = await read(driver, 't => t.menu()?.rows.map(([id, , , , , color]) => [id, color])')
  await key('Escape'); await driver.wait(200)
  await digit('0', 8); await driver.wait(800)
  // Shift with - and = zoom about the pointer: with Shift a keyboard sends _ and + for them.
  await move([1000, 300])
  r.shiftZoom = []
  for (const [name, code, vk] of [['_', 'Minus', 189], ['+', 'Equal', 187]]) {
    await driver.key(name, code, 8, { vk }); await driver.wait(800); r.shiftZoom.push([name, await read(driver, 't => t.zoom()')])
  }
  await digit('0', 8); await driver.wait(800)
}

async function readFarAway(r, driver, { move, at, farAway, opened }) {
  await opened()
  // Far away from the content, then back to it.
  await farAway()
  r.far = { back: await read(driver, 't => t.back()'), minimap: await read(driver, 't => t.minimap()') }
  if (r.far.back) {
    await move(await at('helper-buttons.back-to-content'), 900)
    r.backHovered = await read(driver, "t => [t.back(), t.hint('helper-buttons.back-to-content')]")
    await driver.click(...await at('helper-buttons.back-to-content')); await move(away, 1200)
    r.returned = [await read(driver, 't => Boolean(t.back())'), await read(driver, 't => t.zoom()')]
  }
  // The minimap button goes where the window is 840 wide or less, the whole panel at 580.
  r.widths = []
  for (const width of [841, 840, 581, 580]) {
    await driver.cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false }); await driver.wait(400)
    r.widths.push([width, await read(driver, 't => t.buttons()'), await read(driver, 't => Boolean(t.minimap())')])
  }
  await driver.cdp('Emulation.clearDeviceMetricsOverride', {}); await driver.wait(400)
  // The minimap, left open since it was opened above, and then closed, over a reload of the page.
  const remembered = async () => {
    await reloaded(driver, `document.querySelector('[data-testid="minimap.zoom-menu-button"]')`)
    return [await read(driver, 't => Boolean(t.minimap())'), await driver.run("localStorage.getItem('minimap')")]
  }
  r.remembered = [await remembered()]
  await driver.click(...await at('minimap.toggle-button')); await move(away, 400)
  r.remembered.push(await remembered())
}

async function readPen(r, driver, { move, digit, at, farAway }) {
  // Drawn with a pen (#550, H28): 退出手写笔模式 shows in the column at the top left and a mouse
  // no longer draws; with the board far away it is above 返回内容; pressed, it goes and a mouse
  // draws again. How many strokes each draws is read in one place, before and after it.
  const drawn = () => driver.run(`document.querySelectorAll('[data-shape-type="draw"]').length`)
  const points = from => Array.from({ length: 13 }, (_, i) => [from[0] + 25 * i, from[1] + (i % 2) * 6]).concat([[from[0] + 300, from[1]]])
  // A pen in WebKit is made in the page (#622): Playwright's WebKit has no pen. It has the mouse's
  // pointer id, as a real pen's events in WebKit do; whether a real tablet reaches the system's WebKit
  // as a pen is seen in the real shell (#623).
  const pen = async from => {
    const path = points(from)
    for (const [i, [x, y]] of path.entries()) {
      const type = i === 0 ? 'pointerdown' : i === path.length - 1 ? 'pointerup' : 'pointermove'
      await driver.run(`document.elementFromPoint(${x}, ${y}).dispatchEvent(new PointerEvent('${type}', { pointerId: 1, pointerType: 'pen',
        isPrimary: true, pressure: ${type === 'pointerup' ? 0 : 0.5}, button: ${type === 'pointermove' ? -1 : 0},
        buttons: ${type === 'pointerup' ? 0 : 1}, clientX: ${x}, clientY: ${y}, bubbles: true, cancelable: true, composed: true }));void 0`)
    }
  }
  const stroke = async (from, pointerType) => {
    const before = await drawn()
    const held = { buttons: 1, force: 0.5, pointerType }
    if (pointerType === 'pen' && driver.engine === 'webkit') await pen(from)
    else {
      const [first, ...rest] = points(from), last = rest.pop()
      await driver.mouse('mouseMoved', ...first, { pointerType })
      await driver.mouse('mousePressed', ...first, held)
      for (const point of rest) await driver.mouse('mouseMoved', ...point, held)
      await driver.mouse('mouseReleased', ...last, { pointerType })
    }
    await driver.wait(600)
    return (await drawn()) - before
  }
  const exit = 'helper-buttons.exit-pen-mode'
  await digit('d')
  r.pen = { drew: await stroke([300, 600], 'pen') }
  r.pen.shown = [await read(driver, 't => t.helpers()'), await read(driver, `t => t.helper('${exit}')`)]
  r.pen.mouseDrew = await stroke([300, 680], 'mouse')
  await farAway()
  r.pen.far = await read(driver, 't => t.helpers().map(id => [id, t.helper(id).box])')
  await move(await at(exit), 900)
  r.pen.hovered = await read(driver, `t => [t.helper('${exit}'), t.hint('${exit}')]`)
  await driver.click(...await at(exit))
  await move(away, 600)
  r.pen.exited = [await read(driver, 't => t.helpers()'), await stroke([300, 600], 'mouse')]
}
