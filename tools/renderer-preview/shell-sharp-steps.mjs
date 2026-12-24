import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { pngPixels } from '../png-pixels.mjs'
import { drawnForAMoment, edgeShare } from './shell-sharp-drawn.mjs'
import { filmSharp } from './shell-sharp-film.mjs'
import { keptUp } from './shell-keep-up.mjs'
import { stayingSharp } from './shell-sharp-staying.mjs'
import { base64 } from './video-data-grid-mp4.js'

// #836: zoomed in, a board with a video or a web page on it is drawn at the size it shows, not magnified from a
// drawing at 100%, its pictures, the video among them, stay under the interface, and a frame that is faded is
// faded as one. What lies over the shapes is as sharp (#846): the icon of a link, and the line that shows what a
// shape dragged is in line with; and what is drawn there for a moment (#878, ./shell-sharp-drawn.mjs). So is what a
// web page shows, though something moves on it (#847). Only the window itself shows any of it: a picture the web view
// takes of its page draws it anew, not as the system puts the layers together, and so do Playwright's.
// The board is opened at 100% with everything in the middle and zoomed four times about the middle, so that
// what then covers the window lay clear of the toolbars before.
const zoom = 4, side = 100, stripe = 2, lower = 6

const chunk = (kind, data) => {
  const out = Buffer.alloc(data.length + 12)
  out.writeUInt32BE(data.length)
  out.write(kind, 4)
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, data.length + 8)), data.length + 8)
  return out
}
// Black and white upright stripes, each `stripe` points of the board wide, two image pixels to a screen pixel.
function stripes() {
  const size = side * zoom * 2, wide = stripe * zoom * 2, header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8
  header[9] = 0
  const row = Buffer.from([0, ...Array.from({ length: size }, (_, x) => Math.floor(x / wide) % 2 ? 255 : 0)])
  return { size, png: Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: size }, () => row)))), chunk('IEND', Buffer.alloc(0))]) }
}
// A page of the same stripes, and something that moves on it.
const moving = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%}
body{background:repeating-linear-gradient(90deg,#000 0 ${stripe}px,#fff ${stripe}px ${stripe * 2}px)}
i{display:block;width:20px;height:6px;background:#ef3800;animation:go 1s linear infinite alternate}@keyframes go{to{transform:translateX(30px)}}</style><i></i>`

async function add(it, [width, height]) {
  const upload = async dataUrl => (await it.api(`/api/canvas/reference${it.board}`, 'POST', { dataUrl })).assetUrl
  const drawn = stripes()
  const picture = await upload(`data:image/png;base64,${drawn.png.toString('base64')}`)
  const src = await upload(`data:video/mp4;base64,${base64}`)
  assert.ok(picture && src, '条纹图和片子没传上')
  const asset = (id, type, props) => ({ type: 'put', record: { id: `asset:${id}`, typeName: 'asset', type, meta: {}, props } })
  // Placed by where it is to show in the window once zoomed: (left, top) there.
  const shape = (id, shapeType, left, top, props, meta) => ({ type: 'create_shape', id: `shape:${id}`, shapeType,
    x: Math.round(width / 2 + (left - width / 2) / zoom), y: Math.round(height / 2 + (top - height / 2) / zoom), props, ...(meta && { meta }) })
  const inside = (id, shapeType, x, y, props) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, parentId: 'shape:faded', x, y, props })
  const image = { assetId: 'asset:stripes', w: side, h: side }, film = { assetId: 'asset:film', time: 0, playing: false, autoplay: false }
  const url = `data:text/html;charset=utf-8,${encodeURIComponent(moving)}`
  const operations = [
    asset('stripes', 'image', { src: picture, name: 'stripes.png', w: drawn.size, h: drawn.size, mimeType: 'image/png', isAnimated: false }),
    asset('film', 'video', { src, name: 'film.mp4', w: 320, h: 180, mimeType: 'video/mp4', isAnimated: true }),
    // Under everything, and over the whole window once zoomed: the toolbars are then over it.
    shape('ground', 'geo', -40, -40, { w: width / zoom + 20, h: height / zoom + 20, fill: 'fill', color: 'violet' }),
    shape('under', 'image', 60, 80, image),
    // Over the foot of the window once zoomed, where the toolbar at the bottom is.
    shape('film', 'video', width / 2 - 160, height - 150, { w: 80, h: 45, ...film }),
    shape('page', 'embed', width / 2 - 80, 120, { w: 40, h: 30, url }, { cowartHtmlDraft: true }),
    shape('over', 'image', width - 460, 80, image),
    // Faded to half, with a video in it and a plain box over half of the video and as much beside it.
    shape('faded', 'frame', 80, 520, { w: 90, h: 40 }),
    inside('faded-film', 'video', 5, 5, { w: 50, h: 28, ...film }),
    inside('faded-box', 'geo', 30, 10, { w: 50, h: 15, dash: 'solid', fill: 'fill', color: 'green' }),
    { type: 'update', id: 'shape:faded', changes: { opacity: .5 } },
    // One with a link, longer than its link can be pressed, and one a little lower that its top can be lined up
    // with, and nothing else of it.
    shape('linked', 'geo', width / 2 - 120, 270, { w: 24, h: 60, dash: 'solid', url: 'https://example.invalid/link' }),
    shape('beside', 'geo', width / 2 + 40, 270 + lower * zoom, { w: 24, h: 21, dash: 'solid' }),
  ]
  await it.draw(operations)
}

// The window as it is on the screen, and where a point of its page is in that picture.
async function shoot(it, name) {
  const window = await it.canvasWindow(), file = join(it.output, `${name}.png`)
  execFileSync('screencapture', ['-x', '-o', '-l', String(window.id), file], { timeout: 20000 })
  const picture = pngPixels(readFileSync(file)), scale = picture.width / window.frame[2]
  const bar = window.frame[3] - await it.shell.evaluate('return innerHeight')
  return { ...picture, scale, bar, at: (x, y) => (Math.round((y + bar) * scale) * picture.width + Math.round(x * scale)) * 4 }
}

// The window once nothing in it changes any more (#884): pictures are taken until two in a row are the same all over,
// but for the page in the board, which never stops moving. The first is taken `after` so long: the board is drawn
// anew at its size 120 ms after the last step of a zoom, and what that covers or blurs shows with it. What still
// changes after four seconds fails the check.
async function shootStill(it, name, after = 300) {
  await pause(after)
  const [left, top, wide] = await it.drawn('shape:page'), high = wide * 30 / 40
  const same = (a, b) => {
    const from = Math.floor(left * a.scale) * 4, to = Math.ceil((left + wide) * a.scale) * 4, row = a.width * 4
    const equal = (start, end) => a.data.subarray(start, end).equals(b.data.subarray(start, end))
    for (let y = 0; y < a.data.length / row; y++) {
      const down = y / a.scale - a.bar, beside = down >= top - 1 && down <= top + high + 1
      if (!(beside ? equal(y * row, y * row + from) && equal(y * row + to, (y + 1) * row) : equal(y * row, (y + 1) * row))) return false
    }
    return true
  }
  let last = await shoot(it, name)
  for (const end = Date.now() + 4000; Date.now() < end;) {
    const next = await shoot(it, name)
    if (next.data.length === last.data.length && same(last, next)) return next
    last = next
  }
  throw new Error(`等不到：画面停稳（${name}，四秒里没有两张一样的）`)
}

// What `measure` reads off the window, once it is `good`: the board is drawn anew at its size 120 ms after the last step
// of a zoom, soft until then, and later on a busy Mac. Three seconds at most, and what it read last is then what is held
// against the limits below: what stays soft is found out.
async function shootUntil(it, name, measure, good) {
  await pause(150)
  for (const end = Date.now() + 3000; ;) {
    const shot = await shoot(it, name), got = await measure(shot).catch(error => error), read = !(got instanceof Error)
    if (read && good(got) || Date.now() > end) {
      if (read) return got
      throw got
    }
  }
}

// The steepest step from a pixel to the next in each row of a shape's picture, averaged: at its size the edge of
// a stripe falls within one or two pixels (255, or half of it each); magnified from 100% it takes four or more.
async function steepest(it, shot, id, [wide, high] = [side * zoom, side * zoom]) {
  const [left, top, shown] = await it.drawn(id), { width, data, scale, bar } = shot
  assert.ok(Math.abs(shown - wide) < 8, `画板没放大到 ${zoom} 倍：${id} 显示宽 ${shown}`)
  let sum = 0, rows = 0
  for (let y = Math.ceil((top + bar + 8) * scale); y < (top + bar + high - 8) * scale; y += 2) {
    let steep = 0
    for (let x = Math.ceil((left + 8) * scale); x < (left + shown - 8) * scale; x++) {
      steep = Math.max(steep, Math.abs(data[(y * width + x + 1) * 4] - data[(y * width + x) * 4]))
    }
    sum += steep
    rows++
  }
  assert.ok(rows > 40, `量不到 ${id}：它不在窗口里`)
  return Math.round(sum / rows)
}

// The share of the buttons' pixels that are not as they were before the zoom.
function changed(before, after, boxes) {
  let different = 0, all = 0
  for (const [left, top, wide, high] of boxes) {
    for (let y = top + 6; y < top + high - 6; y++) {
      for (let x = left + 6; x < left + wide - 6; x++) {
        const a = before.at(x, y), b = after.at(x, y)
        if ([0, 1, 2].some(channel => Math.abs(before.data[a + channel] - after.data[b + channel]) > 24)) different++
        all++
      }
    }
  }
  assert.ok(all > 2000, '量不到工具条')
  return Math.round(different / all * 1000) / 1000
}

// The plain box in the faded frame, along its middle: how far its colour over the video is from its colour beside
// it (`through`, none when the frame is faded as one); and for that to say something, how far the video itself is
// from it (`video`), and how even the box is (`even`).
async function showsThrough(it, shot) {
  const [left, top] = await it.shell.evaluate(`const box = document.querySelector('[data-shape-id="shape:faded-film"]').getBoundingClientRect()
    return [box.left, box.top]`)
  // By where it is in the window, from the left of the video: the video is 0 to 50 of the board, the box 25 to 75.
  const along = (from, to) => Array.from({ length: 8 }, (_, i) => {
    const at = shot.at(left + (from + (to - from) * (i + 1) / 9) * zoom, top + 12.5 * zoom)
    return [...shot.data.subarray(at, at + 3)]
  })
  const [plain, ...rest] = along(50, 75), far = list => Math.max(...list.flatMap(one => one.map((value, channel) => Math.abs(value - plain[channel]))))
  return { through: far(along(25, 50)), video: far(along(0, 25)), even: far(rest) }
}

// The icon of the link: at its size the edge of a stroke takes one or two pixels; magnified from 100%, four or more.
const iconEdges = async (it, shot) => edgeShare(shot, await it.shell.evaluate(`const icon = document.querySelector('[data-shape-link="shape:linked"] svg')
  const { left, top, width, height } = icon.getBoundingClientRect()
  return { left, top, width, height }`), '链接图标')

// A line of a point and a half, clear and solid.
const clearGuide = ({ wide, strongest }) => wide > 1.3 && wide < 1.7 && strongest > .7

// `linked` dragged down until its top is in line with `beside`, and held: across the line between the two, how wide
// it is in points, all its rows together, and how much of its colour the strongest row has.
async function guide(it) {
  const box = id => it.shell.evaluate(`const { left, top, right, height } = document.querySelector('[data-shape-id="shape:${id}"]').getBoundingClientRect()
    return { left, top, right, height }`)
  const { top, right, height } = await box('linked'), beside = await box('beside'), held = { modifiers: ['command'] }
  // By the foot of its edge: it has no fill, and higher up a press is on the link.
  const x = right - 1, y = top + height - 5 * zoom, far = lower * zoom
  await it.shell.mouse('move', x, y)
  await it.shell.mouse('down', x, y)
  for (let step = 1; step <= 8; step++) {
    await it.shell.mouse('drag', x, y + far * step / 8, held)
    await pause(60)
  }
  await it.until(() => it.shell.evaluate(`return document.querySelectorAll('[data-snap-guide]').length`), count => count > 0, '拖着对齐时画出吸附线')
  const ink = await it.shell.evaluate(`const line = document.querySelector('[data-snap-guide]')
    return getComputedStyle(line).backgroundColor.match(/[0-9.]+/g).slice(0, 3).map(Number)`)
  const across = shot => {
    const reach = 5 * shot.scale, column = Math.round(((right + beside.left) / 2) * shot.scale) / shot.scale
    const rows = Array.from({ length: reach * 2 + 1 }, (_, i) => {
      const at = shot.at(column, beside.top + (i - reach) / shot.scale)
      return [...shot.data.subarray(at, at + 3)]
    })
    const along = ink.map((value, channel) => value - rows[0][channel]), long = along.reduce((sum, value) => sum + value * value, 0)
    const shares = rows.map(row => row.reduce((sum, value, channel) => sum + (value - rows[0][channel]) * along[channel], 0) / long)
    const two = value => Math.round(value * 100) / 100
    return { wide: two(shares.reduce((sum, share) => sum + share, 0) / shot.scale), strongest: two(Math.max(...shares)) }
  }
  const read = await shootUntil(it, 'guide', async shot => across(shot), clearGuide)
  await it.shell.mouse('up', x, y + far, held)
  return read
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

export async function sharpSteps(it) {
  await it.shell.showOpaque()
  await add(it, await it.shell.evaluate('return [innerWidth, innerHeight]'))
  await it.until(() => it.shell.evaluate(`return [document.querySelectorAll('[data-shape-id] iframe').length,
    [...document.querySelectorAll('[data-shape-id] video')].filter(video => video.readyState >= 2).length,
    [...document.querySelectorAll('[data-shape-type="image"] img')].filter(img => img.complete && img.naturalWidth).length]`),
    ([frames, videos, pictures]) => frames === 1 && videos === 2 && pictures === 2, '两个视频、网页框和两张条纹图都画出来')
  // Every button of the toolbars in sight, but the one that says how far the board is zoomed: its words change.
  // The one that skips to the board waits outside the window for the keyboard.
  const buttons = await it.shell.evaluate(`return [...document.querySelectorAll('.ui-layout button')]
    .filter(button => !button.textContent.includes('%')).map(button => button.getBoundingClientRect())
    .filter(box => box.width > 16 && box.height > 16 && box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight)
    .map(box => [box.left, box.top, box.width, box.height].map(Math.round))`)
  await pause(300)
  const before = await shoot(it, 'at-100')
  // Four times about the middle, a step of a pinch to a frame.
  await it.shell.evaluate(`const board = document.querySelector('.hicanvas-new-editor-canvas')
    for (let step = 0; step < 18; step++) {
      const at = { clientX: innerWidth / 2, clientY: innerHeight / 2 }
      board.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -8, ...at }))
      await new Promise(requestAnimationFrame)
    }`)
  const read = await shootUntil(it, 'at-400', async after => ({ under: await steepest(it, after, 'shape:under'),
    over: await steepest(it, after, 'shape:over'), page: await steepest(it, after, 'shape:page', [40 * zoom, 30 * zoom]),
    covered: changed(before, after, buttons), buttons: buttons.length,
    faded: await showsThrough(it, after), link: await iconEdges(it, after) }),
  ({ under, over, page, link, faded }) => under > 100 && over > 100 && page > 100 && link > .5 && faded.video > 30)
  read.guide = await guide(it)
  read.moment = await drawnForAMoment(it, { shoot, shootStill, shootUntil })
  for (const where of ['under', 'over', 'page']) {
    assert.ok(read[where] > 100, `${where}：放大到 ${zoom} 倍后是糊的，边缘最陡处只有 ${read[where]}`)
  }
  assert.ok(read.covered < .02, `放大后画面盖住了工具条：按钮上有 ${read.covered} 的像素变了`)
  assert.ok(read.faded.video > 30 && read.faded.even <= 6, `半透明画框里的视频或盖着它的色块没画出来，量不到 ${JSON.stringify(read.faded)}`)
  assert.ok(read.faded.through <= 6, `半透明画框里，盖住视频的色块后面透出了视频 ${JSON.stringify(read.faded)}`)
  assert.ok(read.link > .5, `放大到 ${zoom} 倍后链接图标是糊的：边缘最陡的一步只有深浅差的 ${read.link}`)
  assert.ok(clearGuide(read.guide),
    `吸附线该是清楚的 1.5 像素宽，量到 ${JSON.stringify(read.guide)}`)
  // The edge of a trail, a round dot's, takes a pixel or two.
  const { brush, laser, eraser, scribble, crop, words, writing } = read.moment
  const soft = Object.entries({ brush, laser, eraser, scribble }).filter(([, points]) => points > 2)
  assert.deepEqual(soft, [], `放大到 ${zoom} 倍后这几样的边是糊的（从一边到另一边隔着几个点）：${JSON.stringify(read.moment)}`)
  assert.ok(crop > .5, `放大到 ${zoom} 倍后裁剪时外面的淡图是糊的：${JSON.stringify(read.moment)}`)
  assert.ok(writing > words * .8, `放大到 ${zoom} 倍后正在改的字比放着的糊：${JSON.stringify(read.moment)}`)
  read.film = await filmSharp(it, { page: moving, zoom, shoot, shootUntil, steepest })
  read.staying = await stayingSharp(it, { zoom, shootUntil, steepest })
  read.kept = await keptUp(it, { zoom, shoot, shootUntil })
  return read
}
