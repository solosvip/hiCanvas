import { measure } from './scenario.mjs'

// The navigation at the bottom left and the button back to the content (#442), met the way a
// person meets them: at rest (where the panel is painted, and its rim), the zoom under the
// pointer with its hint, its menu by pointer and by keys, which of its rows are greyed, the
// minimap opened with its own zoom buttons and their hint below, the zoom
// changed by them, by a double click, by the menu and by Shift with - and = at the pointer, the
// board panned far away until the button back to the content shows, and that button taking the
// view back; the minimap button and then the whole panel across the window width where they go;
// the minimap left open, and closed, over a reload; in both themes, and how the words are drawn
// (smoothing, legibility) as well as where. The same steps run on the old interface, to take
// the readings kept in navigation-readings.json, and on the new editor, to check it against
// them; parts are found by the old app's test ids, which the new one keeps.

// Runs in the page, given the parts' helpers (scenario.mjs): what the steps read.
const navigation = parts => {
  const { box, style, tile, ring, icon, tooltip } = parts
  const round = v => Math.round(v * 10000) / 10000
  const find = id => [...document.querySelectorAll(`[data-testid="${id}"]`)].find(e => e.getBoundingClientRect().width) ?? null
  // An icon as its drawing, inline or painted through a mask (toolbar-scenario.mjs reads alike).
  const shape = e => {
    const i = e && e.querySelector('svg, .tlui-icon')
    if (!i) return null
    let svg = i
    if (i.tagName.toLowerCase() !== 'svg') {
      const address = getComputedStyle(i).maskImage.match(/url\("(.*)"\)/)?.[1]
      if (!address) return null
      svg = new DOMParser().parseFromString(decodeURIComponent(address.replace(/^data:image\/svg\+xml,/, '')), 'image/svg+xml').documentElement
    }
    return [...svg.children].map(c => [c.tagName.toLowerCase(), ...[...c.attributes].filter(a => !['class', 'key'].includes(a.name))
      .map(a => `${a.name}=${a.value}`).sort()].join(' '))
  }
  // How words are drawn: grey or coloured edges, and laid out for legibility or speed.
  const drawn = ['-webkit-font-smoothing', 'text-rendering']
  // The words on a button, placed from its corner.
  const words = e => {
    const t = [...e.querySelectorAll('span')].find(s => !s.children.length && s.textContent.trim() && s.getBoundingClientRect().width)
    const at = (b, from) => [round(b[0] - from[0]), round(b[1] - from[1]), b[2], b[3]]
    return t && { text: t.textContent.trim(), at: at(box(t), box(e)), ...style(t, ['font-size', 'font-weight', 'line-height', 'color', ...drawn]) }
  }
  const look = id => {
    const e = find(id)
    if (!e) return null
    const b = box(e), i = icon(e)
    return { box: b, tile: tile(e), ring: ring(e), ...style(e, ['color', 'background-color', 'border-radius', 'cursor']),
      label: e.getAttribute('aria-label'), pressed: e.getAttribute('aria-pressed'), tab: e.tabIndex,
      icon: i && { at: [round(i.box[0] - b[0]), round(i.box[1] - b[1]), i.box[2], i.box[3]], color: i.color }, shape: shape(e), words: words(e) }
  }
  // Where the panel is painted: its own background, or a layer under it, as the old one paints it,
  // with the rim each side is drawn with (the old one's is the board's colour, top and right).
  const rim = s => ['Top', 'Right', 'Bottom', 'Left']
    .map(side => parseFloat(s[`border${side}Width`]) ? `${s[`border${side}Width`]} ${s[`border${side}Color`]}` : '0')
  const painted = e => {
    const own = getComputedStyle(e), b = box(e)
    if (own.backgroundColor !== 'rgba(0, 0, 0, 0)') return { box: b, color: own.backgroundColor, radius: own.borderRadius, rim: rim(own) }
    for (const pseudo of ['::before', '::after']) {
      const s = getComputedStyle(e, pseudo)
      if (s.content === 'none' || s.content === 'normal' || s.opacity === '0' || s.backgroundColor === 'rgba(0, 0, 0, 0)') continue
      const [top, right, bottom, left] = ['top', 'right', 'bottom', 'left'].map(side => parseFloat(s[side]) || 0)
      return { box: [b[0] + left, b[1] + top, b[2] - left - right, b[3] - top - bottom].map(round), color: s.backgroundColor, radius: s.borderRadius,
        rim: rim(s) }
    }
    return null
  }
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
    const keys = row => [...row.querySelectorAll('kbd, .tlui-kbd')].filter(k => !k.querySelector('kbd')).map(k => k.textContent.trim()).join('') || null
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
  // The button back to the content, its top from the bottom of what is above it in the column at
  // the top left (the menu zone, #439), or from the window's top while nothing is.
  const back = () => {
    const e = find('helper-buttons.back-to-content'), seen = e && look('helper-buttons.back-to-content')
    if (!seen) return null
    const above = e.parentElement.previousElementSibling?.getBoundingClientRect().bottom ?? 0
    return { ...seen, box: [seen.box[0], round(seen.box[1] - above), seen.box[2], seen.box[3]] }
  }
  return { find, look, panel, buttons, minimap, menu, active, zoom, hint, back, box }
}

async function read(driver, expression) {
  const answer = await driver.run(`(() => { try { const t = (${navigation})((${measure})()); return { value: (${expression})(t) } }
    catch (error) { return { error: String(error.stack) } } })()`)
  if (answer.error) throw new Error(`页面里读 ${expression} 出错：${answer.error}`)
  return answer.value
}
const centre = b => [b[0] + b[2] / 2, b[1] + b[3] / 2]
const away = [1300, 300]
const keys = { ArrowDown: 40, ArrowUp: 38, Escape: 27, Enter: 13 }

export async function readNavigation(driver, { theme = 'light' } = {}) {
  const r = {}, move = async ([x, y], ms = 250) => { await driver.mouse('mouseMoved', x, y); await driver.wait(ms) }
  const at = async id => centre(await read(driver, `t => t.box(t.find(${JSON.stringify(id)}))`))
  const key = async (name, modifiers = 0) => driver.key(name, name, modifiers, { vk: keys[name] })
  const digit = async (k, modifiers) => driver.key(k, `Digit${k}`, modifiers, { vk: k.charCodeAt(0) })
  const farAway = async () => {
    await driver.click(...away)
    for (let i = 0; i < 6; i++) {
      await driver.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 900, y: 400, deltaX: 0, deltaY: 1500 }); await driver.wait(80)
    }
    await driver.wait(700)
  }
  const all = async () => ({ panel: await read(driver, 't => t.panel()'), buttons: await read(driver, 't => t.buttons()'),
    minimap: await read(driver, 't => t.minimap()'), zoom: await read(driver, 't => t.zoom()') })
  await driver.click(...away)
  if (theme === 'dark') { await driver.key('/', 'Slash', 4, { vk: 191 }); await driver.wait(600) }
  await move(away)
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
  // The zoom by its buttons, a double click on the percentage, and the menu.
  r.zooms = []
  for (const id of ['minimap.zoom-in', 'minimap.zoom-in', 'minimap.zoom-out', 'minimap.zoom-out', 'minimap.zoom-out']) {
    await driver.click(...await at(id)); await move(away, 700); r.zooms.push(await read(driver, 't => t.zoom()'))
  }
  const percent = await at('minimap.zoom-menu-button')
  await driver.mouse('mousePressed', ...percent, { clickCount: 1 }); await driver.mouse('mouseReleased', ...percent, { clickCount: 1 })
  await driver.mouse('mousePressed', ...percent, { clickCount: 2 }); await driver.mouse('mouseReleased', ...percent, { clickCount: 2 })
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
  const ready = `!window.__navigationReloading && Boolean(document.querySelector('[data-testid="minimap.zoom-menu-button"]'))`
  const reloaded = async () => {
    await driver.run('window.__navigationReloading = true; setTimeout(() => location.reload(), 0); true')
    for (let i = 0; i < 100 && !(await driver.run(ready).catch(() => false)); i++) await driver.wait(150)
    await driver.wait(800)
    return [await read(driver, 't => Boolean(t.minimap())'), await driver.run("localStorage.getItem('minimap')")]
  }
  r.remembered = [await reloaded()]
  await driver.click(...await at('minimap.toggle-button')); await move(away, 400)
  r.remembered.push(await reloaded())
  return r
}
