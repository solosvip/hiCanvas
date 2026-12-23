import { measure } from './scenario.mjs'
import { centre, pointerSteps, still } from './steps.mjs'

// The play bar under a film (#510), met the way a person meets it, on the three shapes
// readings-check.mjs lays out and what is added here through the board's HTML route as hiCanvas makes
// films: one that plays (a CSS animation of 3 s), one that cannot (no animation, no CowartFilm), one
// in a frame whose foot cuts its bar off, and a shape made after them lying over the first one's bar.
// Each bar where it is painted against its film, its colours and its parts; what shows through the
// frame; the play button under the pointer; played (the button, the keys, whether the film is chosen),
// played to its end; the keys on the bar then (a letter, Space) and Tab; a press on the progress and
// an arrow key; 静音 and what the film's record keeps, undone; the wheel and a right press on the bar;
// the bar while the film's words are edited and while it is locked. In both themes. The same steps
// run on the old interface, for the readings kept in film-bar-readings.json, and on the new editor,
// checked against them.

// Runs in the page, given the parts' helpers (scenario.mjs): what the steps read.
const filmBar = parts => {
  const { box, style, find } = parts
  const round = v => Math.round(v * 100) / 100
  const bars = () => [...document.querySelectorAll('.cowart-film-playback, [data-film-bar]')]
  // A film's bar by where its film starts on the board (the old one's lies an eighth of a pixel over).
  const bar = x => bars().find(e => Math.abs(box(e.previousElementSibling)[0] - x) < 1)
  // Where each film's bar is now, for a message when one is not found.
  const where = () => bars().map(e => [box(e.previousElementSibling), box(e)])
  const at = (e, from) => (b => [round(b[0] - from[0]), round(b[1] - from[1]), b[2], b[3]])(box(e))
  const kid = (k, from) => [k.tagName, k.getAttribute('aria-label'), k.title || null, k.disabled ?? null, k.textContent, at(k, from),
    style(k, ['color', 'background-color', 'opacity', 'cursor', 'font-family', 'font-size', 'line-height', 'font-variant-numeric', 'accent-color',
      'border-radius', 'max-width']),
    (i => i && [at(i, from), style(i, ['color', 'stroke-width'])])(k.querySelector('svg'))]
  const looks = x => {
    const e = bar(x), b = box(e)
    if (!e) return null
    const looked = style(e, ['background-color', 'border-top', 'border-radius', 'box-shadow', 'padding', 'gap', 'color'])
    return { at: at(e, box(e.previousElementSibling)), ...looked, kids: [...e.children].map(k => kid(k, b)) }
  }
  // Which of these heights down the bar it is the top of at its middle, as a press finds it.
  const hits = (x, downs) => {
    const e = bar(x), b = box(e)
    return downs.map(y => (t => t === e || e.contains(t))(document.elementFromPoint(b[0] + b[2] / 2, b[1] + y)))
  }
  const state = x => {
    const e = bar(x)
    if (!e) return null
    const [play, progress, time, mute] = e.children
    return { play: [play.getAttribute('aria-label'), play.disabled], progress: [round(Number(progress.value)), Number(progress.max), progress.disabled],
      time: time.textContent, mute: [mute.getAttribute('aria-label'), mute.getAttribute('aria-pressed'), mute.disabled] }
  }
  const control = (x, i) => box(bar(x).children[i])
  const active = () => (e => e && e !== document.body ? e.getAttribute('aria-label') ?? e.tagName : 'body')(document.activeElement)
  const ring = () => style(document.activeElement, ['outline-style', 'outline-color', 'outline-width', 'outline-offset'])
  const tool = () => [...document.querySelectorAll('[data-testid^="tools."][aria-pressed="true"]')].map(e => e.dataset.testid)
  // Whether anything is chosen, as the quick 删除 button says.
  const chosen = () => Boolean(find('quick-actions.delete') && !find('quick-actions.delete').disabled)
  const menu = () => Boolean(document.querySelector('[role="menu"]'))
  return { looks, hits, state, control, active, ring, tool, chosen, menu, find, box, where,
    hovered: (x, i) => style(bar(x).children[i], ['background-color']) }
}

async function readPage(driver, expression) {
  const answer = await driver.run(`(() => { try { const t = (${filmBar})((${measure})()); return { value: (${expression})(t) } }
    catch (error) { return { error: String(error.stack) } } })()`)
  if (answer.error) throw new Error(`页面里读 ${expression} 出错：${answer.error}`)
  return answer.value
}

// The films, from the left: the one in the frame, the one that plays, the one that cannot.
const framed = 120, plays = 700, cannot = 1150, away = [700, 120]
const animated = '<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#123}div{width:60px;height:60px;background:#f80;'
  + 'animation:m 3s linear both}@keyframes m{from{transform:translateX(0)}to{transform:translateX(300px)}}</style></head><body><div></div></body></html>'
const still3 = '<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#123}</style></head><body></body></html>'
const films = [[plays, 260, 400, 225, animated, 'film-plays.html'], [cannot, 260, 240, 135, still3, 'film-cannot.html'],
  [framed, 610, 400, 225, animated, 'film-framed.html']]

// What the board is given, through the page's own service with its revision: the frame, the films (the
// last one put into the frame), the shape over the first one's bar; the films' records read back.
const lay = driver => driver.run(`(async () => {
  const board = new URLSearchParams(location.search).get('conversation'), headers = { 'content-type': 'application/json', 'x-hicanvas-client': '1' }
  const send = async (path, body) => { const r = await fetch(path + '?conversation=' + board, { method: 'POST', headers, body: JSON.stringify(body) })
    const answer = await r.json(); if (!r.ok) throw new Error(path + ' ' + JSON.stringify(answer)); return answer }
  let at = (await (await fetch('/api/canvas?conversation=' + board, { headers })).json()).revision
  at = (await send('/api/canvas/operations', { expectedRevision: at, operations: [
    { type: 'create_shape', id: 'shape:probe-frame', shapeType: 'frame', x: 100, y: 600, props: { w: 460, h: 250, name: 'Frame' } }] })).revision
  const ids = []
  for (const [x, y, w, h, htmlContent, fileName] of ${JSON.stringify(films)}) {
    const made = await send('/api/canvas/html', { expectedRevision: at, htmlContent, fileName, x, y, displayWidth: w, displayHeight: h, avoidOverlap: false,
      shapeMeta: { cowartFilm: true, cowartFilmDuration: 3 } })
    at = made.revision; ids.push(made.shapeId)
  }
  at = (await send('/api/canvas/operations', { expectedRevision: at, operations: [
    { type: 'reparent_shapes', ids: [ids[2]], parentId: 'shape:probe-frame' },
    { type: 'create_shape', id: 'shape:probe-over', shapeType: 'geo', x: 880, y: 505, props: { w: 80, h: 60, fill: 'solid', color: 'green' } }] })).revision
  return ids
})()`)
// The film's sound as its record keeps it.
const kept = (driver, id) => driver.run(`(async () => { const board = new URLSearchParams(location.search).get('conversation')
  const { snapshot } = await (await fetch('/api/canvas?conversation=' + board, { headers: { 'x-hicanvas-client': '1' } })).json()
  return snapshot.store[${JSON.stringify(id)}]?.meta.cowartFilmMuted ?? null })()`)

export async function readFilmBar(driver, { theme = 'light' } = {}) {
  const r = {}, read = expression => readPage(driver, expression), steps = pointerSteps(driver, { choose: 300 })
  const settle = async (ms = 300) => { await driver.wait(ms); await still(driver) }
  const state = () => read(`t => t.state(${plays})`)
  const control = async i => centre(await read(`t => t.control(${plays}, ${i})`))
  const until = async (check, what, most = 8000) => {
    for (const end = Date.now() + most; Date.now() < end; await driver.wait(100)) if (await check()) return
    throw new Error(`等不到：${what} ${JSON.stringify(await state())} ${JSON.stringify(await read('t => t.where()'))}`)
  }
  await steps.start(theme, away); await still(driver)
  const [film] = await lay(driver)
  await until(async () => (await read(`t => t.state(${plays})`))?.play[1] === false, '能放的影片可以按播放')
  await until(async () => (await read(`t => t.looks(${cannot})`))?.kids.length === 5, '放不了的影片说出原因')
  await steps.move(away); await settle()
  r.looks = { plays: await read(`t => t.looks(${plays})`), cannot: await read(`t => t.looks(${cannot})`) }
  r.framed = await read(`t => t.hits(${framed}, [2, 6, 8, 20])`)
  r.under = await read(`t => t.hits(${plays}, [21])`)
  await steps.move(await control(0)); await settle(600)
  r.hovered = await read(`t => t.hovered(${plays}, 0)`)

  // Played, and played to its end; the keys on the bar then. While it plays the page never holds
  // still (the bar follows the film), so these steps wait a set time.
  // Its end is when the button is named as before it was pressed, in whichever 界面语言 (#545).
  const idle = (await state()).play[0]
  await driver.click(...await control(0)); await driver.wait(400)
  r.played = { state: (await state()).play, active: await read('t => t.active()'), chosen: await read('t => t.chosen()') }
  await until(async () => (await state()).progress[0] > 0, '影片走起来')
  await until(async () => (await state()).play[0] === idle, '放到头', 6000)
  await settle()
  r.ended = await state()
  await steps.letter('r'); await driver.wait(300)
  r.keys = { tool: await read('t => t.tool()') }
  await driver.key(' ', 'Space', 0, { vk: 32 }); await driver.wait(400)
  r.keys.space = (await state()).play
  await driver.key(' ', 'Space', 0, { vk: 32 }); await settle()
  r.keys.again = (await state()).play
  r.keys.ring = await read('t => t.ring()')
  r.tabs = []
  for (let i = 0; i < 2; i++) { await steps.key('Tab'); await settle(); r.tabs.push([await read('t => t.active()'), await read('t => t.ring()')]) }

  // A press in the progress's middle, an arrow key.
  await driver.click(...await control(1)); await settle()
  r.seeked = { state: await state(), active: await read('t => t.active()') }
  await steps.key('ArrowRight'); await settle()
  r.seeked.arrow = (await state()).progress
  r.seeked.ring = await read('t => t.ring()')

  // 静音, what the record keeps, undone from the board.
  await driver.click(...await control(3)); await settle(800)
  r.muted = { state: (await state()).mute, kept: await kept(driver, film) }
  await steps.choose(away); await steps.letter('z', 4); await settle(800)
  r.undone = { state: (await state()).mute, kept: await kept(driver, film) }

  // The wheel on the bar moves the view; a right press there opens the board's menu.
  const middle = await control(1), before = await read(`t => t.control(${plays}, 1)`)
  await steps.move(middle)
  await driver.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: middle[0], y: middle[1], deltaX: 0, deltaY: 120 }); await settle()
  r.wheel = (after => [after[0] - before[0], after[1] - before[1]])(await read(`t => t.control(${plays}, 1)`))
  await driver.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: middle[0], y: middle[1] - 120, deltaX: 0, deltaY: -120 }); await settle()
  await steps.rightClick(await control(0)); await settle()
  r.right = { menu: await read('t => t.menu()'), chosen: await read('t => t.chosen()') }
  await steps.key('Escape'); await settle()

  // While the film's words are edited, and locked.
  const body = [plays + 200, 360]
  await steps.choose(away); await steps.choose(body); await settle()
  const edit = await read('t => (e => e && t.box(e))(t.find("tool.cowart-html-draft-dom-edit"))')
  await driver.click(...centre(edit)); await settle(800)
  r.editing = [await state()]
  await driver.click(...centre(await read('t => t.box(t.find("tool.cowart-html-draft-dom-edit"))'))); await settle(800)
  r.editing.push(await state())
  await steps.choose(away); await steps.choose(body)
  await steps.letter('l', 8); await settle()
  r.locked = await state()
  return r
}

// What is left out of the comparison on purpose (readings-parts.mjs). The time and the reason show the
// board's cursor, as the old one's: the new board does not put its cursors on the canvas yet (#519), so
// for now it is the system's. A film that cannot play: the old one's says why, or,
// where its sound is set before it has learnt that (a race of its own), only that it is not ready;
// this one always says why: the words and the lines they take are left out (the unit test holds them).
// The progress is drawn by the bar, so it has no box of its own behind its track (#815). In the dark the
// bar turns dark, where the old one's stays white (as the dark 导出 menu, 阶段 5 决策页), its progress a
// quiet track; a button reached by Tab is ringed, where the old one's shows nothing, and is held to it;
// one pressed, and the progress, are not ringed at the keys that follow (#720); locked, the bar greys at
// once, where the old one's greys only once the board is opened again.
export function adjustFilmBar(reading, old, theme) {
  for (const tab of reading.tabs ?? []) if (tab[0] !== '影片进度') {
    tab[1] = !old && tab[1]?.['outline-style'] === 'none' ? '（Tab 走到的按钮没有焦点框）' : '（各自的焦点框，不比）'
  }
  for (const after of [reading.keys, reading.seeked]) if (after?.ring?.['outline-style'] === 'none') delete after.ring
  for (const look of Object.values(reading.looks ?? {})) for (const kid of look?.kids ?? []) if (kid[0] === 'SPAN') kid[6].cursor = '（画板的光标）'
  const cannot = reading.looks?.cannot, words = '（说明的字，不比）'
  if (cannot?.kids[4]) { cannot.at[3] = words; cannot.kids[0][2] = words; cannot.kids[4][4] = words; cannot.kids[4][5][3] = words }
  if (!old) return
  if (reading.locked) for (const part of ['play', 'progress', 'mute']) reading.locked[part][reading.locked[part].length - 1] = true
  for (const look of Object.values(reading.looks ?? {})) for (const kid of look.kids) if (kid[0] === 'INPUT') kid[6]['background-color'] = 'rgba(0, 0, 0, 0)'
  if (theme !== 'dark') return
  const dark = { 'background-color': 'rgb(32, 32, 37)', color: 'rgb(217, 217, 217)', 'border-top': '1px solid rgb(51, 51, 61)',
    'box-shadow': 'rgba(0, 0, 0, 0.5) 0px 3px 12px 0px' }
  for (const look of Object.values(reading.looks ?? {})) {
    Object.assign(look, dark)
    for (const kid of look.kids) {
      // The dark progress is greyed by opacity as the buttons; its words' colour is still the browser's.
      if (kid[0] === 'INPUT') Object.assign(kid[6], { color: kid[3] ? 'rgb(197, 197, 197)' : 'rgb(255, 255, 255)' }, kid[3] && { opacity: '0.4' })
      else kid[6].color = kid[6].color === 'rgb(189, 73, 46)' ? 'rgb(251, 146, 60)' : dark.color
      if (kid[7]) kid[7][1].color = dark.color
    }
  }
  if (reading.tabs?.[0]?.[0] === '影片进度') reading.tabs[0][1]['outline-color'] = 'rgb(255, 255, 255)'
  if (reading.hovered) reading.hovered['background-color'] = 'rgba(255, 255, 255, 0.05)'
}
