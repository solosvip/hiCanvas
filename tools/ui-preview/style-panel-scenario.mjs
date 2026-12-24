import { menuSteps } from './main-menu-scenario.mjs'
import { measure } from './scenario.mjs'
import { appeared, centre, pointerSteps, still } from './steps.mjs'

// The style panel at the top right (#441), met the way a person meets it: which tools show it (the
// pen, the highlighter, the frame, text, the note, the rectangle, the line, the arrow) and which do
// not (select, hand, eraser); for each
// that does, where it is painted, its separators and every control in it by its test id: where it
// lies, on or not, its tile, colour and icon, and the opacity slider's track, range and thumb. Under
// the pen: a colour and a fill under the pointer, then pressed, a size and a dash pressed, where the
// keys are then; the slider moved by its keys and by a press on its track; the menu of more fills
// opened, read and one of them chosen. Under the note: a font and an alignment pressed, the picker
// of the vertical alignment opened, read and one chosen; under text, its greyed button under the
// pointer. Each picker of the last section opened, read and one chosen: the rectangle's shapes, the
// arrow's path and its two ends, the line's kind. An AI frame's part (below). With 增强辅助功能模式
// on, the rectangle's panel, its headings and the rings round the choices in use. In both themes.
// The same steps run on the old interface, to
// take the readings kept in style-panel-readings.json, and on the new editor, to check it against
// them; parts are found by the old app's test ids, which the new one keeps. The words (names read
// out) are each interface's own (#434), so they are not read.

// Runs in the page, given the parts' helpers (scenario.mjs): what the steps read.
const stylePanel = parts => {
  const { box, style, find, look, painted, shape } = parts
  const round = v => Math.round(v * 10000) / 10000
  // The separators across it that show: from its top, how thick, in what colour.
  const lines = p => {
    const top = box(p)[1], found = []
    for (const e of p.querySelectorAll('*')) {
      const s = getComputedStyle(e), r = box(e)
      if (!r[2] || !r[3]) continue
      for (const [side, y] of [['top', r[1]], ['bottom', r[1] + r[3]]]) {
        const width = parseFloat(s.getPropertyValue(`border-${side}-width`))
        if (width && s.getPropertyValue(`border-${side}-style`) !== 'none') {
          found.push([round((side === 'top' ? y : y - width) - top), width, s.getPropertyValue(`border-${side}-color`)])
        }
      }
    }
    return found.sort((a, b) => a[0] - b[0])
  }
  // A control as it shows, placed from `from`'s corner: on or not, greyed or not, its tile, its
  // colour (a swatch's is its colour), where its icon lies and in what colour, and its drawing.
  const control = (e, from) => {
    const l = look(e.dataset.testid), b = box(from)
    return [e.dataset.testid, [round(l.box[0] - b[0]), round(l.box[1] - b[1]), l.box[2], l.box[3]],
      e.getAttribute('aria-checked') ?? e.getAttribute('aria-expanded') ?? '', e.matches(':disabled, [data-disabled]') ? 0 : 1,
      l.tile, l.color, l.icon, l.shape]
  }
  const controls = p => [...p.querySelectorAll('button[data-testid]')].filter(e => e.getBoundingClientRect().width).map(e => control(e, p))
  // The opacity slider: its track, the range filled, the thumb, placed from the panel, and its value.
  const slider = p => {
    const s = p.querySelector('[data-testid="style.opacity"]'), thumb = s?.querySelector('[role="slider"]')
    if (!s || !thumb) return null
    const b = box(p), at = e => { const r = box(e); return [round(r[0] - b[0]), round(r[1] - b[1]), r[2], r[3]] }
    const track = s.firstElementChild, range = track?.firstElementChild
    // A border by its width and style: the colour one with no width would have is only the text's.
    const looks = ['background-color', 'border-radius', 'border-width', 'border-style', 'box-shadow']
    // The line along the whole track, drawn after it.
    const after = getComputedStyle(track, '::after')
    const line = after.content === 'none' ? null : Object.fromEntries(['top', 'height', 'left', 'right', 'border-radius', 'background-color']
      .map(name => [name, after.getPropertyValue(name)]))
    return { box: at(s), value: thumb.getAttribute('aria-valuenow'), tab: thumb.tabIndex,
      track: { box: at(track), ...style(track, looks), line }, range: range && { box: at(range), ...style(range, looks) },
      thumb: { box: at(thumb), ...style(thumb, [...looks, 'cursor']) } }
  }
  const panel = () => {
    const p = find('style.panel')
    if (!p) return null
    return { box: box(p), ...style(p, ['background-color', 'border-radius', 'box-shadow', 'padding']), painted: painted(p),
      lines: lines(p), controls: controls(p), slider: slider(p) }
  }
  // Which controls are on, by test id.
  const on = () => [...(find('style.panel')?.querySelectorAll('[aria-checked="true"]') ?? [])].map(e => e.dataset.testid)
  // The menu a picker opened (more fills, by default), placed from it, and what is in it.
  const more = (id = 'style.fill-extra') => {
    const trigger = find(id), m = document.querySelector('[role="dialog"]')
    if (!trigger || !m || !m.getBoundingClientRect().width) return null
    const t = box(trigger), b = box(m)
    return { at: [round(b[0] - t[0]), round(b[1] - t[1])], width: b[2], height: b[3],
      ...style(m, ['background-color', 'border-radius', 'box-shadow', 'padding']), controls: controls(m) }
  }
  const active = () => document.activeElement?.dataset?.testid ?? document.activeElement?.getAttribute('role') ?? 'body'
  // The AI frame's part (#441, C05), placed from the panel: its line and inset, its two headings,
  // the two size fields with their letters, the proportion lock and the seven proportions, each as it
  // looks. Found by what it holds, as the old one has no test ids there: the fields are its inputs,
  // the lock the button after the first, the proportions the other buttons.
  const ai = () => {
    const p = find('style.panel'), s = p?.querySelector('[data-testid="style.ai"], .cowart-ai-image-style-panel')
    if (!s || !s.getBoundingClientRect().width) return null
    const b = box(p), place = e => { const r = box(e); return [round(r[0] - b[0]), round(r[1] - b[1]), r[2], r[3]] }
    const part = (e, names) => e && { box: place(e), ...style(e, names) }
    const block = ['background-color', 'border-top-width', 'border-top-color', 'border-radius', 'box-shadow', 'color', 'cursor']
    const words = ['color', 'font-size', 'font-weight', 'line-height', 'font-variant-numeric']
    const inputs = [...s.querySelectorAll('input')], lock = inputs[0]?.closest('label')?.nextElementSibling
    const icon = e => { const i = e.querySelector('svg, .ui-icon'); return i && { ...part(i, ['color']), shape: shape(e) } }
    return {
      box: place(s), width: b[2], ...style(s, ['border-top-width', 'border-top-color', 'padding']),
      headings: [...s.children].map(c => ({ ...part(c.firstElementChild, words), text: c.firstElementChild.textContent.trim() })),
      fields: inputs.map(input => ({
        field: part(input.closest('label'), block), letter: { ...part(input.previousElementSibling, words), text: input.previousElementSibling.textContent },
        input: { ...part(input, words), value: input.value },
      })),
      lock: lock && { ...part(lock, block), pressed: lock.getAttribute('aria-pressed'), icon: icon(lock) },
      presets: [...s.querySelectorAll('button')].filter(e => e !== lock).map(e => ({
        ...part(e, [...block, 'border-left-color', 'text-align']), pressed: e.getAttribute('aria-pressed'),
        mark: part(e.firstElementChild, ['border-top-width', 'border-top-color', 'border-radius']),
        label: { ...part(e.lastElementChild, words), text: e.lastElementChild.textContent },
      })),
    }
  }
  // Where a part of the AI frame's is, to be pressed: a field (0, 1), the lock or a proportion.
  const aiAt = which => {
    const s = find('style.panel')?.querySelector('[data-testid="style.ai"], .cowart-ai-image-style-panel'), inputs = [...(s?.querySelectorAll('input') ?? [])]
    const lock = inputs[0]?.closest('label')?.nextElementSibling
    const e = typeof which === 'number' ? inputs[which] : which === 'lock' ? lock
      : [...(s?.querySelectorAll('button') ?? [])].find(button => button !== lock && button.textContent.trim() === which)
    return e ? box(e) : null
  }
  // 增强辅助功能模式 (H25): the panel's headings but the AI frame's, placed from it, as they look; and
  // each choice in use with its ring.
  const headings = () => {
    const p = find('style.panel')
    if (!p) return null
    const b = box(p), words = ['color', 'font-size', 'font-weight', 'line-height', 'padding', 'margin']
    return [...p.querySelectorAll('h3')].filter(e => !e.closest('[data-testid="style.ai"], .cowart-ai-image-style-panel')).map(e => {
      const r = box(e)
      return { box: [round(r[0] - b[0]), round(r[1] - b[1]), r[2], r[3]], text: e.textContent.trim(), ...style(e, words) }
    })
  }
  const rings = () => [...(find('style.panel')?.querySelectorAll('[aria-checked="true"]') ?? [])].map(e => {
    const drawn = parts.ring(e)
    return { id: e.dataset.testid, ...drawn ? { outline: drawn.outline, 'outline-offset': drawn.offset, 'border-radius': drawn.radius }
      : style(e, ['outline', 'outline-offset', 'border-radius']) }
  })
  return { panel, on, more, active, find, look, box, ai, aiAt, headings, rings, tooltip: parts.tooltip }
}

async function readPage(driver, expression) {
  const answer = await driver.run(`(() => { try { const t = (${stylePanel})((${measure})()); return { value: (${expression})(t) } }
    catch (error) { return { error: String(error.stack) } } })()`)
  if (answer.error) throw new Error(`页面里读 ${expression} 出错：${answer.error}`)
  return answer.value
}

// On the synthetic board (readings-check.mjs): a rectangle, a blue one and an ellipse, all left of
// the panel; the pointer rests away from both.
const away = [700, 760]
// Empty board at the far left, clear of the shapes and of the AI frame however it is sized.
const clear = [120, 400]
// Inside the first rectangle (shape:a).
const rectangle = [340, 275]
// The tools by their keys, as a person picks them: shift for the highlighter.
// (The AI image's key makes a frame at once, chosen, whose size the panel then offers; that is read
// on its own.)
// The arrow has no key: it is picked from the toolbar's more panel.
const tools = [['draw', 'd', 0], ['highlight', 'd', 8], ['frame', 'f', 0], ['text', 't', 0], ['note', 'n', 0], ['rectangle', 'r', 0], ['line', 'l', 0],
  ['arrow'], ['select', 'v', 0], ['hand', 'h', 0], ['eraser', 'e', 0]]

export async function readStylePanel(driver, { theme = 'light', stage }) {
  const r = {}, read = expression => readPage(driver, expression)
  const steps = pointerSteps(driver, { key: 0, letter: 0, choose: 0 })
  const settled = step => async (...args) => { await step(...args); await still(driver) }
  const letter = settled(steps.letter), key = settled(steps.key), choose = settled(steps.choose)
  // A control that never came: the failure says what the page was like then (#733).
  const missing = async error => {
    const seen = await driver.run(`[[...document.querySelectorAll('[data-testid^="tools."][aria-pressed="true"]')].map(e => e.dataset.testid),
      document.activeElement?.outerHTML.slice(0, 120), document.querySelectorAll('[role="dialog"]').length,
      Boolean(document.querySelector('[data-testid="style.panel"]'))]`)
    throw new Error(`${error.message}；这时按着的工具、焦点、开着的弹窗数、样式面板在不在：${JSON.stringify(seen)}`)
  }
  const at = async id => centre(await appeared(driver, () => read(`t => t.box(t.find(${JSON.stringify(id)}))`), `找不到 ${id}`).catch(missing))
  // A control under the pointer for its hover, read once its look has settled, and whether a hint
  // shows after the pointer has rested there (a hint comes after a timer).
  const hovered = async id => {
    await steps.move(await at(id), 900)
    await still(driver)
    return [await read(`t => t.look(${JSON.stringify(id)}).tile`), await read(`t => t.tooltip(${JSON.stringify(id)})`)]
  }
  const press = async id => {
    await choose(await at(id))
    return [await read('t => t.on()'), await read('t => t.active()')]
  }
  const arrow = async () => { await choose(await at('tools.more-button')); await choose(await at('tools.more.arrow')) }
  // Styles chosen as an earlier stage leaves them, not read: under the pen, then under the note.
  const styled = async ({ note } = {}) => {
    await letter('d')
    for (const id of ['style.color.blue', 'style.size.l', 'style.dash.dashed', 'style.fill-extra']) await choose(await at(id))
    await choose(centre(await read(patternFill)))
    await key('Escape'); await choose(away)
    if (!note) return
    await letter('n')
    for (const id of ['style.font.sans', 'style.align.start', 'style.verticalAlign', 'style.verticalAlign.start']) await choose(await at(id))
    await key('Escape'); await choose(away)
  }
  await steps.start(theme, away)
  await still(driver)
  await stylePanelStages[stage].walk(r, { driver, read, steps, letter, key, choose, at, hovered, press, arrow, styled })
  return r
}
const patternFill = `t => t.box([...document.querySelectorAll('[role="dialog"] [data-testid]')].find(e => /pattern/.test(e.dataset.testid)))`

async function readTools(r, { driver, read, steps, letter, key, choose, at, hovered, press, arrow }) {
  r.tools = {}
  for (const [tool, k, modifiers] of tools) {
    if (k) await letter(k, modifiers)
    else await arrow()
    await steps.move(away)
    await still(driver)
    r.tools[tool] = await read('t => t.panel()')
  }

  // Under the pen: hovered, pressed, the keys after.
  await letter('d')
  r.hover = { swatch: await hovered('style.color.blue'), fill: await hovered('style.fill.semi') }
  r.pressed = { color: await press('style.color.blue'), size: await press('style.size.l'), dash: await press('style.dash.dashed') }
  r.fill = await press('style.fill.solid')
  await steps.move(away)
  await still(driver)
  r.after = await read('t => t.panel()')

  // The slider: a press on its thumb and its keys, then a press on its track.
  const thumb = await read(`t => t.box(t.find('style.opacity').querySelector('[role="slider"]'))`)
  await choose(centre(thumb))
  r.slider = []
  for (const name of ['ArrowLeft', 'ArrowLeft', 'Home', 'ArrowRight', 'End']) {
    await key(name)
    r.slider.push([name, await read(`t => { const s = t.panel().slider; return [s.value, s.range?.box, s.thumb.box] }`)])
  }
  const track = await read(`t => t.box(t.find('style.opacity'))`)
  await choose([track[0] + track[2] * 0.3, track[1] + track[3] / 2])
  r.slider.push(['track', await read('t => t.panel().slider'), await read('t => t.active()')])
  await choose([track[0] + track[2] - 2, track[1] + track[3] / 2])

  // More fills: opened, read, one chosen.
  await choose(await at('style.fill-extra'))
  await steps.move(away)
  await still(driver)
  r.more = [await read('t => t.more()'), await read('t => t.active()'), await read(`t => t.look('style.fill-extra').tile`)]
  const pattern = await read(patternFill)
  if (pattern) {
    await choose(centre(pattern))
    r.more.push(await read('t => t.more()'), await read('t => t.on()'), await read(`t => t.look('style.fill-extra')`))
  }
}

async function readNoteAndPickers(r, { driver, read, steps, letter, choose, at, hovered, press, arrow, styled }) {
  await styled()
  // Under the note: a font and an alignment pressed; the vertical alignment's picker opened, read,
  // and the top chosen.
  await letter('n')
  r.note = { font: await press('style.font.sans'), align: await press('style.align.start') }
  await choose(await at('style.verticalAlign'))
  await steps.move(away)
  await still(driver)
  r.note.vertical = [await read(`t => t.more('style.verticalAlign')`), await read('t => t.active()'), await read(`t => t.look('style.verticalAlign').tile`)]
  const top = await read(`t => t.box([...document.querySelectorAll('[role="dialog"] [data-testid]')].find(e => /\.start$/.test(e.dataset.testid)))`)
  if (top) {
    await choose(centre(top))
    r.note.vertical.push(await read(`t => t.more('style.verticalAlign')`), await read('t => t.on()'), await read(`t => t.look('style.verticalAlign')`))
  }
  await steps.move(away)
  await still(driver)
  r.note.after = await read('t => t.panel()')
  // Under text: its greyed button for the vertical alignment, under the pointer.
  await letter('t')
  r.text = await hovered('vertical-align')
  await steps.move(away)
  await letter('v')

  // The last section's pickers: each opened and read, then one chosen and the button read again.
  const pick = async (id, choice) => {
    await choose(await at(id))
    await steps.move(away)
    await still(driver)
    const read1 = [await read(`t => t.more(${JSON.stringify(id)})`), await read('t => t.active()'), await read(`t => t.look(${JSON.stringify(id)}).tile`)]
    await choose(await at(`${id}.${choice}`))
    await steps.move(away)
    await still(driver)
    return [...read1, await read(`t => t.more(${JSON.stringify(id)})`), await read(`t => t.look(${JSON.stringify(id)})`)]
  }
  await letter('r')
  r.pickers = { geo: await pick('style.geo', 'star') }
  r.pickers.geoAfter = await read('t => t.panel()')
  await arrow()
  r.pickers.kind = await pick('style.arrow-kind', 'elbow')
  r.pickers.start = await pick('style.arrowheadStart', 'triangle')
  r.pickers.end = await pick('style.arrowheadEnd', 'dot')
  r.pickers.arrowAfter = await read('t => t.panel()')
  await letter('l')
  r.pickers.spline = await pick('style.spline', 'cubic')
  r.pickers.lineAfter = await read('t => t.panel()')
}

async function readChosen(r, { driver, read, steps, letter, key, choose, press, styled }) {
  await styled({ note: true })
  // The rectangle chosen, then the pen (#435): no panel under the select tool, the pen's under the
  // pen; a colour pressed there changes the pen and leaves the rectangle as it is (read from the
  // board); the pen's blue put back.
  await choose(rectangle)
  r.chosen = { select: await read(`t => Boolean(t.find('style.panel'))`) }
  await letter('d')
  await steps.move(away)
  await still(driver)
  r.chosen.pen = await read('t => t.panel()')
  r.chosen.pressed = await press('style.color.red')
  r.chosen.rectangle = await driver.run(`fetch('/api/canvas?conversation=' + new URLSearchParams(location.search).get('conversation'),
    { headers: { 'x-hicanvas-client': '1' } }).then(reply => reply.json()).then(board => board.snapshot.store['shape:a'].props.color)`)
  await press('style.color.blue')
  await key('Escape')
  await letter('v')

  // An AI frame, made in the middle by its key and chosen (#441, C05): its part at rest, the lock
  // and a proportion under the pointer, a field pressed and left by Esc, the lock pressed, a
  // proportion chosen. The panel shows only under another tool (#435), so there the rectangle is
  // taken. What is typed is not read: the old one's fields take it but never change the frame as
  // typed (功能清单 C05).
  await choose(away)
  await letter('a')
  r.ai = { select: await read(`t => Boolean(t.find('style.panel'))`) }
  await letter('r')
  await steps.move(away)
  await still(driver)
  const aiAt = async which => centre(await appeared(driver, () => read(`t => t.aiAt(${JSON.stringify(which)})`), `找不到 AI 框的 ${which}`))
  const aiNow = async () => { await steps.move(away); await still(driver); return read('t => t.ai()') }
  r.ai.rest = await read('t => t.ai()')
  await steps.move(await aiAt('lock'), 400); await still(driver)
  r.ai.lockHover = await read('t => t.ai().lock')
  await steps.move(await aiAt('3:2'), 400); await still(driver)
  r.ai.presetHover = await read('t => t.ai().presets[1]')
  // Whether the keys still go to a field (where they go once out of it differs, and the board's
  // keys take them in both).
  const typing = () => read(`t => document.activeElement?.tagName === 'INPUT'`)
  await choose(await aiAt(0))
  r.ai.focused = [await read('t => t.ai().fields'), await typing()]
  await key('Escape')
  r.ai.escaped = [await read('t => t.ai().fields'), await typing()]
  await choose(await aiAt('lock'))
  r.ai.locked = (await aiNow()).lock
  await choose(await aiAt('16:9'))
  r.ai.chosen = await aiNow()
  await choose(await aiAt('lock'))
  await key('Escape')
  await letter('v')

  // 增强辅助功能模式 (H25), turned on from 偏好 > 辅助功能 (its third row): under the rectangle tool,
  // the panel, its headings and the rings round the choices in use; then off again.
  const menus = menuSteps(driver)
  const enhanced = async () => {
    await menus.through(['preferences-button', 'help menu accessibility-button'], { keepOpen: true })
    await menus.click(menus.centre(await menus.read(`t => t.box([...t.menus().at(-1).querySelectorAll('[role^="menuitem"]')][2])`)))
    await menus.closeMenu()
  }
  await enhanced()
  // Nothing chosen: the AI frame is left behind, wide across the middle, so the board is pressed at
  // its far left.
  await letter('v')
  await key('Escape')
  await choose(clear)
  await letter('r')
  await steps.move(away)
  await still(driver)
  r.enhanced = { panel: await read('t => t.panel()'), headings: await read('t => t.headings()'), rings: await read('t => t.rings()') }
  await enhanced()
  await letter('v')
}

export const stylePanelStages = {
  tools: { seconds: 8, walk: readTools, gives: ['tools', 'hover', 'pressed', 'fill', 'after', 'slider', 'more'] },
  note: { seconds: 13, walk: readNoteAndPickers, gives: ['note', 'text', 'pickers'] },
  chosen: { seconds: 12, walk: readChosen, gives: ['chosen', 'ai', 'enhanced'] },
}
