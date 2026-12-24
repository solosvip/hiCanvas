import assert from 'node:assert/strict'
import { zoomIn } from './shell-sharp-film.mjs'
import { base64 } from './video-data-grid-mp4.js'

// #943: a board with few shapes is drawn anew at each frame of a move, as ever, unless it is seen not to keep up: then it
// is held as a big board is (renderer/world.js, keep-up.js). What makes drawing the world anew dear on a dense board is
// made here, so that the check is the same on any machine: every time the world is drawn anew, DEAR ms are spent on the
// spot. Held, it is not drawn anew in a move. On a board of its own with a page to press into and a video, zoomed four
// times: at rest it then looks dot for dot as before, and the page and the video go on as they were.
const DEAR = 30
const page = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden}
body{background:repeating-linear-gradient(90deg,#000 0 2px,#fff 2px 4px)}
button{position:absolute;left:50px;top:25px;width:60px;height:40px;border:0;background:#c00}</style>
<button></button><script>const button=document.querySelector('button')
// Heard before anything else does: a double click on a page of this kind goes into it to edit its words, and a press or a
// key still reaches it there.
for (const [type, colour] of [['pointerdown','#00c'],['keydown','#0a0']]) addEventListener(type,()=>{button.style.background=colour},true)</script>`
const pause = ms => new Promise(done => setTimeout(done, ms))

// `count` frames, the camera dragged in each: there and back every 40 of them, so that a run of whole forties ends where
// it began.
const drag = (it, count) => it.shell.evaluate(`const board = document.querySelector('.hicanvas-new-editor-canvas'), list = []
  let last = await new Promise(requestAnimationFrame)
  for (let step = 0; step < count; step++) {
    const middle = { bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 2 }
    board.dispatchEvent(new WheelEvent('wheel', { ...middle, deltaX: step % 40 < 20 ? 4 : -4, deltaY: 0 }))
    const now = await new Promise(requestAnimationFrame)
    list.push(now - last)
    last = now
  }
  return list`, { count })
const middle = list => [...list].sort((one, other) => one - other)[list.length >> 1]
const held = it => it.shell.evaluate(`return document.querySelector('[data-renderer-carrier]').style.willChange === 'transform'`)

// Dragged away and left there until it is drawn anew, then back and left again.
async function awayAndBack(it) {
  for (const way of [4, -4]) {
    await it.shell.evaluate(`const board = document.querySelector('.hicanvas-new-editor-canvas')
      for (let step = 0; step < 20; step++) {
        const middle = { bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 2 }
        board.dispatchEvent(new WheelEvent('wheel', { ...middle, deltaX: way, deltaY: 0 }))
        await new Promise(requestAnimationFrame)
      }`, { way })
    await pause(1500)
  }
}
function differ(one, other) {
  assert.equal(one.data.length, other.data.length, '两张图大小不同')
  let count = 0, most = 0
  for (let at = 0; at < one.data.length; at += 4) {
    const apart = Math.max(...[0, 1, 2].map(part => Math.abs(one.data[at + part] - other.data[at + part])))
    if (apart) { count++; most = Math.max(most, apart) }
  }
  return { count, most }
}

export async function keptUp(it, { zoom, shoot, shootUntil }) {
  await it.next()
  const report = {}
  // Few shapes and quick to draw: never held.
  await drag(it, 120)
  assert.equal(await held(it), false, '两个方块的画板被托着走了')

  const [width, height] = await it.shell.evaluate('return [innerWidth, innerHeight]')
  // Placed by where it is to show in the window once zoomed: (left, top) there.
  const at = (left, top) => ({ x: width / 2 + (left - width / 2) / zoom, y: height / 2 + (top - height / 2) / zoom })
  const { revision } = await it.api(`/api/canvas${it.board}`)
  const { shapeId } = await it.api(`/api/canvas/html${it.board}`, 'POST', { expectedRevision: revision, htmlContent: page,
    fileName: 'kept.html', ...at(100, 90), displayWidth: 160, displayHeight: 90, avoidOverlap: false })
  assert.ok(shapeId, '网页没放上')
  const { assetUrl: src } = await it.api(`/api/canvas/reference${it.board}`, 'POST', { dataUrl: `data:video/mp4;base64,${base64}` })
  const film = { assetId: 'asset:kept', w: 80, h: 45, time: 0, playing: false, autoplay: false }
  await it.draw([{ type: 'put', record: { id: 'asset:kept', typeName: 'asset', type: 'video', meta: {},
    props: { src, name: 'kept.mp4', w: 320, h: 180, mimeType: 'video/mp4', isAnimated: true } } },
  { type: 'create_shape', id: 'shape:kept', shapeType: 'video', ...at(width - 420, 90), props: film }])
  const video = `document.querySelector('[data-shape-id="shape:kept"] video')`
  await it.until(() => it.shell.evaluate(`return document.querySelector('iframe[data-embed-content]') ? (${video}?.readyState ?? 0) : 0`),
    ready => ready >= 2, '网页和视频出来', 60000)
  await zoomIn(it)
  await pause(2000)
  await it.shell.evaluate(`window.keptLoads = 0
    document.querySelector('iframe[data-embed-content]').addEventListener('load', () => window.keptLoads++)`)
  await awayAndBack(it)
  const before = await shoot(it, 'kept-before')

  assert.equal(await held(it), false, '还没弄贵，画板就被托着走了')

  await it.shell.evaluate(`window.dear = new MutationObserver(records => {
      if (!records.some(record => record.target.hasAttribute('data-renderer-world'))) return
      for (const end = performance.now() + ${DEAR}; performance.now() < end;);
    })
    window.dear.observe(document.querySelector('[data-renderer-carrier]'), { subtree: true, attributeFilter: ['style'] })`)
  report.before = middle(await drag(it, 40))
  assert.ok(report.before >= DEAR, `画板不托着走时每帧该至少 ${DEAR} 毫秒，量到 ${report.before}`)
  await drag(it, 80)
  assert.equal(await held(it), true, `每帧 ${report.before} 毫秒，拖了 120 帧还没换成托着走`)
  report.after = middle(await drag(it, 80))
  assert.ok(report.after < DEAR, `换上托着走以后每帧仍要 ${report.after} 毫秒`)
  await awayAndBack(it)
  const after = await shoot(it, 'kept-after')
  report.apart = differ(before, after)
  assert.ok(report.apart.most <= 2, `停下以后和换之前不一样：${JSON.stringify(report.apart)}`)
  assert.equal(await held(it), true, '换上以后又换回去了')
  await it.shell.evaluate('window.dear.disconnect()')

  // Held, the page still takes the press and the key, and the video plays on.
  const [left, top] = await it.drawn(shapeId), spot = [left + 80 * zoom, top + 45 * zoom]
  const colour = name => shootUntil(it, name, async shot => {
    const start = shot.at(spot[0], spot[1] - 10 * zoom)
    return [...shot.data.subarray(start, start + 3)]
  }, () => true)
  const inside = () => it.shell.evaluate(`return document.querySelector('iframe[data-embed-content]').style.pointerEvents === 'auto'`)
  for (let tries = 0; tries < 3 && !await inside(); tries++) {
    await it.shell.click(...spot, { count: 2 })
    await it.until(inside, Boolean, '双击进网页', 3000).catch(() => {})
  }
  await it.until(inside, Boolean, '托着走时双击进网页')
  await it.shell.click(...spot)
  await it.until(() => colour('kept-pressed'), ([red, , blue]) => blue > 150 && red < 100, '托着走时网页里的按钮点得动')
  await it.shell.press('a', 0, [])
  await it.until(() => colour('kept-typed'), ([red, green, blue]) => green > 120 && red < 100 && blue < 100, '托着走时网页里打得进字')
  await it.shell.click(width - 60, height / 2)
  await it.until(inside, value => !value, '点空白出网页')
  const time = () => it.shell.evaluate(`return ${video}.currentTime`)
  await it.shell.evaluate(`const one = ${video}; one.loop = true; one.muted = true; await one.play()`)
  const start = await time()
  await drag(it, 40)
  assert.notEqual(await time(), start, '托着走时视频不走了')
  await it.shell.evaluate(`${video}.pause()`)
  assert.equal(await it.shell.evaluate('return window.keptLoads'), 0, '网页重新载入了')
  return report
}
