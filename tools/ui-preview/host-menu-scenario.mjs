import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { deflateSync, crc32 } from 'node:zlib'
import { measure } from './scenario.mjs'
import { centre, pointerSteps, still } from './steps.mjs'

// hiCanvas's own buttons in the row at the top left (#446), met the way a person meets them: where
// 设置, the board's name and 图片结果 stand after the main menu, how each looks at rest and under the
// pointer, its title and what it says it opens; Tab from the main menu along them; 设置 pressed (the
// dialog, where it opens, what has the keys), Esc, closed by its own button; the board's name pressed
// (the board menu below it, its rows, its look while open), Esc; 图片结果 pressed (the dialog with the
// board's one picture), 放入画板 (the picture on the board, where and how big, chosen). In both themes.
// The same steps run on the old interface, for the readings kept in host-menu-readings.json, and on
// the new editor, checked against them.

// A PNG of `w` by `h`, three bands of colour, made here.
function png(w, h) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), size = Buffer.alloc(4), sum = Buffer.alloc(4)
    size.writeUInt32BE(data.length); sum.writeUInt32BE(crc32(body))
    return Buffer.concat([size, body, sum])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(w, 0); header.writeUInt32BE(h, 4); header[8] = 8; header[9] = 2
  const bands = [[122, 167, 216], [244, 211, 94], [80, 160, 120]], rows = []
  for (let y = 0; y < h; y++) {
    const colour = bands[Math.floor(y * 3 / h)], line = Buffer.alloc(1 + w * 3)
    for (let x = 0; x < w; x++) line.set(colour, 1 + x * 3)
    rows.push(line)
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0))])
}

// The made-up board's one generated picture, put in its folder as a generation leaves one, and one
// made-up image model for the settings to list (once, as the two boards share the service's settings).
export async function hostMenuBoard(api, id) {
  if (!(await api('/api/image-models')).models.length) {
    await api('/api/image-models', 'POST', { name: 'Probe model', protocol: 'openai-images', baseUrl: 'http://127.0.0.1:9', model: 'probe' })
  }
  const folder = join(process.env.HICANVAS_CANVAS_DIR, 'conversations', id, 'assets')
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, `generated-${randomUUID()}.png`), png(640, 400))
}

// Runs in the page, given the parts' helpers (scenario.mjs): what the steps read.
const hostMenu = parts => {
  const { box, style, tile, ring } = parts
  const round = v => Math.round(v * 100) / 100
  const find = {
    menu: () => document.querySelector('[data-testid="main-menu.button"]'),
    settings: () => document.querySelector('[data-testid="hicanvas.settings-button"]'),
    board: () => document.querySelector('.hc-conversation-trigger'),
    results: () => document.querySelector('button[aria-label="本画板的图片结果"]'),
    undo: () => document.querySelector('[data-testid="quick-actions.undo"]'),
  }
  // A button as it shows: its box, tile and ring, its words, and each icon and word placed in it.
  const looks = name => {
    const e = find[name](), b = box(e)
    const placed = [...e.querySelectorAll('svg, span')].filter(part => part.getBoundingClientRect().width)
      .map(part => [part.tagName.toLowerCase(), part.textContent.trim(), ...box(part).map((v, i) => round(v - (i < 2 ? b[i] : 0)))])
    const words = e.querySelector('span')
    return { box: b, tile: tile(e), ring: ring(e), label: e.getAttribute('aria-label'), title: e.title, expanded: e.getAttribute('aria-expanded'),
      popup: e.getAttribute('aria-haspopup'), placed, ...style(e, ['color', 'cursor']),
      words: words && style(words, ['font-family', 'font-size', 'font-weight', 'line-height', 'color']) }
  }
  // Where the keys are: a button by its words or name, the board, or the page itself.
  const active = () => {
    const e = document.activeElement
    if (!e || e === document.body) return 'body'
    if (e.matches('[role="application"], .hicanvas-new-editor-canvas, .tl-container, .tl-canvas')) return 'board'
    return e.getAttribute('aria-label') || e.textContent.trim().slice(0, 24) || e.tagName
  }
  // The open dialog or board menu: its box and look, and what is in it, placed from its corner.
  const panel = () => {
    const e = [...document.querySelectorAll('.hc-model-dialog')].find(x => x.checkVisibility())
    if (!e) return null
    const b = box(e), layer = e.closest('.hc-settings-layer')
    const inside = [...e.querySelectorAll('h2, h3, p, button, li, img, a, input')].filter(x => x.getBoundingClientRect().width)
      .map(x => [x.tagName.toLowerCase(), x.textContent.trim().slice(0, 30), ...box(x).map((v, i) => round(v - (i < 2 ? b[i] : 0)))])
    return { box: b, layer: layer && style(layer, ['background-color']), inside,
      ...style(e, ['background-color', 'color', 'border-top-color', 'border-radius', 'box-shadow', 'padding', 'font-family', 'font-size']) }
  }
  // The board menu: its box and look, its rows placed from its corner (in whatever order the boards
  // come, which the made-up boards' times decide), the boards' names, which one is open, and whether
  // the keys are on the first row.
  const boardMenu = () => {
    const e = document.querySelector('.hc-board-popover')
    if (!e?.matches(':popover-open')) return null
    const b = box(e), from = x => box(x).map((v, i) => round(v - (i < 2 ? b[i] : 0))), rows = [...e.querySelectorAll('li')]
    return { box: b, rows: rows.map(li => [from(li), from(li.querySelector('.hc-board-open')), from(li.querySelector('.hc-board-more'))]),
      names: rows.map(li => li.querySelector('.hc-board-open').textContent.trim()).sort(), add: from(e.querySelector('.hc-conversation-add')),
      current: e.querySelector('.hc-board-current .hc-board-open')?.textContent.trim(),
      firstHasKeys: document.activeElement === e.querySelector('.hc-board-open'),
      ...style(e, ['background-color', 'color', 'border-top-color', 'border-radius', 'box-shadow', 'padding', 'font-family', 'font-size']) }
  }
  return { looks, active, panel, boardMenu, at: name => box(find[name]()), focus: name => { find[name]().focus(); return active() } }
}

async function readPage(driver, expression) {
  const answer = await driver.run(`(() => { try { const t = (${hostMenu})((${measure})()); return { value: (${expression})(t) } }
    catch (error) { return { error: String(error.stack) } } })()`)
  if (answer.error) throw new Error(`页面里读 ${expression} 出错：${answer.error}`)
  return answer.value
}

// The board as the service has it, once a picture is on it and chosen: the picture's place and size,
// and whether it is what is chosen (the selection is kept beside the board, ADR 0019).
const saved = `(async () => {
  const id = new URLSearchParams(location.search).get('conversation') || location.pathname.match(/\\/c\\/([^/]+)/)?.[1]
  const ask = path => fetch(path, { headers: { 'x-hicanvas-client': '1' } }).then(answer => answer.json())
  for (let tries = 0; tries < 50; tries++) {
    const store = (await ask('/api/canvas?conversation=' + id)).snapshot.store
    const picture = Object.values(store).find(record => record.typeName === 'shape' && record.type === 'image')
    const chosen = picture && (await ask('/api/selection?conversation=' + id)).selection?.selectedShapes?.map(shape => shape.id)
    if (chosen?.includes(picture.id)) {
      const asset = store[picture.props.assetId]
      return { at: [picture.x, picture.y].map(v => Math.round(v * 100) / 100), size: [picture.props.w, picture.props.h], chosen: chosen.length,
        asset: { w: asset.props.w, h: asset.props.h, mimeType: asset.props.mimeType, named: /^generated-[\\w-]+\\.png$/.test(asset.props.name) } }
    }
    await new Promise(done => setTimeout(done, 200))
  }
  return null
})()`

const away = [700, 60]

export async function readHostMenu(driver, { theme = 'light' } = {}) {
  const r = {}, read = expression => readPage(driver, expression)
  const { key, move, choose, start } = pointerSteps(driver, { key: 300 })
  const settle = async () => { await driver.wait(300); await still(driver) }
  const names = ['settings', 'board', 'results']
  await start(theme, [700, 300]); await move(away); await settle()

  // The row: the main menu, the three, then undo; each of the three at rest and under the pointer.
  r.row = { menu: await read("t => t.at('menu')"), undo: await read("t => t.at('undo')") }
  for (const name of names) {
    const rest = await read(`t => t.looks('${name}')`)
    await move(centre(rest.box)); await settle()
    r.row[name] = { rest, hovered: await read(`t => t.looks('${name}')`) }
    await move(away)
  }
  // Tab from the main menu along the row.
  r.tab = [await read("t => t.focus('menu')")]
  for (let i = 0; i < 4; i++) { await key('Tab'); r.tab.push(await read('t => t.active()')) }
  r.boardRing = (await read("t => t.focus('board')")) && (await read("t => t.looks('board')")).ring
  await driver.run('document.activeElement.blur()')

  // 设置: the dialog, Esc, its own close button.
  await choose(centre(await read("t => t.at('settings')"))); await move(away); await settle()
  r.settings = { panel: await read('t => t.panel()'), active: await read('t => t.active()') }
  await key('Escape'); await settle()
  r.settings.afterEsc = Boolean(await read('t => t.panel()'))
  const close = await driver.run(`(() => { const b = document.querySelector('[aria-label="关闭设置"]'); if (!b) return null
    const r = b.getBoundingClientRect(); return [r.x, r.y, r.width, r.height] })()`)
  if (close) { await choose(centre(close)); await move(away); await settle() }
  r.settings.closed = { open: Boolean(await read('t => t.panel()')), active: await read('t => t.active()') }

  // The board's name: the board menu below it, and how the name looks while it is open; Esc.
  await choose(centre(await read("t => t.at('board')"))); await move(away); await settle()
  r.board = { menu: await read('t => t.boardMenu()'), trigger: await read("t => t.looks('board')") }
  await key('Escape'); await settle()
  r.board.closed = { open: Boolean(await read('t => t.boardMenu()')), active: await read('t => t.active()'), trigger: await read("t => t.looks('board')") }

  // 图片结果: the dialog with the board's picture; 放入画板.
  await choose(centre(await read("t => t.at('results')"))); await move(away); await settle()
  await driver.run(`new Promise(done => { const wait = () => { const i = document.querySelector('.hc-image-results img')
    if (i?.complete && i.naturalWidth) done(); else setTimeout(wait, 50) }; wait() })`)
  r.results = { panel: await read('t => t.panel()'), active: await read('t => t.active()') }
  const put = await driver.run(`(() => { const b = [...document.querySelectorAll('.hc-image-results button')].find(b => b.textContent.trim() === '放入画板')
    const r = b.getBoundingClientRect(); return [r.x, r.y, r.width, r.height] })()`)
  await choose(centre(put)); await move(away); await settle()
  r.results.after = { open: Boolean(await read('t => t.panel()')), active: await read('t => t.active()'), board: await driver.run(saved) }
  return r
}
