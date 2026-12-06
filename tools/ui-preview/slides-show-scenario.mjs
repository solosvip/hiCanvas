import { centre, pointerSteps, still } from './steps.mjs'

// 演示幻灯片 (#447 part 4), met the way a person meets it, on the slide sets of the slides toolbar's
// check (`slidesBoard`: a set of a web page hiCanvas made and a picture, and an empty set). The set
// chosen and 演示幻灯片 pressed: the show over the whole board (what it covers), its header, the page
// list and the page shown, each part's place and look, under the pointer too; 下一页, a page in the list,
// ← → and Space (the set on the board not moved by them), Esc closing it. Played: full screen asked for
// (caught here, so the window stays as it is), the page over the whole window and the controls over it (the
// pointer is over the page), one under the pointer, a press on the web page and on the picture, the controls'
// 上一页, →, 退出播放, Esc back to the show; the browser leaving full screen. The empty set's show; the show in a narrow
// window. In both themes. The same steps run on the old interface, for the readings kept in
// slides-show-readings.json, and on the new editor, checked against them.
const full = [140, 546], empty = [1220, 546], away = [700, 120]

// Runs in the page: full screen caught as it is asked for, the page made to say it is in full screen
// (and say so to whoever listens), and left the same way.
const catchFullscreen = () => {
  window.__fullscreen = []
  let shown = null
  Object.defineProperty(Document.prototype, 'fullscreenElement', { configurable: true, get: () => shown })
  const tell = () => document.dispatchEvent(new Event('fullscreenchange'))
  Element.prototype.requestFullscreen = async function (options) {
    window.__fullscreen.push(['request', this.getAttribute('aria-label'), options ?? null]); shown = this; tell()
  }
  Document.prototype.exitFullscreen = async function () { window.__fullscreen.push(['exit']); shown = null; tell() }
}

// Runs in the page: what the show looks like. Its parts are found by their names and places, the same in both.
const showLook = () => {
  const round = v => Math.round(v * 100) / 100
  const box = e => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(round) }
  const style = (e, names) => { const s = getComputedStyle(e); return Object.fromEntries(names.map(n => [n, s.getPropertyValue(n)])) }
  const viewer = document.querySelector('section[aria-label="AI 幻灯片演示器"]')
  const focused = document.activeElement
  const active = !focused || focused === document.body ? 'body' : focused === viewer ? 'viewer'
    : focused.matches('[role="application"], .hicanvas-new-editor-canvas, .tl-container') ? 'board'
    : focused.getAttribute('aria-label') || focused.textContent.trim().slice(0, 20) || focused.tagName.toLowerCase()
  if (!viewer) return { open: false, active }
  const v = box(viewer)
  const from = e => { const b = box(e); return b && [round(b[0] - v[0]), round(b[1] - v[1]), b[2], b[3]] }
  const looks = ['color', 'background-color', 'border-radius', 'font-size', 'font-weight', 'line-height', 'padding', 'gap', 'opacity', 'cursor']
  const icon = e => { const i = e.querySelector('svg, .ui-icon'); if (!i) return null; const b = box(e), r = box(i)
    return { at: [round(r[0] - b[0]), round(r[1] - b[1]), r[2], r[3]], color: getComputedStyle(i).color } }
  const part = e => e && { at: from(e), ...style(e, looks), text: e.textContent.trim(), disabled: e.disabled ?? null, icon: icon(e) }
  // A page as it shows: where its scaled box is, what draws it and what it is called.
  const media = e => {
    const shown = e?.querySelector('img, iframe'), canvas = shown?.parentElement
    return e && { at: from(e), page: canvas && from(canvas), shadow: canvas && getComputedStyle(canvas).boxShadow,
      kind: shown?.tagName.toLowerCase() ?? null, title: shown?.title || shown?.alt || null, status: shown ? null : e.textContent.trim() }
  }
  // What a point of the window shows: the show or something else.
  const covers = [[20, 20], [720, 860], [1420, 20], [720, 450], [1420, 880]]
    .map(([x, y]) => viewer.contains(document.elementFromPoint(x, y)))
  const stage = viewer.querySelector('.cowart-slides-present-stage, [data-slides-present]')
  const shared = { box: v, covers, active, ...style(viewer, ['color', 'background-color', 'font-family', 'font-size', 'font-weight', 'line-height',
    '-webkit-font-smoothing', 'text-rendering']) }
  if (stage) {
    const controls = [...stage.children].find(e => e.querySelector('button'))
    return { ...shared, presenting: true, stage: { at: from(stage), ...style(stage, ['background-color']) },
      slide: media(stage.firstElementChild), controls: controls && { at: from(controls), ...style(controls, [...looks, 'backdrop-filter']),
        parts: [...controls.children].map(part) }, fullscreen: window.__fullscreen }
  }
  const header = viewer.querySelector('header'), identity = header.firstElementChild, nav = header.querySelector('nav[aria-label="翻页控制"]')
  const aside = viewer.querySelector('aside[aria-label="幻灯片页面预览"]'), main = viewer.querySelector('main')
  const thumbs = [...aside.querySelectorAll(':scope > button')].map(b => {
    const [number, shell] = b.children
    return { ...part(b), label: b.getAttribute('aria-label'), number: { ...part(number), text: number.textContent },
      shell: { at: from(shell), ...style(shell, ['background-color', 'border-radius', 'box-shadow', 'aspect-ratio']) }, media: media(shell) }
  })
  const current = main.firstElementChild
  return {
    ...shared, presenting: false, fullscreen: window.__fullscreen,
    header: { at: from(header), ...style(header, ['background-color', 'border-bottom', 'padding', 'gap']) },
    close: part(identity.children[0]), divider: { at: from(identity.children[1]), ...style(identity.children[1], ['background-color']) },
    name: { ...part(identity.children[2]), ...style(identity.children[2], ['text-overflow', 'white-space', 'max-width']) },
    nav: { at: from(nav), ...style(nav, ['gap']), parts: [...nav.children].map(part) },
    play: part(header.lastElementChild.firstElementChild),
    aside: { at: from(aside), ...style(aside, ['padding', 'gap', 'background-color', 'border-right', 'overflow-y']) }, thumbs,
    main: { at: from(main), ...style(main, ['padding', 'background-color']) },
    current: current.querySelector('img, iframe, span') ? media(current) : { ...part(current), ...style(current, ['box-shadow']) },
  }
}

// The set on the board as the service has it: where it is (keys that reach the board would move it).
const where = `(async () => {
  const id = new URLSearchParams(location.search).get('conversation') || location.pathname.match(/\\/c\\/([^/]+)/)?.[1]
  const store = (await (await fetch('/api/canvas?conversation=' + id, { headers: { 'x-hicanvas-client': '1' } })).json()).snapshot.store
  const set = store['shape:probe-slides']
  return [set.x, set.y]
})()`

export async function readSlidesShow(driver, { theme, out: r = {} }) {
  const steps = pointerSteps(driver, { key: 250 })
  const look = () => driver.run(`(${showLook})()`)
  const settle = async () => { await driver.wait(250); await still(driver); return look() }
  const point = async expression => driver.run(`(e => { const r = e.getBoundingClientRect(); return [Math.round(r.x + r.width / 2),
    Math.round(r.y + r.height / 2)] })(${expression})`)
  const named = name => point(`document.querySelector('section[aria-label="AI 幻灯片演示器"] [aria-label="${name}"]')`)
  // (Let go first: a press on a chosen set's name would rename it.)
  const present = async at => {
    await steps.choose(away); await steps.choose(at); await steps.move(away)
    await steps.choose(await point(`document.querySelector('[data-testid="tool.cowart-slides-present"]')`)); await steps.move(away)
  }
  // Pages shown from the content host load a moment after the show opens.
  const loaded = () => driver.run(`new Promise(done => { const start = performance.now(); const wait = () => {
    const frames = [...document.querySelectorAll('section[aria-label="AI 幻灯片演示器"] iframe')]
    if (frames.length && frames.every(f => f.contentWindow && f.dataset.loaded !== 'no') || performance.now() - start > 3000) done(frames.length)
    else setTimeout(wait, 50) }; wait() })`)
  await steps.start(theme, away)
  await driver.run(`(${catchFullscreen})()`)
  r.before = await driver.run(where)

  // Opened: the show and each of its parts; under the pointer.
  await present(full); await loaded(); await driver.wait(600)
  r.opened = await settle()
  r.hover = {}
  for (const name of ['关闭演示页', '下一页']) { await steps.move(await named(name)); r.hover[name] = await settle() }
  await steps.move(await point(`[...document.querySelectorAll('section[aria-label="AI 幻灯片演示器"] header button')].at(-1)`))
  r.hover.play = await settle()
  await steps.move(await point(`document.querySelector('[aria-label="跳转到第 2 页"]')`)); r.hover.thumb = await settle()
  await steps.move(away)
  // Moving through it: 下一页, a page in the list, the keys.
  await steps.choose(await named('下一页')); await steps.move(away); r.next = await settle()
  await steps.choose(await point(`document.querySelector('[aria-label="跳转到第 1 页"]')`)); await steps.move(away); r.thumb = await settle()
  r.keys = []
  for (const name of ['ArrowRight', 'ArrowRight', 'ArrowLeft']) { await steps.key(name); r.keys.push(await settle()) }
  await driver.key(' ', 'Space', 0, { vk: 32 }); r.keys.push(await settle())
  r.keysMoved = await driver.run(where)
  await steps.key('Escape'); r.escaped = await settle()

  // Played: full screen, the controls under the pointer, presses on the pages and the controls, the keys.
  await present(full); await loaded()
  await steps.choose(await point(`[...document.querySelectorAll('section[aria-label="AI 幻灯片演示器"] header button')].at(-1)`))
  await steps.move([720, 880]); await loaded(); await driver.wait(600)
  r.played = await settle()
  await steps.move([720, 450]); await driver.wait(400); r.playedHover = await settle()
  await steps.move(await named('下一页')); await driver.wait(200); r.controlsHover = await settle()
  await steps.choose([400, 450]); await driver.wait(600); r.pressedPage = await settle()
  await steps.choose([720, 450]); r.pressedPicture = await settle()
  await steps.choose(await named('上一页')); r.controlsBack = await settle()
  await steps.key('ArrowRight'); r.playedKey = await settle()
  await steps.choose(await named('退出播放')); await steps.move(away); r.leftByButton = await settle()
  await steps.choose(await point(`[...document.querySelectorAll('section[aria-label="AI 幻灯片演示器"] header button')].at(-1)`))
  await steps.key('Escape'); r.leftByEscape = await settle()
  await steps.choose(await point(`[...document.querySelectorAll('section[aria-label="AI 幻灯片演示器"] header button')].at(-1)`))
  await driver.run('document.exitFullscreen()'); r.leftByBrowser = await settle()
  await steps.key('Escape'); r.closed = await settle()

  // The empty set's show; then the full set's in a narrow window.
  await present(empty); r.empty = await settle()
  await steps.key('Escape')
  await present(full); await loaded()
  await driver.cdp('Emulation.setDeviceMetricsOverride', { width: 860, height: 900, deviceScaleFactor: 1, mobile: false })
  await driver.wait(400); r.narrow = await settle()
  await driver.cdp('Emulation.clearDeviceMetricsOverride', {}); await driver.wait(300)
  await steps.key('Escape'); await steps.choose(away)
  r.after = await driver.run(where)
  return r
}

// What is left out of the comparison on purpose (readings-parts.mjs, the feature list's), in the old one's
// readings: where the keys are. The old show leaves them where they were (on 演示幻灯片 under it, or on
// the page itself once a button pressed goes), this one takes them in while it is open (the show itself)
// and gives them back to 演示幻灯片 when it closes. In the dark theme the old show stays light, this one
// takes the dark colours: there each colour is left out and the rest compared.
const colours = new Set(['color', 'background-color', 'border-bottom', 'border-right', 'box-shadow', 'shadow'])
export function adjustSlidesShow(reading, old, theme) {
  const walk = value => {
    if (Array.isArray(value)) { value.forEach(walk); return }
    if (!value || typeof value !== 'object') return
    if (old && 'active' in value) {
      if (value.open === false && value.active === 'body') value.active = '演示幻灯片'
      else if (value.open !== false && ['body', '演示幻灯片', 'board'].includes(value.active)) value.active = 'viewer'
    }
    for (const key of Object.keys(value)) {
      if (theme === 'dark' && colours.has(key)) delete value[key]
      else walk(value[key])
    }
  }
  walk(reading)
}
