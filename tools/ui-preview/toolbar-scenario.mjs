import { measure } from './scenario.mjs'
import { appeared, centre, pointerSteps } from './steps.mjs'

// The bottom toolbar, met the way a person meets it (#438): at rest and under the pointer, its
// hints, every button's key in its name, 标注 and the tool lock, the panel of more tools by pointer
// and by keys, a tool picked there keeping the bar's last place, the number keys, the handle by
// keys and by dragging (back from an edge too), the bar across window widths, what the buttons
// make on the board, and which tools show the lock. The same steps run on the old interface, to take the readings
// kept in toolbar-readings.json, and on the new editor, to check the toolbar against them; both
// are read alike, the parts by role and test id, sizes in CSS pixels, icons as their drawing.

// Runs in the page, given the parts' helpers (scenario.mjs): what the steps read.
const toolbar = parts => {
  const { box, style, tile, ring, icon, tooltip, shape } = parts
  const round = v => Math.round(v * 10000) / 10000
  // The two apps name a few parts differently; the readings use one name.
  const names = { 'cowart.toolbar-drag-handle': 'handle', 'toolbar.handle': 'handle', 'tools.cowart-annotation': 'annotation' }
  const idOf = e => e.getAttribute('role') === 'separator' ? 'separator'
    : names[e.dataset.testid] ?? (e.dataset.testid || '?').replace(/^tools\.(more\.)?/, '')
  const find = name => [...document.querySelectorAll('[data-testid]')].find(e => idOf(e) === name && e.getBoundingClientRect().width)
  const shown = list => [...list].filter(e => e.getBoundingClientRect().width)
  const handle = () => find('handle')
  const bar = () => { let e = handle(); while (e && !e.contains(find('more-button'))) e = e.parentElement; return e }
  const items = () => shown(bar().querySelectorAll('button, [role="separator"]')).filter(e => !e.parentElement.closest('button'))
    .map(e => [idOf(e), ...box(e)])
  // A part as it shows: where, its tile, ring and icon, its colours, cursor and name.
  const look = name => {
    const e = find(name)
    if (!e) return null
    const b = box(e), i = icon(e), s = style(e, ['color', 'background-color', 'border-radius', 'cursor'])
    return { box: b, tile: tile(e), ring: ring(e), ...s, label: e.getAttribute('aria-label'), pressed: e.getAttribute('aria-pressed'), tab: e.tabIndex,
      icon: i && { at: [round(i.box[0] - b[0]), round(i.box[1] - b[1]), i.box[2], i.box[3]], color: i.color }, shape: shape(e) }
  }
  const words = () => {
    const e = find('annotation'), t = shown(e.querySelectorAll('span')).find(s => !s.children.length && s.textContent.trim())
    return t && { text: t.textContent.trim(), box: box(t), title: e.title, ...style(t, ['font-size', 'font-weight', 'line-height', 'color']) }
  }
  // Shadows as they paint: one of a clear colour paints nothing.
  const painted = value => value.split(/,(?![^(]*\))/).map(part => part.trim()).filter(part => !/rgba\(\d+, \d+, \d+, 0\)/.test(part)).join(', ')
  const surface = () => { let e = handle(); while (e && getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)') e = e.parentElement; return e }
  const looks = () => ({
    bar: { box: box(bar()), ...style(surface(), ['background-color', 'border-radius']), shadow: painted(getComputedStyle(surface()).boxShadow) },
    separators: shown(document.querySelectorAll('[role="separator"]')).map(e => ({ box: box(e), ...style(e, ['background-color', 'border-radius']) })),
  })
  const panel = () => {
    const e = document.querySelector('[role="dialog"]')
    if (!e) return null
    const tools = shown(e.querySelectorAll('button'))
    return { box: box(e), ...style(e, ['background-color', 'border-radius', 'box-shadow']), items: tools.map(t => [idOf(t), ...box(t)]),
      tabs: tools.map(t => t.tabIndex).join(' '), pressed: tools.filter(t => t.getAttribute('aria-pressed') === 'true').map(idOf) }
  }
  const active = () => document.activeElement?.dataset?.testid ? idOf(document.activeElement) : document.activeElement?.tagName.toLowerCase()
  const current = () => shown(bar().querySelectorAll('[aria-pressed="true"]')).map(idOf)
  const hint = name => { const e = find(name); return e && tooltip(e.dataset.testid) }
  const lock = () => find('tool-lock') ? { ...look('tool-lock'), label: undefined, tip: undefined } : null
  // The key each button shown names after its name (the names are each app's own words, #434).
  const keysNamed = () => shown(document.querySelectorAll('[data-testid^="tools."]'))
    .map(e => [idOf(e), e.getAttribute('aria-label')?.split(' — ')[1] ?? null])
  // Where Tab has put the focus, by test id, else its role or tag (not its words, which differ, #434),
  // a panel holding it by its role (#451); and whether a hint shows (#490).
  const stop = () => (e => e.getAttribute('role') === 'dialog' ? 'dialog'
    : e.dataset?.testid || e.getAttribute('role') || e.tagName.toLowerCase())(document.activeElement)
  const hinting = () => Boolean(document.querySelector('[role="tooltip"]'))
  return { find, items, look, words, looks, panel, active, current, hint, lock, shape, box, keysNamed, stop, hinting }
}

async function read(driver, expression) {
  const answer = await driver.run(`(() => { try { const t = (${toolbar})((${measure})()); return { value: (${expression})(t) } }
    catch (error) { return { error: String(error.stack) } } })()`)
  if (answer.error) throw new Error(`页面里读 ${expression} 出错：${answer.error}`)
  return answer.value
}
const away = [1300, 300]

export async function readToolbar(driver, { theme = 'light', stage }) {
  const r = {}, steps = pointerSteps(driver)
  const at = async name => centre(await appeared(driver, () => read(driver, `t => t.box(t.find(${JSON.stringify(name)}))`), `找不到 ${name}`))
  // The keys belong to the board: a click on an empty place, with the select tool, gives it the focus.
  await steps.start(theme, away)
  await toolbarStages[stage].walk(r, driver, { ...steps, at }, theme)
  return r
}

async function readBar(r, driver, { move, key, letter, at }, theme) {
  r.rest = { items: await read(driver, 't => t.items()'), ...await read(driver, 't => t.looks()'), words: await read(driver, 't => t.words()') }
  for (const name of ['handle', 'annotation', 'select', 'hand', 'more-button']) r.rest[name] = await read(driver, `t => t.look('${name}')`)
  if (theme === 'light') r.rest.icons = await read(driver, 't => t.items().map(([id]) => id === "separator" ? null : [id, t.shape(t.find(id))])')
  if (theme === 'light') r.rest.keysNamed = await read(driver, 't => t.keysNamed()')
  await move(await at('handle'), 300)
  r.handleHovered = await read(driver, "t => t.look('handle')")
  for (const name of theme === 'light' ? ['select', 'more-button', 'annotation'] : ['select']) {
    await move(await at(name), 900)
    r[`${name}Hint`] = await read(driver, `t => [t.hint('${name}'), t.look('${name}')]`)
  }
  await driver.click(...await at('annotation')); await move(away)
  r.annotation = {
    look: await read(driver, "t => t.look('annotation')"), words: await read(driver, 't => t.words()'), lock: await read(driver, 't => t.lock()'),
  }
  await move(await at('tool-lock'), 900)
  r.lockHovered = await read(driver, "t => [t.lock(), t.hint('tool-lock')]")
  await driver.click(...await at('tool-lock')); await move(away)
  r.locked = await read(driver, 't => t.lock()')
  await driver.click(...await at('select')); await move(away)
  r.selectAgain = await read(driver, 't => [t.current(), t.lock()]')

  await driver.click(...await at('more-button')); await driver.wait(400)
  r.open = {
    panel: await read(driver, 't => t.panel()'), more: await read(driver, "t => t.look('more-button')"), active: await read(driver, 't => t.active()'),
  }
  if (theme === 'dark') return
  r.open.keysNamed = await read(driver, 't => t.keysNamed()')
  await move(await at('note'), 900)
  r.open.hovered = await read(driver, "t => [t.look('note'), t.hint('note')]")
  r.open.keys = []
  for (const name of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'Tab']) { await key(name); r.open.keys.push(await read(driver, 't => t.active()')) }
  r.open.escapes = []
  for (let i = 0; i < 2; i++) { await key('Escape'); await driver.wait(200); r.open.escapes.push(await read(driver, 't => Boolean(t.panel())')) }
  if (await read(driver, 't => Boolean(t.panel())')) await key('Escape')
  await driver.click(...await at('more-button')); await driver.wait(400)
  await driver.click(...await at('star')); await move(away, 400)
  r.picked = { items: await read(driver, 't => t.items().map(([id]) => id)'), panel: await read(driver, 't => t.panel()'),
    current: await read(driver, 't => t.current()'), lock: await read(driver, 't => Boolean(t.lock())') }
  await letter('v')
  r.picked.back = await read(driver, 't => [t.items().map(([id]) => id), t.current()]')
  await driver.click(...await at('more-button')); await driver.wait(400)
  r.picked.listed = await read(driver, 't => t.panel()?.items.map(([id]) => id)')
  await key('Escape'); await key('Escape'); await driver.click(...away)
  r.numbers = []
  for (const k of ['3', '9', '0', '1', '2']) { await letter(k); r.numbers.push([k, await read(driver, 't => t.current()')]) }

  r.widths = []
  for (const width of [1000, 839, 697, 668, 667, 650]) {
    await driver.cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false }); await driver.wait(300)
    r.widths.push([width, await read(driver, 't => t.items()')])
  }
  await driver.cdp('Emulation.clearDeviceMetricsOverride', {}); await driver.wait(400)
}

async function readMoved(r, driver, { move, key, letter, at }) {
  // The handle by keys (after Tab, so the ring is the keyboard's), then dragged with a lock showing.
  await key('Tab')
  await read(driver, "t => t.find('handle').focus()"); await driver.wait(200)
  r.handleFocused = await read(driver, "t => t.look('handle')")
  await key('ArrowRight'); await key('ArrowUp', 8); await key('ArrowLeft', 1)
  r.handleMoved = await read(driver, "t => t.look('handle').box")
  await driver.click(...away); await letter('r')
  const grip = await at('handle')
  await move(grip); await driver.mouse('mousePressed', ...grip); await driver.wait(100)
  await driver.mouse('mouseMoved', grip[0] + 30, grip[1] - 20, { buttons: 1 }); await driver.wait(200)
  r.dragging = { handle: await read(driver, "t => t.look('handle')"), lock: await read(driver, 't => t.lock()?.box') }
  await driver.mouse('mouseMoved', grip[0] - 2000, grip[1] + 500, { buttons: 1 }); await driver.wait(200)
  r.draggedFar = await read(driver, 't => t.items()[0]')
  await driver.mouse('mouseMoved', grip[0] - 1970, grip[1] + 480, { buttons: 1 }); await driver.wait(200)
  r.draggedBack = await read(driver, 't => t.items()[0]')
  await driver.mouse('mouseReleased', grip[0] - 1970, grip[1] + 480); await driver.wait(200)
  r.released = await read(driver, "t => [t.items()[0], t.look('handle').cursor]")
  // What the buttons make on the board: an AI frame from a click, a rectangle where the one kept in
  // the bar's last place (since R) is dragged to, nothing from 标注 dragged (an annotation is an arrow).
  const made = () => read(driver, `() => ({ frames: document.querySelectorAll('[data-shape-type="frame"]').length,
    shapes: document.querySelectorAll('[data-shape-type="geo"]').length, arrows: document.querySelectorAll('[data-shape-type="arrow"]').length })`)
  const drag = async (from, path) => {
    await move(from); await driver.mouse('mousePressed', ...from); await driver.wait(100)
    for (const [x, y] of path) { await driver.mouse('mouseMoved', x, y, { buttons: 1 }); await driver.wait(120) }
    await driver.mouse('mouseReleased', ...path.at(-1)); await driver.wait(400)
  }
  await driver.click(...await at('ai-draft')); await move(away, 400)
  r.made = [await made()]
  const shape = await at('rectangle')
  await drag(shape, [[shape[0] + 10, shape[1] - 40], [700, 300], [700, 280]])
  r.made.push(await made())
  await letter('v'); await driver.click(...away)
  const annotation = await at('annotation')
  await drag(annotation, [[annotation[0] + 10, annotation[1] - 40], [500, 200], [500, 180]])
  r.made.push([await made(), await read(driver, 't => t.current()')])
  // Which tools show the lock, chosen by their keys from the board.
  await letter('v'); await driver.click(...away)
  r.lockFor = []
  for (const k of ['t', 'd', 'e', 'h', 'l', 'f', 'k', 'n', 'o', 'a', 'v']) {
    await letter(k); await driver.wait(150)
    r.lockFor.push([k, await read(driver, 't => [t.current(), Boolean(t.lock())]')])
  }
  // From the board with the pen in hand, Tab by Tab to the toolbar (#490): where each puts the focus,
  // and whether its hint shows at once and after the wait (ui-tooltip-delay); then an arrow along the
  // tools, its hint at once.
  // 选择 is clicked first: Tab enters the bar at the button last clicked in it, in both, and the
  // old bar forgets it when the window's width rebuilds it. The press is on bare board below the
  // new style panel, which shows under the select tool with nothing chosen (#435) and would take the
  // focus off the board.
  const board = [1300, 650]
  await driver.click(...await at('select')); await driver.click(...board); await letter('d'); await move(board)
  r.keyWalk = []
  for (let i = 0; i < 20 && !String(r.keyWalk.at(-1)?.[0]).startsWith('tools.'); i++) {
    await key('Tab'); await driver.wait(80)
    const [stop, soon] = await read(driver, 't => [t.stop(), t.hinting()]')
    await driver.wait(1000)
    r.keyWalk.push([stop, soon, await read(driver, 't => t.hinting()')])
  }
  await key('ArrowRight'); await driver.wait(80)
  r.keyWalk.push(['→', ...await read(driver, 't => [t.stop(), t.hinting()]')])
  r.narrow = await readNarrow(driver, { key, letter, at })
}

export const toolbarStages = {
  // In the light only: the old readings in the dark stop once the panel is open.
  moved: {
    seconds: 13, walk: readMoved, only: 'light',
    gives: ['handleFocused', 'handleMoved', 'dragging', 'draggedFar', 'draggedBack', 'released', 'made', 'lockFor', 'keyWalk', 'narrow'],
  },
  bar: {
    seconds: 5, walk: readBar,
    gives: ['rest', 'handleHovered', 'selectHint', 'more-buttonHint', 'annotationHint', 'annotation', 'lockHovered', 'locked', 'selectAgain', 'open',
      'picked', 'numbers', 'widths'],
  },
}

// In a narrow window (#451), read alike in both: the quick buttons' tab standing on the bar (its
// look, by the first part up from 撤销 with a colour), the bar's tools, the style panel's button on
// its card beside the bar and the colour square on it, the lock; what the button and 操作 open,
// above them; Tab's round through them; and what goes along when the bar is dragged.
const narrowParts = `t => {
  const up = (e, test) => { while (e && !test(e)) e = e.parentElement; return e }
  const filled = e => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)'
  // A border of no width is read without its colour, which nothing shows.
  const side = v => v.startsWith('0px ') ? '0px' : v
  const looks = e => e && { box: t.box(e), ...Object.fromEntries(['background-color', 'border-top', 'border-right', 'border-bottom', 'border-left',
    'border-radius', 'box-shadow'].map(k => [k, side(getComputedStyle(e).getPropertyValue(k))])) }
  const undo = t.find('quick-actions.undo'), card = t.find('mobile-styles.button'), tab = undo && up(undo, filled)
  const swatch = card && [...card.querySelectorAll('*')].find(filled), b = card && t.box(card), s = swatch && t.box(swatch)
  return { bar: t.looks().bar.box, items: t.items(), tab: looks(tab), lock: t.lock()?.box ?? null,
    tabItems: tab && [...tab.querySelectorAll('button')].filter(e => e.getBoundingClientRect().width).map(e => [e.dataset.testid, ...t.box(e)]),
    card: looks(card && up(card, filled)), button: card && { ...t.look('mobile-styles.button'), icon: undefined, shape: undefined, title: card.title },
    swatch: s && { at: [s[0] - b[0], s[1] - b[1], s[2], s[3]], color: getComputedStyle(swatch).backgroundColor } }
}`
// Where a panel opens from its button, to the whole pixel below: the new one's panels are put on
// whole pixels at 1× (the old one's are not), half a pixel right of the old one's beside a button
// on a half pixel; on a 2× screen both are where the old one is.
const opened = `(t, name) => {
  const b = t.box(t.find(name)), p = [...document.querySelectorAll('[data-radix-popper-content-wrapper]')].map(e => t.box(e.firstElementChild))
  return { at: p.map(r => [Math.floor(r[0] - b[0]), Math.floor(r[1] - b[1]), r[2], r[3]]), tile: t.look(name).tile, active: t.stop() }
}`
const kept = /^(main-menu|quick-actions|actions-menu|minimap|tool-lock|tools\.|mobile-styles|style\.|toolbar)/

async function readNarrow(driver, { key, letter, at }) {
  const n = {}, parts = () => read(driver, narrowParts)
  const size = async width => {
    await driver.cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false }); await driver.wait(400)
  }
  const board = width => [width - 30, 760]
  await size(700); await letter('v'); await driver.click(...board(700))
  n.w700 = await parts()
  await size(600); await driver.click(...board(600))
  n.w600 = await parts()
  await letter('d'); await driver.wait(200)
  n.pen = await parts()
  await driver.click(...await at('mobile-styles.button')); await driver.wait(400)
  n.styles = await read(driver, `t => (${opened})(t, 'mobile-styles.button')`)
  await key('Escape'); await driver.wait(300)
  n.styles.after = await read(driver, 't => t.stop()')
  await letter('v'); await driver.click(...board(600))
  await driver.click(...await at('actions-menu.button')); await driver.wait(400)
  n.actions = await read(driver, `t => (${opened})(t, 'actions-menu.button')`)
  await key('Escape'); await driver.wait(300)
  n.actions.after = await read(driver, 't => t.stop()')
  // Tab from the board with the pen, through what is shown, to the style panel's button.
  await driver.click(...board(600)); await letter('d')
  n.tabs = []
  for (let i = 0; i < 16 && n.tabs.at(-1) !== 'mobile-styles.button'; i++) {
    await key('Tab'); await driver.wait(80)
    const stop = await read(driver, 't => t.stop()')
    if (kept.test(stop)) n.tabs.push(stop)
  }
  await key('Escape'); await driver.click(...board(600))
  const handle = await at('handle')
  await driver.mouse('mouseMoved', ...handle); await driver.mouse('mousePressed', ...handle); await driver.wait(100)
  for (let i = 1; i <= 8; i++) { await driver.mouse('mouseMoved', handle[0] + i * 5, handle[1] - i * 10, { buttons: 1 }); await driver.wait(60) }
  await driver.mouse('mouseReleased', handle[0] + 40, handle[1] - 80); await driver.wait(400)
  n.dragged = await parts()
  return n
}
