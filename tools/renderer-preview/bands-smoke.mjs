import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pngPixels } from '../png-pixels.mjs'
import { compositedLayers } from '../webkit-inspect.mjs'
import { base64 as film } from './video-data-grid-mp4.js'

// #836: a board with a video on it is drawn in bands (renderer/paint-bands.js), looked at while someone else, an
// Agent say, changes it: saved there, then heard by the page.
const check = (condition, message, seen) => { if (!condition) throw new Error(`分段检查：${message}${seen ? ` ${JSON.stringify(seen)}` : ''}`) }
const asset = (id, type, props) => ({ type: 'put', record: { id: `asset:${id}`, typeName: 'asset', type, meta: {}, props } })
const shape = (id, shapeType, x, y, more) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, ...more })
const stopped = { time: 0, playing: false, autoplay: false }
// A one-pixel GIF said to be animated, shown stopped, a one-pixel PNG shown cropped, and one that nothing shows through.
const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAP8AAAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw=='
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const plain = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mN4FiUHAAOIAV/RqflZAAAAAElFTkSuQmCC'

async function openBoard(window) {
  const wc = window.webContents, evaluate = code => wc.executeJavaScript(code), origin = new URL(wc.getURL()).origin
  const board = await (await fetch(`${origin}/__renderer_fixture?gallery=videos`)).json()
  const headers = { 'x-hicanvas-client': '1', 'content-type': 'application/json', 'x-hicanvas-actor': 'native-bands:other' }
  const until = async (predicate, label) => {
    const end = Date.now() + 20000
    while (Date.now() < end) { const value = await predicate(); if (value) return value; await delay(30) }
    throw new Error(`分段检查超时：${label}`)
  }
  const api = async (path, body) => {
    const post = body && { method: 'POST', body: JSON.stringify(body) }
    const response = await fetch(`${origin}${path}?conversation=${board.conversationId}`, { headers, ...post })
    const value = await response.json()
    check(response.ok, path, value)
    return value
  }
  const revision = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__.getState().revision')
  // Without a purpose the service takes videos and the three still formats an Agent may refer to, no GIF.
  const upload = async (dataUrl, purpose) => (await api('/api/canvas/reference', { dataUrl, ...(purpose && { purpose }) })).assetUrl
  return {
    wc, evaluate, until, upload,
    picture: async (id, src, mimeType, isAnimated) =>
      asset(id, 'image', { src: await upload(src, 'file-import'), name: id, w: 80, h: 80, mimeType, isAnimated }),
    change: async operations => {
      const saved = await api('/api/canvas/operations', { expectedRevision: (await api('/api/canvas')).revision, operations })
      await until(async () => await revision() === saved.revision, '别人的改动传到页面')
    },
    look: camera => evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.resetCamera(${JSON.stringify(camera)}); void 0`),
  }
}

// A video put under them by someone else moves what lies on it into another band: its elements are made anew there.
// Text being typed goes on as it was, for its editor is no part of the bands; a stopped animated picture and a
// cropped one are drawn as they are put there, not a frame later.
async function moved(window, { wc, evaluate, until, upload, picture, change, look }) {
  await change([await picture('band-gif', gif, 'image/gif', true), await picture('band-png', png, 'image/png', false),
    shape('band-gif', 'image', 4000, 4000, { props: { assetId: 'asset:band-gif', w: 80, h: 80, playing: false } }),
    shape('band-crop', 'image', 4120, 4000, { props: { assetId: 'asset:band-png', w: 80, h: 80,
      crop: { topLeft: { x: 0, y: 0 }, bottomRight: { x: .5, y: .5 } } } }),
    shape('band-words', 'text', 4000, 4160, { text: '正在打的字换了地方' })])
  await look({ x: -3900, y: -3900, z: 1 })
  await until(() => evaluate(`document.querySelector('[data-shape-id="shape:band-gif"] canvas')?.dataset.imageStatic === 'ready'
    && document.querySelector('[data-shape-id="shape:band-crop"] img')?.naturalWidth > 0`), '两张图画出来')
  // A stopped animated picture is a canvas, which WebKit would draw in a layer of its own, soft once zoomed.
  const layers = await compositedLayers(window.playwright)
  check(layers.some(layer => layer.tag === 'VIDEO'), '层里没有视频，取到的层不可信', layers)
  check(!layers.some(layer => layer.shape === 'shape:band-gif'), '停着的动图单独成层', layers)
  const box = await evaluate(`(() => { const b = document.querySelector('[data-shape-id="shape:band-words"]').getBoundingClientRect()
    return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) } })()`)
  // First a click where nothing is, which ends the playing of the step before.
  for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 1100, y: 650, button: 'left', clickCount: 1 })
  await delay(450)
  await wc.doubleClick(box.x, box.y)
  await until(() => evaluate(`Boolean(document.querySelector('[data-canvas-text-editor]')?.contains(document.activeElement))`), '进入打字')
  await delay(200)
  const before = await evaluate(`(() => {
    const editor = document.querySelector('[data-canvas-text-editor]')
    const words = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT).nextNode()
    getSelection().setBaseAndExtent(words, 2, words, 5)
    window.__bandEditor = editor
    window.__bandWords = words
    window.__bandDrawn = []
    // Told before the frame after the change is drawn: what is not drawn by then would show as a flash.
    window.__bandObserver = new MutationObserver(list => {
      for (const node of list.flatMap(one => [...one.addedNodes]).filter(node => node.querySelectorAll)) {
        for (const one of [node, ...node.querySelectorAll('canvas, img')]) {
          const id = one.closest('[data-shape-id]')?.dataset.shapeId
          if (id === 'shape:band-gif' && one.tagName === 'CANVAS') window.__bandDrawn.push([id, one.dataset.imageStatic === 'ready'])
          if (id === 'shape:band-crop' && one.tagName === 'IMG') window.__bandDrawn.push([id, one.complete && one.naturalWidth > 0])
        }
      }
    })
    window.__bandObserver.observe(document.querySelector('#canvas'), { childList: true, subtree: true })
    return { selected: getSelection().toString() }
  })()`)
  await change([asset('band-film', 'video', { src: await upload(`data:video/mp4;base64,${film}`), name: 'band.mp4', w: 160, h: 90,
    mimeType: 'video/mp4', isAnimated: true }),
    shape('band-film', 'video', 3980, 3980, { props: { assetId: 'asset:band-film', w: 320, h: 280, ...stopped } }),
    { type: 'reorder_shapes', ids: ['shape:band-gif', 'shape:band-crop', 'shape:band-words'], operation: 'front' }])
  await until(() => evaluate(`document.querySelector('[data-renderer-band="above:1"] [data-shape-id="shape:band-words"]') !== null`),
    '字换到新加的视频上面那段')
  await delay(200)
  const after = await evaluate(`(() => {
    window.__bandObserver.disconnect()
    const editor = document.querySelector('[data-canvas-text-editor]'), chosen = getSelection()
    return { sameEditor: editor === window.__bandEditor, focused: Boolean(editor?.contains(document.activeElement)),
      sameWords: chosen.anchorNode === window.__bandWords && chosen.anchorOffset === 2 && chosen.focusOffset === 5,
      selected: chosen.toString(), drawn: window.__bandDrawn }
  })()`)
  check(after.sameEditor && after.focused, '打字框被换掉或丢了焦点', after)
  check(after.sameWords && after.selected === before.selected && before.selected.length === 3, '选区变了', { before, after })
  check(['shape:band-gif', 'shape:band-crop'].every(id => after.drawn.some(([shown]) => shown === id)), '两张图没有重新放进页面，量不到', after.drawn)
  check(after.drawn.every(([, ready]) => ready), '图放进页面时还是空的（会闪一下）', after.drawn)
  return { before, after }
}

// A frame faded to half, in it a video and over part of the video a plain box. The box hides the video there as
// it does in any frame: faded in each band apart, the video showed through it. And fading the frame more or
// less, opaque for a while too, puts nothing in the page anew: a video or a web page in it would load again.
async function faded({ wc, evaluate, until, change, look }, output) {
  const inside = (id, type, x, y, props) => shape(id, type, x, y, { parentId: 'shape:band-frame', props })
  const fade = opacity => ({ type: 'update', id: 'shape:band-frame', changes: { opacity } })
  for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'Escape' })
  await change([shape('band-frame', 'frame', 4000, 4400, { props: { w: 300, h: 160 } }),
    inside('band-under', 'video', 20, 20, { assetId: 'asset:band-film', w: 160, h: 90, ...stopped }),
    inside('band-cover', 'geo', 100, 40, { w: 160, h: 40, dash: 'solid', fill: 'fill', color: 'violet' }), fade(.5)])
  await look({ x: -3900, y: -4300, z: 1 })
  await until(() => evaluate(`document.querySelector('[data-shape-id="shape:band-under"] video')?.readyState >= 2`), '半透明画框里的视频画出来')
  await delay(500)
  const shot = (await wc.capturePage()).toPNG(), { width, data } = pngPixels(shot)
  await writeFile(join(output, 'bands-faded.png'), shot)
  const [corner, scale] = await evaluate(`(() => {
    const box = document.querySelector('[data-shape-id="shape:band-under"]').getBoundingClientRect()
    return [[box.left - 20, box.top - 20], ${width} / innerWidth]
  })()`)
  // A point of the frame, by its place in it; and six in a row half way down the box, which is 40 to 80 down.
  const color = (x, y) => {
    const at = (Math.round((corner[1] + y) * scale) * width + Math.round((corner[0] + x) * scale)) * 4
    return [...data.subarray(at, at + 3)]
  }
  const across = (from, to) => Array.from({ length: 6 }, (_, i) => color(from + (to - from) * (i + 1) / 7, 60))
  const apart = (list, one) => Math.max(...list.flatMap(each => each.map((value, channel) => Math.abs(value - one[channel]))))
  const [plain, ...rest] = across(180, 260)
  const read = { video: apart(across(20, 100), color(10, 140)), box: apart([plain], color(10, 140)), even: apart(rest, plain),
    through: apart(across(100, 180), plain) }
  check(read.video > 30 && read.box > 30 && read.even <= 4, '半透明画框里的视频或盖在上面的色块没画出来，量不到', read)
  check(read.through <= 4, '半透明画框里，盖住视频的色块后面透出了视频', read)
  await evaluate(`window.__bandNodes = 0
    window.__bandObserver = new MutationObserver(list => { for (const one of list) window.__bandNodes += one.addedNodes.length + one.removedNodes.length })
    window.__bandObserver.observe(document.querySelector('[data-renderer-held]'), { childList: true, subtree: true })`)
  for (const opacity of [1, .99, .5]) {
    await change([fade(opacity)])
    await until(() => evaluate(`Math.abs(getComputedStyle(document.querySelector('[data-renderer-box="shape:band-frame"]')).opacity - ${opacity}) < .001`),
      `画框淡到 ${opacity}`)
  }
  const nodes = await evaluate('window.__bandObserver.disconnect(); window.__bandNodes')
  check(nodes === 0, `只改画框的不透明度，页面里却有 ${nodes} 处被拿掉或重放`)
  return { ...read, nodes }
}

// A picture, then a plain box, dragged by hand from beside a video over it and on (#853). Beside it they are at the
// bottom of the board, whatever was put there first; over the video each goes into the band above, seen there while
// the hand still holds it, the picture with its pixels from the start; and nothing of the video is put in the page anew.
async function dragged({ wc, evaluate, until, picture, change, look }, output) {
  await change([await picture('band-plain', plain, 'image/png', false),
    shape('band-still', 'video', 4200, 4800, { props: { assetId: 'asset:band-film', w: 160, h: 90, ...stopped } }),
    shape('band-photo', 'image', 4000, 4815, { props: { assetId: 'asset:band-plain', w: 60, h: 60 } }),
    shape('band-hand', 'geo', 4000, 5015, { props: { w: 60, h: 60, dash: 'solid', fill: 'fill', color: 'violet' } })])
  await look({ x: -3900, y: -4700, z: 1 })
  await until(() => evaluate(`document.querySelector('[data-shape-id="shape:band-still"] video')?.readyState >= 2
    && document.querySelector('[data-shape-id="shape:band-photo"] img')?.naturalWidth > 0`), '要拖的图和视频画出来')
  const seen = []
  for (const id of ['shape:band-photo', 'shape:band-hand']) {
    const read = await across(id)
    check(read.bands.join() === 'below,above:1,below', '拖着的东西该在视频上时才上去一段', read)
    check(read.beside.every((value, channel) => Math.abs(value - read.over[channel]) <= 4), '拖到视频上时没盖在视频上', read)
    check(read.films === 0, '拖过去时视频被拿掉或重放了', read)
    check(read.empty === 0, '图换段时是空的（会闪一下）', read)
    seen.push(read)
  }
  return seen

  async function across(id) {
    const state = () => evaluate(`(() => {
      const shown = id => document.querySelector('[data-shape-id="' + id + '"]'), at = shown('${id}').getBoundingClientRect()
      return { band: shown('${id}').closest('[data-renderer-band]').dataset.rendererBand, x: at.x + at.width / 2, y: at.y + at.height / 2,
        film: shown('shape:band-still').getBoundingClientRect().y + 45, wide: innerWidth }
    })()`)
    const color = async (name, { x, y, wide }) => {
      const shot = (await wc.capturePage()).toPNG(), { width, data } = pngPixels(shot), pixel = value => Math.round(value * width / wide)
      await writeFile(join(output, `bands-${id.split(':')[1]}-${name}.png`), shot)
      const at = (pixel(y) * width + pixel(x)) * 4
      return [...data.subarray(at, at + 3)]
    }
    const start = await state(), beside = await color('beside', start)
    await evaluate(`window.__bandFilms = window.__bandEmpty = 0
      window.__bandObserver = new MutationObserver(list => {
        const has = (node, what) => node.matches?.(what) ? [node] : [...node.querySelectorAll?.(what) ?? []]
        for (const { addedNodes, removedNodes } of list) {
          window.__bandFilms += [...addedNodes, ...removedNodes].flatMap(node => has(node, 'video')).length
          window.__bandEmpty += [...addedNodes].flatMap(node => has(node, 'img')).filter(img => !img.complete || !img.naturalWidth).length
        }
      })
      window.__bandObserver.observe(document.querySelector('[data-renderer-held]'), { childList: true, subtree: true })`)
    const hand = (type, x, y) => wc.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1,
      ...(type === 'mouseMove' && { modifiers: ['leftButtonDown'] }) })
    const to = async (from, x, label) => {
      for (let i = 1; i <= 8; i++) {
        hand('mouseMove', from.x + (x - from.x) * i / 8, from.y + (start.film - from.y) * i / 8)
        await delay(20)
      }
      await until(async () => Math.abs((await state()).x - x) < 2, label)
      return state()
    }
    hand('mouseDown', start.x, start.y)
    const on = await to(start, start.x + 250, '拖到视频上'), over = await color('over', on), past = await to(on, start.x + 480, '拖过视频')
    hand('mouseUp', past.x, past.y)
    const { films, empty } = await evaluate('window.__bandObserver.disconnect(); ({ films: window.__bandFilms, empty: window.__bandEmpty })')
    return { id, bands: [start.band, on.band, past.band], beside, over, films, empty }
  }
}

export async function bandsSmoke(window, output) {
  const board = await openBoard(window)
  return { moved: await moved(window, board), faded: await faded(board, output), dragged: await dragged(board, output) }
}
