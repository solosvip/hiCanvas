import { measure } from './scenario.mjs'
import { centre, pointerSteps, still } from './steps.mjs'
import { strokeProps } from '../renderer-preview/stroke-fixtures.js'

// What only the keys and a screen reader meet (#498), met the way a person meets them, on the three
// shapes readings-check.mjs lays out and one of each other kind below them (screenReaderBoard): from the
// board, Tab to 将焦点移至画布 (where it shows, its colours, its ring, whether anything covers it), the
// pointer over it, Shift+Tab back to the board and Tab on past it; Enter on it (the first object chosen,
// the keys back on the board) and the status region a screen reader hears (out of sight, what it says);
// Tab through every object, what is said for each; ⌥R (the same words said anew), Esc (nothing said),
// ⌥R with nothing chosen, ⌘A; far from everything, where 返回内容 shows, Tab to the button (above it) and
// Space on it; and on a board emptied, Enter on it. In both themes.
// The same steps run on the old interface, for the readings kept in screen-reader-readings.json, and on
// the new editor, checked against them.

// Runs in the page, given the parts' helpers (scenario.mjs): what the steps read.
const screenReader = parts => {
  const { box, style, tile, ring } = parts
  const skip = () => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '将焦点移至画布')
  const region = () => document.querySelector('[role="status"][aria-live="assertive"][aria-label="状态"]')
  const looks = () => {
    const b = skip(), at = box(b), [x, y] = [at[0] + at[2] / 2, at[1] + at[3] / 2]
    return { box: at, words: b.textContent, onTop: document.elementFromPoint(x, y)?.closest('button') === b, ring: ring(b), tile: tile(b),
      ...style(b, ['background-color', 'color', 'border-radius', 'font-size', 'font-weight', 'line-height', 'padding-left', 'padding-right', 'cursor']) }
  }
  // Where the focus is: the board, the page itself, the skip button or another by its test id.
  const active = () => {
    const e = document.activeElement
    if (!e || e === document.body) return 'body'
    if (e.matches('[role="application"], .hicanvas-new-editor-canvas')) return 'board'
    if (e === skip()) return 'skip'
    return e.dataset?.testid ?? e.getAttribute('aria-label') ?? e.tagName
  }
  // What the status region says, and whether it is the one marked before (`mark`) or made anew.
  const said = () => {
    const e = region()
    return e && { words: e.textContent, anew: !e.__screenReaderMark }
  }
  const mark = () => { const e = region(); if (e) e.__screenReaderMark = true; return Boolean(e) }
  // The region itself: how it is told to a screen reader, and where it is (out of sight).
  const regionLooks = () => {
    const e = region()
    return e && { role: e.getAttribute('role'), hidden: e.getAttribute('aria-hidden'), ...style(e, ['position', 'top', 'left']) }
  }
  const tool = () => [...document.querySelectorAll('[data-testid^="tools."][aria-pressed="true"]')].map(e => e.dataset.testid)
  // Whether 返回内容 shows (at the top left, where the button shows too).
  const back = () => Boolean(document.querySelector('[data-testid="helper-buttons.back-to-content"]')?.checkVisibility())
  return { looks, active, said, mark, regionLooks, tool, back, skip: () => box(skip()) }
}

async function readPage(driver, expression) {
  const answer = await driver.run(`(() => { try { const t = (${screenReader})((${measure})()); return { value: (${expression})(t) } }
    catch (error) { return { error: String(error.stack) } } })()`)
  if (answer.error) throw new Error(`页面里读 ${expression} 出错：${answer.error}`)
  return answer.value
}

// An empty spot of the board, above the shapes.
const away = [700, 60]
// The objects at the top of the board: the three shapes and screenReaderBoard's (a note, a frame, a text, an
// arrow, 18 geos, 6 more and a picture).
const objects = 3 + 4 + 18 + 6 + 1

// One of each other kind, in rows below the three shapes (made through the board's operations route,
// as readings-check.mjs makes the shapes): every other geo, a note, a named frame with a shape in it, two
// lines of text, an arrow with words, a drawing and a highlight, a bookmark with a title and one without,
// a group, an address nothing takes, and a picture with words for it. No page from outside: the check
// loads nothing from the network (a service's name is announcements.test.mjs's).
export async function screenReaderBoard(api, id, at) {
  const query = `?conversation=${id}`
  const written = answer => { if (!answer.revision) throw new Error(`读屏画板没建成：${JSON.stringify(answer)}`); return answer.revision }
  const write = async operations => { at = written(await api(`/api/canvas/operations${query}`, 'POST', { expectedRevision: at, operations })) }
  const store = async () => (await api(`/api/canvas${query}`)).snapshot.store
  const page = Object.values(await store()).find(record => record.typeName === 'page').id
  const doc = (...lines) => ({ type: 'doc', content: lines.map(text => ({ type: 'paragraph', content: [{ type: 'text', text }] })) })
  const shape = (name, shapeType, x, y, props = {}) => ({ type: 'create_shape', id: `shape:${name}`, shapeType, x, y, props })
  const put = (name, type, x, y, index, props) => ({ type: 'put', record: {
    id: `shape:${name}`, typeName: 'shape', type, x, y, rotation: 0, index, parentId: page, isLocked: false, opacity: 1, meta: {}, props } })
  const bookmark = (name, title, url, x, y, index) => [
    { type: 'put', record: { id: `asset:${name}`, typeName: 'asset', type: 'bookmark', meta: {},
      props: { src: url, title, description: '', image: '', favicon: '' } } },
    put(name, 'bookmark', x, y, index, { w: 300, h: 46, url, assetId: `asset:${name}` }),
  ]
  const geos = ['triangle', 'diamond', 'pentagon', 'hexagon', 'octagon', 'star', 'rhombus', 'rhombus-2', 'oval', 'trapezoid', 'arrow-right',
    'arrow-left', 'arrow-up', 'arrow-down', 'x-box', 'check-box', 'cloud', 'heart']
  await write([
    shape('note', 'note', 260, 650, { richText: doc('Gamma') }),
    shape('frame', 'frame', 520, 650, { w: 200, h: 140, name: 'Epsilon' }),
    { ...shape('inner', 'geo', 40, 40, { w: 60, h: 40 }), parentId: 'shape:frame' },
    shape('text', 'text', 800, 650, { richText: doc('First line', 'Second line') }),
    shape('arrow', 'arrow', 1050, 650, { start: { x: 0, y: 0 }, end: { x: 160, y: 60 }, richText: doc('Zeta') }),
    ...geos.map((geo, i) => shape(`g-${geo}`, 'geo', 60 + (i % 9) * 150, 900 + Math.floor(i / 9) * 140, { geo, w: 100, h: 80 })),
    put('draw', 'draw', 60, 1200, 'b10', strokeProps('draw')), put('highlight', 'highlight', 300, 1200, 'b11', strokeProps('highlight')),
    ...bookmark('titled', 'Theta', 'https://example.invalid/page', 560, 1200, 'b12'),
    shape('one', 'geo', 940, 1200, { w: 80, h: 60 }), shape('two', 'geo', 1060, 1200, { w: 80, h: 60, geo: 'ellipse' }),
    { type: 'group_shapes', ids: ['shape:one', 'shape:two'], groupId: 'shape:group' },
    shape('odd', 'embed', 60, 1400, { url: 'https://example.invalid/odd', w: 200, h: 120 }),
    ...bookmark('untitled', '', 'https://example.invalid/untitled', 700, 1400, 'b13'),
  ])
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="110"><rect width="160" height="110" fill="#9ab"/></svg>'
  await write([{ type: 'insert_image', args: { x: 1050, y: 1400, avoidOverlap: false },
    image: { src: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, name: 'probe-picture.svg', w: 160, h: 110, mimeType: 'image/svg+xml' } }])
  const picture = Object.values(await store()).find(record => record.typeName === 'shape' && record.type === 'image')
  await write([{ type: 'set_image_alt_text', id: picture.id, altText: 'Delta' }])
  return at
}

export async function readScreenReader(driver, { theme = 'light' } = {}) {
  const r = {}, read = expression => readPage(driver, expression)
  const { key, letter, move, start } = pointerSteps(driver, { key: 300, letter: 300 })
  const settle = async () => { await driver.wait(300); await still(driver) }
  // Enter and Space as the keyboard sends them, with the characters a button is pressed by.
  const press = async (name, code, vk, text) => {
    await driver.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, windowsVirtualKeyCode: vk, text, unmodifiedText: text })
    await driver.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode: vk }); await settle()
  }
  const enter = () => press('Enter', 'Enter', 13, '\r'), space = () => press(' ', 'Space', 32, ' ')
  const now = async () => ({ active: await read('t => t.active()'), said: await read('t => t.said()') })

  await start(theme, away); await settle()
  r.before = await now()
  await key('Tab'); r.focused = { active: await read('t => t.active()'), looks: await read('t => t.looks()') }
  await move(centre(await read('t => t.skip()'))); await settle()
  r.hovered = await read('t => t.looks()')
  await move(away); await settle()
  await key('Tab', 8); r.back = await read('t => t.active()')
  await key('Tab'); await key('Tab'); r.after = await read('t => t.active()')
  await key('Tab', 8); r.again = await read('t => t.active()')

  // Enter on it: the first object, and the keys back on the board; then Tab through them all.
  await enter()
  r.entered = { ...await now(), region: await read('t => t.regionLooks()') }
  r.through = []
  for (let i = 0; i < objects; i++) { await key('Tab'); r.through.push((await read('t => t.said()'))?.words) }
  await read('t => t.mark()'); await letter('r', 1)
  r.repeated = await now()
  await read('t => t.mark()'); await key('Escape')
  r.cleared = await now()
  await letter('r', 1)
  r.repeatedNone = { ...await now(), tool: await read('t => t.tool()') }
  await letter('a', 4)
  r.all = await now()
  await key('Escape')

  // Far from everything, where 返回内容 shows: the button above it; Space on it.
  for (let i = 0; i < 6; i++) {
    await driver.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 900, y: 400, deltaX: 0, deltaY: 1500 }); await driver.wait(80)
  }
  // The old one shows 返回内容 a moment after the board stops.
  await driver.wait(1500); await settle()
  r.far = { back: await read('t => t.back()') }
  await key('Tab')
  Object.assign(r.far, { active: await read('t => t.active()'), onTop: (await read('t => t.looks()')).onTop, still: await read('t => t.back()') })
  await space()
  r.spaced = await now()
  // Then, with nothing on the board, Enter on it.
  await letter('a', 4); await key('Backspace'); await key('Escape'); await settle()
  await read('t => t.mark()'); await key('Tab'); r.emptyTab = await read('t => t.active()')
  await enter()
  r.empty = await now()
  return r
}

// What is left out of the comparison on purpose (readings-parts.mjs), in the old one's readings: a group
// is said as its message key (tool.group), this one says 组合; and Enter on the button over an empty
// board leaves the focus on the page itself, this one gives it to the board (阶段 5 决策页).
export function adjustScreenReader(reading, old) {
  if (!old) return
  reading.through = reading.through?.map(words => words?.replace(/^tool\.group\b/, '组合'))
  if (reading.empty?.active === 'body') reading.empty.active = 'board'
}
