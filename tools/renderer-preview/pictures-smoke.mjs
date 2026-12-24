import { setTimeout as delay } from 'node:timers/promises'
import { crc32 } from 'node:zlib'
import { syntheticPng } from '../perf/fixture.mjs'
import { pngPixels } from '../png-pixels.mjs'
import { asset, otherHand, shape } from './other-hand.mjs'
import { base64 as film } from './video-data-grid-mp4.js'

// #809: a picture on the board is drawn from a copy no larger than it shows (renderer/picture-copies.js,
// fitted-picture.js), and nobody is to see that it is. How clear the copies are is ./copies-smoke.mjs's.
const check = (condition, message, seen) => { if (!condition) throw new Error(`图片检查：${message}${seen ? ` ${JSON.stringify(seen)}` : ''}`) }
export const whole = { w: 1536, h: 1024 }
const dataUrl = bytes => `data:image/png;base64,${bytes.toString('base64')}`
// The same picture, said to move: the mark of an animated PNG goes before its pixels.
function moving(png) {
  const mark = Buffer.alloc(20)
  mark.writeUInt32BE(8); mark.write('acTL', 4); mark.writeUInt32BE(1, 8)
  mark.writeUInt32BE(crc32(mark.subarray(4, 16)), 16)
  return Buffer.concat([png.subarray(0, 33), mark, png.subarray(33)])
}
// A photo as a phone writes it, lying on its side and said to be turned a quarter: red comes out on top, blue below.
const lying = `(() => {
  const canvas = Object.assign(document.createElement('canvas'), { width: ${whole.w}, height: ${whole.h} }), pen = canvas.getContext('2d')
  pen.fillStyle = '#dc0000'; pen.fillRect(0, 0, canvas.width / 2, canvas.height)
  pen.fillStyle = '#0000dc'; pen.fillRect(canvas.width / 2, 0, canvas.width / 2, canvas.height)
  return canvas.toDataURL('image/jpeg')
})()`
function turned(photo) {
  const jpeg = Buffer.from(photo.split(',')[1], 'base64')
  const said = Buffer.concat([Buffer.from('Exif\0\0'), Buffer.from('4d4d002a00000008000101120003000000010006000000000000', 'hex')])
  const bytes = Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, said.length + 2]), said, jpeg.subarray(2)])
  return `data:image/jpeg;base64,${bytes.toString('base64')}`
}
// One a softer copy would show on: small words, thin lines and edges between strong colours, drawn by the page.
export const poster = `(() => {
  const canvas = Object.assign(document.createElement('canvas'), { width: ${whole.w}, height: ${whole.h} }), pen = canvas.getContext('2d')
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height)
  const colours = ['#111', '#d0021b', '#0b57d0', '#0a7f3f', '#7a1fa2', '#e67e00']
  for (let row = 0; row < 32; row++) {
    pen.fillStyle = colours[row % colours.length]
    pen.font = (14 + row % 8 * 4) + 'px sans-serif'
    pen.fillText('画板上的图 hiCanvas 0123456789 The quick brown fox 小字也要清楚 '.repeat(2), 20, 36 + row * 31)
  }
  for (let line = 0; line < 60; line++) {
    pen.fillStyle = colours[line % colours.length]
    pen.fillRect(1010 + line * 8, 40, 1 + line % 4, 420)
    pen.save(); pen.translate(1240, 740); pen.rotate(line * Math.PI / 60); pen.fillRect(-230, 0, 460, 1 + line % 3); pen.restore()
  }
  return canvas.toDataURL('image/png')
})()`
const at = id => `document.querySelector('[data-shape-id="shape:${id}"]')`
// What is drawn of a picture: the size of the file it is drawn from, and whether it is there to be drawn.
export const drawn = id => `(() => {
  // Not there yet in the moment after it is put on the board: nothing is drawn of it so far.
  const shown = [...(${at(id)}?.querySelectorAll('img') ?? [])].filter(img => img.style.display !== 'none')
  return { count: shown.length, there: shown.length > 0 && shown.every(img => img.complete && img.naturalWidth > 0), width: shown[0]?.naturalWidth ?? 0,
    own: Boolean(shown[0]?.src.startsWith('http')) }
})()`

async function put({ upload, change, evaluate }) {
  const src = await upload(await evaluate(poster)), moves = await upload(dataUrl(moving(syntheticPng(4, whole.w, whole.h))))
  const standing = { w: whole.h, h: whole.w }, photo = await upload(turned(await evaluate(lying)))
  const picture = (id, from, more) => asset(id, 'image', { src: from, name: id, ...whole, mimeType: 'image/png', isAnimated: false, ...more })
  const placed = (id, from, x, y, more) => shape(id, 'image', x, y, { props: { assetId: `asset:${from}`, w: whole.w, h: whole.h, ...more } })
  await change([picture('fit', src), picture('fit-moves', moves), picture('fit-turned', photo, { ...standing, mimeType: 'image/jpeg' }),
    placed('fit', 'fit', 10000, 10000),
    placed('fit-cut', 'fit', 10000, 11200, { w: 768, h: 512, flipX: true, crop: { topLeft: { x: .25, y: .25 }, bottomRight: { x: .75, y: .75 } } }),
    placed('fit-far', 'fit', 24000, 10000), placed('fit-moves', 'fit-moves', 12000, 10000),
    placed('fit-turned', 'fit-turned', 14000, 10000, standing)])
  return src
}

// How long a file the picture is to be drawn from where it covers so many points: a copy with 1.7 for every one,
// or its own.
export const fitting = points => {
  const size = Math.round(2 ** (Math.ceil(Math.log2(Math.max(128, points * 1.7)) * 2 - 1e-9) / 2))
  return size > .75 * whole.w ? whole.w : size
}
// At rest, at one size after another. The cropped one shows half of the picture, turned over, at half its size.
async function sizes({ evaluate, until, look }) {
  const points = await evaluate('devicePixelRatio'), seen = []
  for (const z of [.05, .125, .2, .25, .4, .5, 1]) {
    const wanted = fitting(whole.w * z * points)
    for (const [id, top] of [['fit', 10000], ['fit-cut', 11200]]) {
      await look({ x: 200 / z - 10000, y: 160 / z - top, z })
      await until(async () => (await evaluate(drawn(id))).width === wanted, `${id} 在 ${z} 倍换成 ${wanted}`)
      const now = await evaluate(drawn(id))
      check(now.count === 1 && now.there && now.own === (wanted === whole.w), `${id} 在 ${z} 倍画的不对`, now)
    }
    seen.push([z, wanted])
  }
  return seen
}

// While the camera zooms, frame by frame: something is drawn at every one, and it has a point for every one of the
// screen. In a quick zoom the file it goes over to may come late by some frames; it is told how many.
async function zooming({ evaluate, until, look }) {
  await look({ x: 1600 - 10000, y: 1280 - 10000, z: .125 })
  const small = fitting(whole.w * .125 * await evaluate('devicePixelRatio'))
  await until(async () => (await evaluate(drawn('fit'))).width === small, '缩到最小')
  const frames = await evaluate(`(async () => {
    const seen = [], frame = () => new Promise(done => requestAnimationFrame(done)), preview = window.__HICANVAS_RENDERER_PREVIEW__
    const go = async z => {
      preview.resetCamera({ x: 200 / z - 10000, y: 160 / z - 10000, z }); await frame()
      seen.push({ z: z * devicePixelRatio, ...${drawn('fit')} })
    }
    for (let step = 0; step <= 40; step++) await go(.125 * 2 ** (step / 10))
    for (let step = 0; step < 20; step++) await go(2)
    for (let step = 40; step >= 0; step--) await go(.125 * 2 ** (step / 10))
    return seen
  })()`)
  const empty = frames.filter(one => one.count !== 1 || !one.there), short = one => one.width < whole.w * Math.min(1, one.z) - 1
  check(!empty.length, '缩放途中有一帧没有图', empty.slice(0, 4))
  check(frames[60].width === whole.w, '放大停下来后不是原图', frames[60])
  check(!frames.slice(61).some(short), '缩小途中换成了更小的', frames.slice(61).find(short))
  await until(async () => (await evaluate(drawn('fit'))).width === small, '缩小停下来后换成小的')
  return { late: frames.slice(0, 61).filter(short).length }
}

// A picture far out of the window has a small copy ready. Before it comes into the window it is drawn as it is to be;
// drawn from its own file and gone out of the window, it goes back to a small copy.
async function near({ evaluate, until, look }) {
  const width = await evaluate('innerWidth'), stands = left => ({ x: left - 24000, y: 100 - 10000, z: 1 })
  await until(async () => (await evaluate(drawn('fit-far'))).width === 362, '从没靠近过窗口的图先备一张小的')
  const first = await evaluate(`(async () => {
    window.__HICANVAS_RENDERER_PREVIEW__.resetCamera(${JSON.stringify(stands(100))})
    await new Promise(requestAnimationFrame)
    return ${drawn('fit-far')}
  })()`)
  check(first.there, '一下挪到从没看过的图那里，头一帧是空的', first)
  await look(stands(width + 900))
  await until(async () => (await evaluate(drawn('fit-far'))).width === 362, '看过又离得远了，换成小图')
  await look(stands(width + 100))
  await until(async () => (await evaluate(drawn('fit-far'))).width === whole.w, '离窗口一百点就备好')
  await look(stands(width + 900))
  await until(async () => (await evaluate(drawn('fit-far'))).width === 362, '离得远了换成小图')
  return true
}

// One put into the window is drawn before the browser says that it is there, which takes it half a second while a board
// is being opened; one put far out of it is not read for that.
async function early({ evaluate, until, look, upload, change }) {
  const side = 768, both = ['early', 'early-far']
  await look({ x: 200 - 16000, y: 100 - 14000, z: 1 })
  await evaluate('window.__observe = IntersectionObserver.prototype.observe; IntersectionObserver.prototype.observe = () => {}; void 0')
  try {
    const files = await Promise.all(both.map((id, i) => upload(dataUrl(syntheticPng(11 + i, side, side)))))
    await change(both.flatMap((id, i) => [
      asset(id, 'image', { src: files[i], name: id, w: side, h: side, mimeType: 'image/png', isAnimated: false }),
      shape(id, 'image', 16000 + i * 10000, 14000, { props: { assetId: `asset:${id}`, w: side, h: side } })]))
    await until(async () => (await evaluate(drawn('early'))).there, '窗口里的图不等浏览器说就画')
    await until(async () => (await evaluate(drawn('early-far'))).there, '离得远的备一张小的')
    const far = await evaluate(drawn('early-far'))
    check(!far.own, '离得远的图也去画原图了', far)
  } finally { await evaluate('IntersectionObserver.prototype.observe = window.__observe; void 0') }
  return true
}

// While a picture is being cropped all of it is seen faintly beside the part that is kept: drawn from the copy that
// part is drawn from, and there with its pixels as soon as the crop begins.
async function cropping({ wc, evaluate, until, look }) {
  const z = .25
  await look({ x: 200 / z - 10000, y: 160 / z - 11200, z })
  const wanted = fitting(whole.w * z * await evaluate('devicePixelRatio'))
  await until(async () => (await evaluate(drawn('fit-cut'))).width === wanted, '要裁的那张画出来')
  await evaluate(`window.__pictureGhosts = []
    window.__pictureObserver = new MutationObserver(() => {
      const img = document.querySelector('[data-overlay-kind=crop] img')
      if (img) window.__pictureGhosts.push([img.complete, img.naturalWidth])
    })
    window.__pictureObserver.observe(document.querySelector('#canvas'), { childList: true, subtree: true })`)
  const box = await evaluate(`(() => { const b = ${at('fit-cut')}.getBoundingClientRect()
    return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) } })()`)
  for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...box, button: 'left', clickCount: 1 })
  await until(() => evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.getState().selectedIds?.includes('shape:fit-cut')`), '选中要裁的图')
  for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'Return' })
  await until(() => evaluate('window.__pictureGhosts.length > 0'), '裁剪时后面的整图')
  const [first] = await evaluate('window.__pictureObserver.disconnect(); window.__pictureGhosts')
  check(first[0] && first[1] === wanted, '裁剪刚开始时后面的整图不对', first)
  for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'Escape' })
  return first
}

// The photo is as upright in its copy as it is in its own file.
async function upright({ wc, evaluate, until, look }) {
  const z = .125, view = { x: 300, y: 200, width: whole.h * z, height: whole.w * z }
  await look({ x: view.x / z - 14000, y: view.y / z - 10000, z })
  await until(async () => { const now = await evaluate(drawn('fit-turned')); return now.there && !now.own }, '横着存的照片换成小图')
  const { data, width, height } = pngPixels((await wc.capturePage(view)).toPNG())
  const [top, bottom] = [.25, .75].map(down => [...data.subarray((Math.round(height * down) * width + (width >> 1)) * 4).subarray(0, 3)])
  check(top[0] > 150 && top[2] < 80 && bottom[2] > 150 && bottom[0] < 80, '横着存的照片，小图没有转正', { top, bottom })
  return true
}

// What a picture is drawn from in every frame from now on, until told to stop: whether there is one to see, whether it
// is the picture's own file.
const record = `(() => {
  window.__pictureFrames = []
  const look = () => {
    if (!window.__pictureFrames) return
    if (${at('fit')}) window.__pictureFrames.push(${drawn('fit')})
    requestAnimationFrame(look)
  }
  look()
})()`
const recorded = '(() => { const frames = window.__pictureFrames; window.__pictureFrames = null; return frames })()'
// The copies kept from one opening to the next, each put back as `change` makes it. Without one they are only looked at
// and nothing is put: the page may have made one anew since it was read, and the old one would take its place (#918).
// One the page is just replacing is not there.
export const kept = change => `(async () => {
  const cache = await caches.open('hicanvas-picture-copies'), seen = []
  for (const request of await cache.keys()) {
    const answer = await cache.match(request)
    if (!answer) continue
    const was = { headers: Object.fromEntries(answer.headers), body: await answer.blob() }
    const { headers, body } = ${change ? `(${change})(was)` : 'was'}
    ${change ? 'await cache.put(request, new Response(body, { headers }))' : ''}
    seen.push({ ...headers, url: request.url, bytes: body.size ?? body.length })
  }
  return seen
})()`

// Someone else puts a video under a picture and takes it away: the picture goes to another band and back (./bands-smoke.mjs)
// while a copy of another size is being made, its own file not read since the board was opened, and is there all the time.
async function moved({ playwright }, { evaluate, until, upload, change, look }, src) {
  const z = .05, held = [], mine = url => url.pathname === src
  const isAbove = `Boolean(document.querySelector('[data-renderer-band^="above"] [data-shape-id="shape:fit"]'))`
  const props = { src: await upload(`data:video/mp4;base64,${film}`), name: 'film.mp4', w: 160, h: 90, mimeType: 'video/mp4', isAnimated: true }
  await playwright.route(mine, route => { held.push(route) })
  await evaluate(record)
  await look({ x: 200 / z - 10000, y: 160 / z - 10000, z })
  await until(() => held.length, '去读原图，做另一个大小的')
  await change([asset('fit-film', 'video', props),
    shape('fit-film', 'video', 10100, 10100, { props: { assetId: 'asset:fit-film', w: 160, h: 90, time: 0, playing: false, autoplay: false } }),
    { type: 'reorder_shapes', ids: ['shape:fit'], operation: 'front' }])
  await until(() => evaluate(isAbove), '图换到视频上面那段')
  await change([{ type: 'delete', ids: ['shape:fit-film'] }])
  await until(async () => !await evaluate(isAbove), '图换回来')
  const count = await evaluate('window.__pictureFrames.length')
  await until(() => evaluate(`window.__pictureFrames.length > ${count + 2}`), '换回来以后再看两帧')
  const frames = await evaluate(recorded), empty = frames.filter(one => one.count !== 1 || !one.there)
  check(!empty.length, '换到另一段时空了一帧', { empty: empty.length, frames: frames.length })
  await Promise.all(held.map(route => route.continue()))
  await playwright.unroute(mine)
  await until(async () => (await evaluate(drawn('fit'))).width === fitting(whole.w * z * await evaluate('devicePixelRatio')), '另一个大小的做好了换上')
  return frames.length
}

// The first time a picture is drawn from its own file at once, and from a copy when that is made. Opened again it is
// drawn from the copy kept, its own file is not read. A copy of another file than stands at the address now is drawn
// too, and gives way to a new one; for one that cannot be read the picture's own file stands in. Nobody is told.
async function openings(window, board, src) {
  const { wc, evaluate, until, look } = board
  const z = .125, wanted = fitting(whole.w * z * await evaluate('devicePixelRatio')), seen = {}
  let reads = 0
  window.playwright.on('request', one => { if (one.resourceType() === 'image' && one.url().endsWith(src)) reads++ })
  const settled = async (label, first) => {
    await until(async () => { const now = await evaluate(drawn('fit')); return now.there && !now.own && now.width === wanted }, `${label}：换成小图`)
    // It can be there between two frames: it has to be seen in some of those recorded.
    await until(() => evaluate('window.__pictureFrames.at(-3)?.there'), `${label}：画出来以后再看两帧`)
    const frames = await evaluate(recorded), from = frames.findIndex(one => one.there)
    const empty = frames.slice(from).filter(one => one.count !== 1 || !one.there)
    check(!empty.length, `${label}：画出来以后又空了一帧`, empty.slice(0, 3))
    check(first === undefined || frames[from].own === first, `${label}：头一眼画的不对`, frames[from])
    seen[label] = { empty: from, frames: frames.length, reads }
  }
  const again = async () => {
    reads = 0
    await window.loadURL(wc.getURL())
    await until(() => evaluate('window.__HICANVAS_RENDERER_PREVIEW__?.getState()?.ready'), '重新打开')
    await evaluate(record)
    await look({ x: 200 / z - 10000, y: 160 / z - 10000, z })
  }
  const mine = async () => (await evaluate(kept())).find(one => one.url.includes(`/${wanted}/${encodeURIComponent(src)}`))
  // Every picture is drawn from a copy, and those kept are the same a while later: none is put away any more.
  const allKept = async () => {
    for (const id of ['fit', 'fit-cut', 'fit-far', 'fit-turned']) {
      await until(async () => { const now = await evaluate(drawn(id)); return now.there && !now.own }, `${id} 换成小图`)
    }
    let before
    await until(async () => {
      const now = (await evaluate(kept())).map(one => one.url).sort().join(), same = now === before
      before = now
      if (!same) await delay(300)
      return same
    }, '小图都存好')
  }
  // The browser of the checks keeps nothing: what is stored goes with the last page that has it open. The app's own
  // does; here another page holds on to it.
  const holder = await window.context.newPage()
  await holder.goto(new URL('/__export_guard', wc.getURL()).href)
  await holder.evaluate(async () => { globalThis.held = await caches.open('hicanvas-picture-copies') })
  await settled('第一次打开', true)
  await until(mine, '小图存下来')
  await allKept()
  await evaluate(kept(`({ headers, body }) => ({ headers: { ...headers, 'x-mark': 'old' }, body })`))
  await again()
  await settled('再打开', false)
  check(!seen['再打开'].reads, '再打开时还是去读了原图', seen)
  check((await evaluate(kept())).every(one => one['x-mark']), '存着的又重做了一遍')
  seen.moved = await moved(window, board, src)
  await allKept()
  await evaluate(kept(`({ headers, body }) => ({ headers: { ...headers, 'x-file': '1' }, body })`))
  await again()
  await until(async () => { const now = await mine(); return now && now['x-file'] !== '1' }, '换过的重新存')
  await settled('原图换过')
  await allKept()
  await evaluate(kept(`({ headers }) => ({ headers, body: 'no picture' })`))
  await again()
  await settled('存着的坏了', true)
  check(seen['存着的坏了'].reads, '数不到读原图，“再打开”那条就不算数', seen)
  await until(async () => (await mine())?.bytes > 1000, '坏了的重新存')
  await holder.close()
  return seen
}

export async function picturesSmoke(window) {
  const board = await otherHand(window, 'image-import'), { evaluate, until, look } = board
  await look({ x: 200 / .125 - 10000, y: 160 / .125 - 10000, z: .125 })
  await evaluate(record)
  const src = await put(board), opened = await openings(window, board, src)
  await until(async () => (await evaluate(drawn('fit-moves'))).there, '会动的那张画出来')
  const moves = await evaluate(drawn('fit-moves'))
  check(moves.own && moves.width === whole.w, '其实会动的图也给缩成了不动的', moves)
  return { opened, near: await near(board), sizes: await sizes(board), zooming: await zooming(board), cropping: await cropping(board),
    upright: await upright(board), early: await early(board) }
}
