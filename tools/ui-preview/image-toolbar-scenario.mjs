import { measure } from './scenario.mjs'
import { centre, over, pointerSteps, still, underPointer, undone } from './steps.mjs'
import { menuSteps } from './main-menu-scenario.mjs'

// The toolbar over a chosen image (#443), met the way a person meets it, on the board
// readings-check.mjs lays out with pictures (two below the three shapes, each with a file of its
// own): nothing chosen, no toolbar; the picture chosen, where the toolbar is painted and placed over
// it, its buttons as they look, the hint over each; cropping, its zoom slider (by its keys, dragged
// and undone), the proportions' menu
// opened and read, one chosen by the pointer and one by the keys (it stays open), Esc closing it,
// 确定, and Esc out of cropping; the description written, its field and 确定, Enter keeping
// it and Esc leaving it as it was; where the toolbar goes as the view moves the picture to the
// window's edges and out of it, and while the picture is dragged; what 下载原图 hands the window
// (the address and the name; nothing is saved) and the file chooser 替换 opens (caught before it
// opens); the right-click menu on it and its 下载原图 (#506); a locked picture. In both themes. The
// same steps run on the old interface, to take the readings kept in image-toolbar-readings.json, and
// on the new editor, to check it against them; parts are found by the old app's test ids, which the
// new one keeps.

// Runs in the page, given the parts' helpers (scenario.mjs): what the steps read.
const imageToolbar = parts => {
  const { box, style, find, look, painted, tooltip } = parts
  const round = v => Math.round(v * 10000) / 10000
  const ids = ['tool.image-replace', 'tool.image-crop', 'tool.image-download', 'tool.image-alt-text', 'tool.image-aspect-ratio',
    'tool.image-crop-confirm', 'media-toolbar.alt-text-input', 'tool.media-alt-text-confirm',
    'tool.video-replace', 'tool.video-download', 'tool.video-alt-text', 'tool.cowart-html-draft-dom-edit']
  // The painted surface the toolbar's parts lie on (a page's or film's: its 导出, named by the page, or
  // while its words are edited 完成编辑).
  const surface = () => {
    const part = ids.map(find).find(Boolean) ?? document.querySelector('[data-testid^="tool.cowart-export-"]')
    let e = part?.parentElement
    while (e && e !== document.body && !painted(e)) e = e.parentElement
    return e && e !== document.body ? e : null
  }
  const from = (e, b) => { const r = box(e); return [round(r[0] - b[0]), round(r[1] - b[1]), r[2], r[3]] }
  // What lies on it, in order, each by its test id or its role, placed from its corner.
  const items = s => [...s.querySelectorAll('button, input, [role="slider"], [role="separator"]')]
    .filter(e => e.getBoundingClientRect().width).map(e => [e.dataset.testid || e.getAttribute('role') || e.tagName.toLowerCase(), ...from(e, box(s))])
  const bar = () => {
    const s = surface()
    if (!s) return null
    const p = painted(s)
    return { box: p.box, color: p.color, radius: p.radius, rim: p.rim, ...style(s, ['box-shadow', 'padding']), items: items(s) }
  }
  // 替代文本's 文: where its middle is in the button, and how it is written.
  const mark = e => {
    const m = e.querySelector('.ui-image-alt-mark')
    if (!m) return null
    const r = box(m), b = box(e), written = getComputedStyle(m)
    return { middle: [round(r[0] + r[2] / 2 - b[0]), round(r[1] + r[3] / 2 - b[1])], text: m.textContent,
      font: [written.fontFamily, written.fontSize, written.fontWeight, written.color, written.webkitFontSmoothing, written.textRendering] }
  }
  // Its buttons as they look.
  const looks = () => {
    const s = surface()
    return s ? [...s.querySelectorAll('button[data-testid]')].filter(e => e.getBoundingClientRect().width).map(e => {
      const { box: b, words, icon, ...rest } = look(e.dataset.testid), alt = e.dataset.testid === 'tool.image-alt-text'
      return [e.dataset.testid, { ...rest, icon: alt ? null : icon, mark: alt ? mark(e) : null, disabled: e.disabled }]
    }) : null
  }
  // The crop's zoom slider: the box it lies in, it, its track, the range filled, the line along the
  // track and the thumb, placed from the toolbar, and its value.
  const slider = () => {
    const s = surface(), root = s?.querySelector('[data-testid="tool.image-zoom"]'), thumb = root?.querySelector('[role="slider"]')
    if (!thumb) return null
    const b = box(s), track = root.firstElementChild, range = track?.firstElementChild
    const looks = ['background-color', 'border-radius', 'border-width', 'border-style', 'box-shadow']
    const after = getComputedStyle(track, '::after')
    const line = Object.fromEntries(['content', 'top', 'height', 'left', 'right', 'border-radius', 'background-color']
      .map(name => [name, after.getPropertyValue(name)]))
    return { box: from(root.parentElement, b), slider: from(root, b), value: thumb.getAttribute('aria-valuenow'), min: thumb.getAttribute('aria-valuemin'),
      max: thumb.getAttribute('aria-valuemax'), track: { box: from(track, b), ...style(track, [...looks, 'cursor']), line },
      range: range && { box: from(range, b), ...style(range, looks) }, thumb: { box: from(thumb, b), ...style(thumb, [...looks, 'cursor']) } }
  }
  // The proportions' menu over its button: whether its middle is the button's (or how far from it),
  // how far its bottom is from the button's top, its height and look, and each row: ticked or not,
  // where the focus is, its place and its tick's (only where one is drawn) and words' left edges
  // (the words and so the menu's width are each one's own); and its button's tile while it is open.
  const menu = () => {
    const m = document.querySelector('[role="menu"]'), t = find('tool.image-aspect-ratio')
    if (!m || !t) return null
    const b = box(m), tb = box(t)
    const rows = [...m.querySelectorAll('[role^="menuitem"]')].map(e => {
      const r = box(e), tick = [...e.querySelectorAll('svg, .ui-icon')].find(x => x.tagName === 'svg' || getComputedStyle(x).maskImage !== 'none')
      const words = [...e.querySelectorAll('span')].find(x => !x.children.length && x.textContent.trim())
      return [e.getAttribute('aria-checked'), document.activeElement === e, round(r[0] - b[0]), round(r[1] - b[1]), r[3],
        tick ? box(tick).map((v, i) => i < 2 ? round(v - r[i]) : v) : null, words ? round(box(words)[0] - r[0]) : null]
    })
    const middle = b[0] + b[2] / 2 - tb[0] - tb[2] / 2
    return { middle: Math.abs(middle) < 1 ? 'centred' : round(middle), above: round(tb[1] - b[1] - b[3]), height: b[3], button: look(t.dataset.testid).tile,
      ...style(m, ['background-color', 'border-radius', 'box-shadow', 'padding']), rows }
  }
  // The description's field: its place, look and what is written in it.
  const field = () => {
    const e = find('media-toolbar.alt-text-input'), s = surface()
    if (!e || !s) return null
    return { box: from(e, box(s)), value: e.value, placeholder: e.placeholder ? 1 : 0, focused: document.activeElement === e,
      ...style(e, ['background-color', 'color', 'font-size', 'font-weight', 'line-height', 'padding', 'border-radius', 'border-width', 'outline-style',
        '-webkit-font-smoothing', 'text-rendering']) }
  }
  // The picture (or the video) read (the wider one, its name kept from the first read on), where it is drawn.
  const imageBox = () => {
    const pictures = [...document.querySelectorAll('[data-shape-type="image"], [data-shape-type="video"]')], name = e => e.dataset.shapeId || e.id
    window.__photo ??= name(pictures.reduce((a, b) => b.getBoundingClientRect().width > a.getBoundingClientRect().width ? b : a))
    const e = pictures.find(x => name(x) === window.__photo)
    const part = e && [e, ...e.querySelectorAll('*')].find(x => x.getBoundingClientRect().width)
    return part ? box(part) : null
  }
  // The picture as drawn inside its frame (the crop's zoom blows it up there), where it is.
  const inside = () => {
    imageBox()
    const e = [...document.querySelectorAll('[data-shape-type="image"]')].find(x => (x.dataset.shapeId || x.id) === window.__photo)
    const drawn = e && [...e.querySelectorAll('img')].find(x => x.getBoundingClientRect().width)
    return drawn ? box(drawn) : null
  }
  // Where the toolbar stands for the picture: centred over it, a gap above it, or kept from an
  // edge of the window (how far from it); none while it is not there.
  const placed = () => {
    const s = surface(), i = imageBox()
    if (!s || !i) return null
    const b = painted(s).box, dx = b[0] + b[2] / 2 - (i[0] + i[2] / 2), gap = i[1] - b[1] - b[3]
    return { x: Math.abs(dx) < 1 ? 'centred' : dx > 0 ? ['left', b[0]] : ['right', round(innerWidth - b[0] - b[2])],
      y: gap >= 0 && Math.abs(gap - 8) < 1 ? 'above' : ['top', b[1]] }
  }
  // What a press hands the window, caught and kept: a link followed (its address's start and the name
  // to save under), a window opened, a file chooser opened (its kind, what it lists, one or many).
  const catchHandOffs = () => {
    window.__handed = []
    HTMLAnchorElement.prototype.click = function () { window.__handed.push(['link', this.href.slice(0, 22), this.download]) }
    HTMLInputElement.prototype.click = function () { window.__handed.push(['chooser', this.type, this.accept, this.multiple]) }
    window.open = address => { window.__handed.push(['window', String(address).slice(0, 22)]); return null }
    return true
  }
  const handed = () => window.__handed
  // Where the keys go: a part by its test id, the board, or nothing (the page).
  const active = () => {
    const e = document.activeElement
    if (e?.matches('[role="application"], .hicanvas-new-editor-canvas')) return 'board'
    return e?.dataset?.testid ?? e?.getAttribute('role') ?? e?.tagName.toLowerCase()
  }
  const shown = () => Boolean(surface())
  return { bar, looks, slider, menu, field, active, shown, find, box, tooltip, imageBox, inside, placed, catchHandOffs, handed }
}

export async function readToolbarPage(driver, expression) {
  const answer = await driver.run(`(() => { try { const t = (${imageToolbar})((${measure})()); return { value: (${expression})(t) } }
    catch (error) { return { error: String(error.stack) } } })()`)
  if (answer.error) throw new Error(`页面里读 ${expression} 出错：${answer.error}`)
  return answer.value
}

// The right-click menu on a picture or video (#506), as both toolbars' readings take it: opened there,
// the menu as the main menu's readings read it (main-menu-scenario.mjs), then 下载原图 chosen and what
// it hands the window.
export async function readMediaMenu(driver, point) {
  const read = expression => readToolbarPage(driver, expression)
  await read('t => t.catchHandOffs()')
  await pointerSteps(driver).rightClick(point); await still(driver)
  const menu = await menuSteps(driver).read(`t => t.menu(null, ${JSON.stringify(point)})`)
  const row = await read(`t => (e => e && t.box(e))(t.find('context-menu.download-original'))`)
  if (row) {
    await driver.mouse('mouseMoved', ...centre(row)); await driver.click(...centre(row)); await driver.wait(800); await still(driver)
  } else await pointerSteps(driver).key('Escape')
  return { menu, handed: await read('t => t.handed()'), open: await read(`t => Boolean(document.querySelector('[role="menu"]'))`) }
}

// The steps both toolbars' readings take: `read` what the page says, keys and presses waited on until
// the page is still, a part's middle found by its test id (waited for a while: the old toolbar comes a
// moment after the choice) and pressed.
export function toolbarSteps(driver) {
  const read = expression => readToolbarPage(driver, expression)
  const steps = pointerSteps(driver, { key: 0, letter: 0, choose: 0 })
  const settled = step => async (...args) => { await step(...args); await still(driver) }
  const at = async id => {
    for (let tries = 0; tries < 20; tries++) {
      const found = await read(`t => (e => e && t.box(e))(t.find(${JSON.stringify(id)}))`)
      if (found) return centre(found)
      await driver.wait(150)
    }
    throw new Error(`没找到 ${id}：${JSON.stringify(await read('t => [t.bar(), t.imageBox(), t.active()]'))}`)
  }
  const press = async id => { await driver.click(...await at(id)); await still(driver) }
  return { read, steps, key: settled(steps.key), choose: settled(steps.choose), at, press }
}

// The two pictures' middles (readings-check.mjs lays them out), and empty board above them.
const photo = [920, 710], other = [1240, 682], away = [700, 120]
const annotations = ['tool.cowart-annotation-edit', 'tool.cowart-annotation-html']
const buttons = ['tool.image-replace', 'tool.image-crop', 'tool.image-download', 'tool.image-alt-text', ...annotations]

export async function readImageToolbar(driver, { theme = 'light', stage }) {
  const r = {}, s = toolbarSteps(driver)
  await s.steps.start(theme, away); await still(driver)
  await imageToolbarStages[stage].walk(r, driver, s)
  return r
}

async function readCropping(r, driver, { read, steps, key, choose, at, press }) {
  r.none = await read('t => t.bar()')
  await choose(photo)
  r.chosen = { bar: await read('t => t.bar()'), looks: await read('t => t.looks()') }
  // The picture's box from where it first was (the old board lies an eighth of a pixel over).
  const start = await read('t => t.imageBox()'), picture = async () => (i => [i[0] - start[0], i[1] - start[1], i[2], i[3]])(await read('t => t.imageBox()'))
  r.hints = {}
  for (const id of buttons) {
    await steps.move(await at(id), 1100)
    r.hints[id] = await read(`t => t.tooltip(${JSON.stringify(id)})`)
  }
  await steps.move(away)
  await still(driver)
  // Cropping: the toolbar, its slider and the proportions' menu, one chosen, then 确定.
  await press('tool.image-crop')
  r.crop = { bar: await read('t => t.bar()'), looks: await read('t => t.looks()'), slider: await read('t => t.slider()') }
  r.crop.active = await read('t => t.active()')
  // The zoom by its keys (a step either way, ten with Page Up and Down, to the ends with End and
  // Home), then its thumb dragged to the track's middle, held, let go and undone at once: the value
  // and the picture inside the frame after each, its middle from where it was as cropping started to
  // the pixel (each board lays it on the 64th of a pixel from where it stands, the old one an eighth
  // over) and its size to a tenth of one. The old one lets the first change after cropping starts go
  // by (each one counts here), so a step up and Home go first.
  const whole = await read('t => t.inside()'), middle = (i, n) => i[n] + i[n + 2] / 2
  const zoomed = async () => {
    const value = await read('t => t.slider()?.value'), drawn = await read('t => t.inside()')
    return [value == null ? null : Math.round(value * 100) / 100, drawn && [
      Math.round(middle(drawn, 0) - middle(whole, 0)), Math.round(middle(drawn, 1) - middle(whole, 1)),
      Math.round(drawn[2] * 10) / 10, Math.round(drawn[3] * 10) / 10]]
  }
  await key('ArrowUp'); await key('Home')
  r.crop.keys = []
  for (const name of ['ArrowUp', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'PageUp', 'PageDown', 'End', 'Home']) {
    await key(name)
    r.crop.keys.push([name, ...await zoomed()])
  }
  const thumb = centre(await read(`t => t.box(document.querySelector('[data-testid="tool.image-zoom"] [role="slider"]'))`))
  const track = await read(`t => t.box(document.querySelector('[data-testid="tool.image-zoom"]').firstElementChild)`)
  await driver.mouse('mouseMoved', ...thumb); await driver.mouse('mousePressed', ...thumb)
  for (let step = 1; step <= 5; step++) {
    await driver.mouse('mouseMoved', track[0] + step * track[2] / 10, thumb[1], { buttons: 1 }); await driver.wait(50)
  }
  await still(driver)
  r.crop.held = [...await zoomed(), await read('t => t.active()')]
  await driver.mouse('mouseReleased', track[0] + track[2] / 2, thumb[1]); await still(driver)
  r.crop.dragged = await zoomed()
  await steps.letter('z', 4); await undone(driver, async () => (await zoomed())[0] === 0)
  r.crop.undone = await zoomed()
  await press('tool.image-aspect-ratio')
  r.crop.menu = await read('t => t.menu()')
  r.crop.menuActive = await read('t => t.active()')
  // 正方形 by the pointer: the menu stays open, the tick and the focus on it; then 纵向 by the keys.
  const square = await read(`t => (m => m && t.box(m))([...document.querySelectorAll('[role="menu"] [role^="menuitem"]')][1])`)
  await steps.move(centre(square))
  await driver.click(...centre(square)); await still(driver)
  r.crop.squared = { menu: await read('t => t.menu()'), image: await picture() }
  for (let down = 0; down < 3; down++) await key('ArrowDown')
  await key('Enter')
  r.crop.portrait = { menu: await read('t => t.menu()'), image: await picture() }
  // Back to the picture's own proportions, then Esc: the menu closes, cropping ends with it and the
  // keys go to the board.
  for (let up = 0; up < 4; up++) await key('ArrowUp')
  await key('Enter')
  r.crop.original = { menu: await read('t => t.menu()'), image: await picture() }
  await key('Escape')
  r.crop.menuEscaped = { menu: await read('t => Boolean(t.menu())'), active: await read('t => t.active()'), bar: await read('t => t.bar()') }
  // Cropping again, ended by 确定.
  await press('tool.image-crop')
  await press('tool.image-crop-confirm')
  r.crop.confirmed = { bar: await read('t => t.bar()'), active: await read('t => t.active()') }
  // Cropping again, left by Esc.
  await press('tool.image-crop')
  await key('Escape')
  r.crop.escaped = { shown: await read('t => t.shown()'), active: await read('t => t.active()') }
}

async function readWordsAndPlaces(r, driver, { read, steps, key, choose, press }) {
  await choose(photo)
  // The description: written and kept by Enter, then written again and left by Esc.
  await press('tool.image-alt-text')
  r.alt = { bar: await read('t => t.bar()'), field: await read('t => t.field()') }
  await driver.cdp('Input.insertText', { text: 'A blue picture' }); await still(driver)
  r.alt.typed = await read('t => t.field()')
  await key('Enter')
  r.alt.entered = { bar: await read('t => t.bar()'), active: await read('t => t.active()') }
  await press('tool.image-alt-text')
  r.alt.again = await read('t => t.field()')
  await driver.cdp('Input.insertText', { text: ' again' }); await still(driver)
  await key('Escape')
  r.alt.escaped = { bar: await read('t => t.bar()'), active: await read('t => t.active()') }
  await press('tool.image-alt-text')
  r.alt.kept = await read('t => t.field()')
  await choose(away)
  r.alt.outside = await read('t => t.shown()')

  // The view moved by the wheel until the picture lies at each place (a few turns, as the wheel
  // moves each by its own measure), always partly in the window: where the toolbar then is. (The
  // old toolbar, chosen again where the picture is partly out of the window, stays away; moved far
  // along the window's edge, it may keep its height for a while. This one follows the view: the
  // places read are those where the old one does too, the others are the feature list's.)
  await choose(photo)
  r.places = {}
  const moveTo = async (x, y) => {
    for (let turn = 0; ; turn++) {
      const i = await read('t => t.imageBox()')
      if (!i) throw new Error(`挪到 ${x},${y} 时图片出了窗口`)
      const dx = i[0] - x, dy = i[1] - y
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) break
      if (turn === 12) throw new Error(`挪不到 ${x},${y}：停在 ${i[0]},${i[1]}`)
      await driver.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 450, deltaX: dx / 1.2, deltaY: dy / 1.2 }); await driver.wait(300)
    }
    await still(driver)
  }
  for (const [name, x, y] of [['top30', 600, 30], ['top0', 600, 0], ['above', 600, -40], ['right', 1360, 400], ['below', 1000, 800]]) {
    await moveTo(x, y)
    r.places[name] = await read('t => t.placed()')
  }
  // Back where it was, then dragged: gone while it moves, back once let go; then undone.
  await moveTo(760, 600)
  const grip = centre(await read('t => t.imageBox()'))
  await driver.mouse('mouseMoved', ...grip); await driver.mouse('mousePressed', ...grip)
  for (let step = 1; step <= 4; step++) { await driver.mouse('mouseMoved', grip[0] + step * 10, grip[1], { buttons: 1 }); await driver.wait(60) }
  await driver.wait(300)
  r.dragged = [await read('t => t.shown()')]
  await driver.mouse('mouseReleased', grip[0] + 40, grip[1]); await still(driver)
  r.dragged.push(await read('t => t.shown()'))
  const moved = await read('t => t.imageBox()')
  await steps.letter('z', 4); await undone(driver, async () => (await read('t => t.imageBox()'))[0] !== moved[0])
}

async function readHandedOver(r, driver, { read, steps, key, choose, press }) {
  // What 下载原图 and 替换 hand the window, for each picture (the second's name has no ending).
  await read('t => t.catchHandOffs()')
  for (const point of [photo, other]) {
    await choose(away); await choose(point)
    await press('tool.image-download')
    await press('tool.image-replace')
  }
  r.handed = await read('t => t.handed()')
  r.handedActive = await read('t => t.active()')
  await choose(away)
  r.menu = await readMediaMenu(driver, photo)

  // 按标注生成网页, then 按标注修改 (#443), pressed: each as it is once sent, or not (the check's service
  // has no image model, so 按标注修改 is refused there and a notice says why), and as it was after its
  // time. The Agent's request stays on the synthetic board only.
  await choose(away); await choose(photo)
  const status = id => read(`t => t.find(${JSON.stringify(id)})?.dataset.status`)
  const look = async id => [await status(id), (await read('t => t.looks()')).find(([found]) => found === id)?.[1], await read('t => t.active()')]
  const notices = () => read(`t => [...document.querySelectorAll('.hicanvas-toast-title')]
    .map(title => [title.textContent, title.parentElement.querySelector('.hicanvas-toast-description')?.textContent ?? null])
    .filter(([title]) => title === '按标注修改未完成')`)
  r.annotations = {}
  for (const id of [...annotations].reverse()) {
    await press(id)
    await over(driver, async () => await status(id) === 'sending')
    await underPointer(driver, id)
    const done = await look(id)
    await steps.move(away); await driver.wait(2400); await still(driver)
    r.annotations[id] = { done, after: await look(id) }
  }
  r.annotations.notices = await notices()

  // Locked (⇧L lets it go), then chosen with the right button for its menu: no toolbar.
  await choose(away); await choose(photo)
  await steps.letter('l', 8); await still(driver)
  r.locked = [await read('t => t.shown()')]
  await steps.rightClick(photo); await still(driver)
  r.locked.push(await read('t => t.shown()'))
  await key('Escape'); await choose(away)
}

export const imageToolbarStages = {
  crop: { seconds: 14, walk: readCropping, gives: ['none', 'chosen', 'hints', 'crop'] },
  words: { seconds: 10, walk: readWordsAndPlaces, gives: ['alt', 'places', 'dragged'] },
  handed: { seconds: 10, walk: readHandedOver, gives: ['handed', 'handedActive', 'menu', 'annotations', 'locked'] },
}
