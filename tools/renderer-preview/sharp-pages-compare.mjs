import { readFileSync } from 'node:fs'
import { pngPixels } from '../png-pixels.mjs'
import { pageInside } from '../webkit-page.mjs'

// How sharp-pages-check.mjs compares: the same page opened twice, content-channel/sharp.js at work in one of the two, and what is
// seen of both read at the same moments. The pages are at http://sharp.test/, answered here; nothing goes out.
const site = 'http://sharp.test'
const base = 'body{margin:0;font:10px sans-serif}.m{position:absolute;left:200px;top:150px;width:50px;height:30px;background:red}'
const styled = own => own ? ` style="${Object.entries(own).map(([name, value]) => `${name}:${value}`).join(';')}"` : ''
const htmlOf = ({ css = '', body, base: own }) => `<!doctype html><meta charset="utf-8"><style>${base}${css}</style>`
  + `<body>${body ?? `<div class="m"${styled(own)}></div>`}`
const animate = (frames, options) => `document.querySelector('.m').animate(${JSON.stringify(frames)},
  ${JSON.stringify({ duration: 1000, fill: 'both', ...options })})`
const startOf = ({ before, frames, options }) => before ?? (frames ? animate(frames, options) : '')
const addressOf = name => `${site}/${encodeURIComponent(name)}`

// `pages`: by name. `/all` is a page with a frame for each of them, one over the other.
export async function servePages(context, pages) {
  const frames = Object.keys(pages).map(name => `<iframe name="${name}" src="/${encodeURIComponent(name)}"></iframe>`).join('')
  const all = `<!doctype html><meta charset="utf-8"><style>iframe{position:absolute;left:0;top:0;border:0;width:640px;height:360px}</style>${frames}`
  await context.route(`${site}/**`, route => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname).slice(1)
    if (!path.startsWith('modules/')) return route.fulfill({ contentType: 'text/html', body: path === 'all' ? all : htmlOf(pages[path]) })
    const body = readFileSync(new URL(`../../content-channel/${path.slice(8)}`, import.meta.url), 'utf8')
    return route.fulfill({ contentType: 'text/javascript', body })
  })
}
// Runs in the page: `window.sharp` as the content host makes it, told by nobody to begin yet.
const makeSharp = async () => { window.sharp = (await import('/modules/sharp.js')).createSharpDrawing(window) }
const listen = (tab, errors) => {
  tab.on('pageerror', error => errors.push(error.message))
  tab.on('console', message => { if (['warning', 'error'].includes(message.type())) errors.push(message.text()) })
}
// Runs in the page before anything of it: what moves stands still from the start.
export const standStill = () => document.addEventListener('DOMContentLoaded', () => { for (const one of document.getAnimations()) one.pause() })

// Runs in the page: `at(time)` puts its animations there and says how each element they move looks.
const prepare = () => {
  const ids = new Map([...document.querySelectorAll('*')].map((element, i) => [element, i]))
  const all = document.getAnimations(), targets = new Map()
  for (const { effect: { target, pseudoElement } } of all) targets.set(`${ids.get(target)}${pseudoElement ?? ''}`, [target, pseudoElement ?? null])
  const order = [...targets].sort(([one], [other]) => parseInt(one) - parseInt(other)).map(([, target]) => target)
  window.lookAll = () => order.map(([element, pseudo]) => {
    const style = getComputedStyle(element, pseudo), { a, b, c, d, e, f } = new DOMMatrix(style.transform)
    const { x, y, width, height } = pseudo ? { x: 0, y: 0, width: 0, height: 0 } : element.getBoundingClientRect()
    return { numbers: [a, b, c, d, e, f, Number(style.opacity), x, y, width, height], filter: style.filter }
  })
  window.at = time => {
    for (const animation of all) {
      animation.pause()
      animation.currentTime = time
    }
    return window.lookAll()
  }
  window.at(330)
}
const readAt = async ({ times, drawn }) => {
  const list = []
  for (const time of times) {
    const look = window.at(time)
    if (drawn) await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
    list.push(drawn ? window.lookAll() : look)
  }
  return list
}
const written = () => ({
  html: document.documentElement.outerHTML,
  rules: [...document.styleSheets].flatMap(sheet => [...sheet.cssRules].map(rule => rule.cssText)),
  sheets: document.adoptedStyleSheets.length,
})
const worn = () => document.querySelectorAll('[data-hicanvas-flat]').length
// Each says nothing in the other's words where the page has none.
const NO_FILTER = /^(blur\(0px\)|brightness\(1\)|[a-z-]+\(0(px|deg)?\)|drop-shadow\(rgba\(0, 0, 0, 0\) 0px 0px 0px\)| )+$/
const sameFilter = (one, other) => one === other || one === 'none' && NO_FILTER.test(other)
function differences(when, times, plain, changed) {
  for (const [n, row] of plain.entries()) for (const [i, { numbers, filter }] of row.entries()) {
    const other = changed[n][i], place = `${when}，第 ${times[n]} 毫秒第 ${i} 个`
    const far = numbers.findIndex((value, j) => !(Math.abs(value - other?.numbers[j]) <= .02))
    if (far >= 0) return [`${place}的第 ${far} 个数：${numbers[far]} 对 ${other?.numbers[far]}`]
    if (!sameFilter(filter, other.filter)) return [`${place}的滤镜：${filter} 对 ${other.filter}`]
  }
  return []
}
// A way of writing something that moves: seen at 42 moments forth and back, at some of them after two frames too, while
// it is drawn without layers and after; then the page is to be what it was, to the letter. Returns what is wrong.
export async function compareKind(context, name, kind) {
  const errors = [], pair = await Promise.all([context.newPage(), context.newPage()]), [, changed] = pair
  listen(changed, errors)
  for (const tab of pair) {
    await tab.goto(addressOf(name))
    if (startOf(kind)) await tab.evaluate(startOf(kind))
    await tab.evaluate(prepare)
  }
  const original = await changed.evaluate(written), forth = Array.from({ length: 42 }, (_, i) => i * 61)
  const compare = async when => {
    const found = []
    for (const [times, drawn] of [[[...forth, ...forth.toReversed()], false], [forth.filter((_, i) => i % 9 === 4).toReversed(), true]]) {
      const [one, other] = await Promise.all(pair.map(tab => tab.evaluate(readAt, { times, drawn })))
      found.push(...differences(drawn ? `${when}一帧一帧走` : when, times, one, other))
    }
    return found
  }
  await changed.evaluate(makeSharp)
  await changed.evaluate(() => { window.sharp.start() })
  const first = await changed.evaluate(worn), wrong = await compare('换着时'), last = await changed.evaluate(worn)
  await changed.evaluate(() => { window.sharp.stop() })
  wrong.push(...await compare('放回后'))
  const after = await changed.evaluate(written)
  if (after.html !== original.html) wrong.push('放回后网页的文字变了')
  if (JSON.stringify(after.rules) !== JSON.stringify(original.rules)) wrong.push('放回后网页的样式表变了')
  if (after.sheets) wrong.push('留下了自己的样式表')
  const left = kind.refused ? first || last : !first || !last
  if (left) wrong.push(`${kind.refused ? '该不换的换了' : '没换'}：${first}、${last} 个`)
  await Promise.all(pair.map(tab => tab.close()))
  return [...wrong, ...errors]
}

// The first dot at which two pictures of a page differ, and how many of their numbers do.
function unlike(one, other) {
  if (one.data.equals(other.data)) return null
  let count = 0, first = -1
  for (let i = 0; i < one.data.length; i++) if (one.data[i] !== other.data[i]) { count++; first = first < 0 ? i >> 2 : first }
  return `${count} 个数不一样，第一处在 (${first % one.width}, ${Math.floor(first / one.width)})`
}
const scrolledTo = () => [window.scrollX, window.scrollY].join()
const pins = () => document.querySelectorAll('[data-hicanvas-pin]').length

// A page with something that stays while it scrolls (sharp-pages-staying.js), twice, one of the two drawn without layers:
// both are to be seen the same dot for dot, at first, after each step and when it is given back; then it is to be what it
// was to the letter. Returns what is wrong.
export async function compareStaying(context, name, { before, steps = [], pinned }) {
  const errors = [], wrong = [], pair = await Promise.all([context.newPage(), context.newPage()]), [plain, changed] = pair
  listen(changed, errors)
  for (const tab of pair) {
    await tab.goto(addressOf(name))
    if (before) await tab.evaluate(before)
  }
  const compare = async when => {
    const [one, other] = await Promise.all(pair.map(async tab => pngPixels(await tab.screenshot())))
    const found = unlike(one, other), places = await Promise.all(pair.map(tab => tab.evaluate(scrolledTo)))
    if (found) wrong.push(`${when}：${found}`)
    if (places[0] !== places[1]) wrong.push(`${when}：滚到的地方不一样 ${places}`)
  }
  await changed.evaluate(makeSharp)
  await changed.evaluate(() => { window.sharp.start() })
  for (const [i, step] of [null, ...steps].entries()) {
    if (step) {
      for (const tab of pair) await tab.evaluate(step)
      // It is looked over anew within half a second; on a machine with much to do that comes later (#965).
      await changed.waitForTimeout(900)
      await changed.waitForFunction(count => document.querySelectorAll('[data-hicanvas-pin]').length === count, pinned[i], { timeout: 5000 })
        .catch(() => {})
    }
    const count = await changed.evaluate(pins)
    if (count !== pinned[i]) wrong.push(`第 ${i} 步该换 ${pinned[i]} 个，换了 ${count} 个`)
    await compare(`第 ${i} 步换着`)
  }
  await changed.evaluate(() => { window.sharp.stop() })
  await compare('放回后')
  const [one, other] = await Promise.all(pair.map(tab => tab.evaluate(written)))
  if (other.html !== one.html) wrong.push('放回后网页的文字不一样')
  if (other.sheets) wrong.push('留下了自己的样式表')
  await Promise.all(pair.map(tab => tab.close()))
  return [...wrong, ...errors]
}

// Runs in the page before anything of it: what the steps of the changing pages are written with.
export const liveHelpers = () => {
  const passes = one => Boolean(one.transitionProperty), endOf = one => one.effect.getComputedTiming().endTime
  const each = (which, act) => document.getAnimations().filter(which).forEach(act)
  const stand = time => one => {
    one.pause()
    one.currentTime = time ?? endOf(one) / 2
  }
  const events = ['transitionrun', 'transitionstart', 'transitioncancel', 'transitionend', 'animationstart', 'animationend', 'animationcancel']
  Object.assign(window, {
    out: [], heard: [],
    see: (...values) => window.out.push(...values),
    $: selector => document.querySelector(selector),
    pause: ms => new Promise(done => setTimeout(done, ms)),
    async frame(count = 2) { for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame) },
    look(selector = '.m', pseudo = null) {
      const style = getComputedStyle(window.$(selector), pseudo), { a, b, c, d, e, f } = new DOMMatrix(style.transform)
      const numbers = [a, b, c, d, e, f, Number(style.opacity)].map(value => +value.toFixed(2))
      return [...numbers, style.color, style.width, style.filter, style.translate, style.rotate, style.scale].join(' ')
    },
    list: () => document.getAnimations().map(one => [one.constructor.name, one.animationName ?? one.transitionProperty, one.playState].join(':')).sort().join(),
    // The animations stand still at this moment of theirs, the transitions half way.
    hold: time => each(one => !passes(one), stand(time)),
    halfway: () => each(passes, stand()),
    // The transitions are over.
    async arrive() {
      each(passes, one => one.finish())
      await window.frame(3)
    },
    // Put in again it begins anew; returns every animation it has, those too that will soon be over.
    async anew() {
      const element = window.$('.m')
      element.remove()
      await window.frame()
      window.heard.length = 0
      document.body.append(element)
      return document.getAnimations()
    },
    // What ends has ended, by itself: ended by a script, WebKit now and then begins a transition from where it was. Then
    // it is drawn without layers.
    async rested() {
      await window.frame()
      await Promise.all(document.getAnimations().filter(one => endOf(one) < Infinity).map(one => one.finished))
      await window.frame()
      await window.begin()
      await window.frame()
    },
    async back() {
      await window.end()
      await window.frame()
    },
    begin() { window.sharp?.start() },
    end() { window.sharp?.stop() },
  })
  for (const type of events) addEventListener(type, event => window.heard.push(`${type}:${event.animationName ?? event.propertyName}`), true)
}
// A page that changes: its steps run in both, and all they say is to be the same, the events too. Returns what is not.
export async function compareLive(context, name, { steps }) {
  const errors = []
  // `async steps() {…}` as text is a function of an object.
  const act = `(async () => { await ({ ${steps} }).steps(); await pause(50); return [...out, heard.sort().join(' ')].map(String) })()`
  const [plain, changed] = await Promise.all([false, true].map(async sharp => {
    const tab = await context.newPage()
    listen(tab, errors)
    await tab.exposeFunction('resize', (width, height) => tab.setViewportSize({ width, height }))
    await tab.goto(addressOf(name))
    if (sharp) await tab.evaluate(makeSharp)
    const said = await tab.evaluate(act)
    await tab.close()
    return said
  }))
  const other = plain.findIndex((value, i) => value !== changed[i])
  return [...other < 0 ? [] : [`第 ${other} 眼：原样 ${plain[other]}；换着 ${changed[other]}`], ...errors]
}

// The layers the pages in the frames of `/all` have, by the engine's own account: of each page, why it has each of them.
async function layersOf(tab, names) {
  const session = pageInside(tab).delegate._session, all = []
  await session.send('LayerTree.enable')
  try {
    const { root } = await session.send('DOM.getDocument'), { object } = await session.send('DOM.resolveNode', { nodeId: root.nodeId })
    for (const name of names) {
      const functionDeclaration = 'function (name) { return document.getElementsByName(name)[0].contentDocument }'
      const found = await session.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration, arguments: [{ value: name }] })
      const { nodeId } = await session.send('DOM.requestNode', { objectId: found.result.objectId })
      const { layers } = await session.send('LayerTree.layersForNode', { nodeId })
      all.push(await Promise.all(layers.map(async ({ layerId }) => {
        const told = await session.send('LayerTree.reasonsForCompositingLayer', { layerId }).catch(() => ({ compositingReasons: { gone: true } }))
        return Object.keys(told.compositingReasons).join('+')
      })))
    }
    return all
  } finally { await session.send('LayerTree.disable') }
}
// Run in the frames. All that moves stands half way: what is over may have no layer anyway. The engine makes and lets go
// of layers as it draws, and with so many frames a machine may take a second for one: so it is waited for, not timed.
const halfway = async () => {
  window.all ??= document.getAnimations()
  for (const one of window.all) {
    const { delay, activeDuration, endTime } = one.effect.getComputedTiming()
    one.pause()
    one.currentTime = endTime < Infinity ? delay + activeDuration / 2 : 1300
  }
  for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
}
// By the frames, not by `finished`: that of one with an `endDelay` is not told until something else has a frame drawn.
const ends = async () => {
  const ending = window.all.filter(one => one.effect.getComputedTiming().endTime < Infinity)
  for (const one of ending) one.play()
  while (ending.some(one => one.playState !== 'finished')) await new Promise(requestAnimationFrame)
}
// Every page in a frame, all at once: with none of the layers they have as they are while they are drawn without.
// Returns what is wrong.
export async function compareLayers(context, pages) {
  const tab = await context.newPage(), names = Object.keys(pages)
  const late = async name => {
    await tab.waitForTimeout(30000)
    throw new Error(`「${name}」等了 30 秒没有回音`)
  }
  const inAll = (some, run) => Promise.all(some.map(name => Promise.race([tab.frame(name).evaluate(run), late(name)])))
  await tab.goto(`${site}/all`)
  await Promise.all(Object.entries(pages).map(([name, page]) => startOf(page) && tab.frame(name).evaluate(startOf(page))))
  // Those of which `odd(layers)`, each with what there is to say of it.
  async function find(odd) {
    await inAll(names, halfway)
    const layers = await layersOf(tab, names), drawn = await inAll(names, worn)
    const told = names.map((name, i) => odd(layers[i]) && `${name}：${layers[i].length} 层（${layers[i].join('，')}），换着 ${drawn[i]} 个`)
    return told.filter(Boolean)
  }
  // One that only fades has none here even as it is.
  const without = await find(layers => !layers.length)
  await inAll(names, makeSharp)
  await inAll(names, () => { window.sharp.start() })
  const first = await find(layers => layers.length)
  await tab.waitForTimeout(1200)
  const later = await find(layers => layers.length)
  // Begun when all that ends is over, and set going again.
  await inAll(names, () => { window.sharp.stop() })
  await inAll(names, ends)
  await inAll(names, () => { window.sharp.start() })
  const over = await find(layers => layers.length)
  await tab.close()
  const wrong = without.length > names.length / 4 ? [`原样就没有层，比不出什么：${without.join('；')}`] : []
  return [...wrong, ...first.map(text => `换着 ${text}`), ...later.map(text => `过一会儿 ${text}`), ...over.map(text => `演完了才换，再放一遍 ${text}`)]
}

// A page that goes on changing by itself: whether it comes to rest, and is never told of again. Returns what is wrong.
export async function compareGoing(context, name, page) {
  const errors = [], tab = await context.newPage()
  listen(tab, errors)
  await tab.goto(addressOf(name))
  await tab.evaluate(startOf(page))
  await tab.evaluate(async () => {
    window.told = 0
    window.sharp = (await import('/modules/sharp.js')).createSharpDrawing(window, () => { window.told++ })
    window.sharp.start()
  })
  await tab.waitForTimeout(page.restless ? 5000 : 2000)
  // How often it was told, and how many are drawn flat at most and at least. What is new to it is compared once, and
  // on a busy machine that may come at any moment: one of three spans of three seconds is to pass without it.
  const [first, told, count, least] = await tab.evaluate(async () => {
    let first, count = 0, least = Infinity
    for (let span = 0; span < 3 && window.told !== first; span++) {
      first = window.told
      const until = performance.now() + 3000
      while (performance.now() < until) {
        await new Promise(requestAnimationFrame)
        const flat = document.querySelectorAll('[data-hicanvas-flat]').length
        count = Math.max(count, flat)
        least = Math.min(least, flat)
      }
    }
    return [first, window.told, count, least]
  })
  await tab.close()
  if (told !== first) errors.push(`一直静不下来：先说了 ${first} 次，三秒后 ${told} 次`)
  if (page.steady && !least) errors.push('一会儿换着一会儿放回去')
  if (Boolean(count) === Boolean(page.restless)) errors.push(`${page.restless ? '该放回原样，还换着' : '没换着'}：${count} 个`)
  return errors
}
