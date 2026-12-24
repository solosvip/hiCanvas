import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pngPixels } from '../png-pixels.mjs'
import { asset, otherHand, shape } from './other-hand.mjs'
import { drawn, fitting, poster, whole } from './pictures-smoke.mjs'

// #809: a picture drawn from its copy (./pictures-smoke.mjs) looks on the screen as it does drawn from itself: as clear,
// and in the same colours, also where they change from each point to the next. On a Mac, where the system makes the
// copies and draws them as it does for the app: Linux's WebKit leaves out points of any picture it makes smaller.

// Red and white, then red and green, a line of points each: their middle is paler in the wide colours of the screen.
const lines = `(() => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 }), pen = canvas.getContext('2d')
  for (let y = 0; y < 1024; y++) { pen.fillStyle = y % 2 ? '#ff0000' : y < 512 ? '#ffffff' : '#00a000'; pen.fillRect(0, y, 1024, 1) }
  return canvas.toDataURL('image/png')
})()`

// How far two shots of one place are apart on average, of 255.
const away = (a, b) => a.data.reduce((sum, value, i) => sum + Math.abs(value - b.data[i]), 0) / (a.data.length * 3 / 4)
// How much a point differs from the next along the rows, all of it together: less in a softer picture.
function edges({ data, width }) {
  let steps = 0
  for (let i = 0; i + 4 < data.length; i++) if (i % 4 !== 3 && (i >> 2) % width !== width - 1) steps += Math.abs(data[i] - data[i + 4])
  return steps
}

const shown = id => `[...document.querySelectorAll('[data-shape-id="shape:${id}"] img')].find(img => img.style.display !== 'none')`
const place = id => `(() => {
  const r = document.querySelector('[data-shape-id="shape:${id}"]').getBoundingClientRect()
  return { x: Math.ceil(r.x), y: Math.ceil(r.y), width: Math.floor(r.width) - 1, height: Math.floor(r.height) - 1 }
})()`
// The picture takes the place of what is drawn; answers with what was there.
const swapped = (id, src) => `(async () => {
  const img = ${shown(id)}, was = img.src
  img.src = ${JSON.stringify(src)}
  await img.decode()
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
  await new Promise(done => setTimeout(done, 300))
  return was
})()`

export async function copiesSmoke(window, output) {
  const { wc, evaluate, until, upload, change, look } = await otherHand(window, 'videos')
  const points = await evaluate('devicePixelRatio'), seen = []
  async function put(name, drawing, size, y) {
    const src = await upload(drawing)
    await change([asset(name, 'image', { src, name, ...size, mimeType: 'image/png', isAnimated: false }),
      shape(name, 'image', 10000, y, { props: { assetId: `asset:${name}`, ...size } })])
    return { name, src, size, y }
  }
  async function held({ name, src, size, y }, z) {
    const wanted = fitting(size.w * z * points)
    await look({ x: 200 / z - 10000, y: 160 / z - y, z })
    await until(async () => { const now = await evaluate(drawn(name)); return now.there && now.width === wanted }, `${name} ${z} 倍换成 ${wanted}`)
    const rect = await evaluate(place(name)), shot = async () => (await wc.capturePage(rect)).toPNG()
    const copy = await shot(), was = await evaluate(swapped(name, src)), own = await shot()
    await evaluate(swapped(name, was))
    await writeFile(join(output, `${name}-${wanted}-copy.png`), copy)
    await writeFile(join(output, `${name}-${wanted}-own.png`), own)
    const [a, b] = [pngPixels(copy), pngPixels(own)]
    seen.push({ name, width: wanted, away: Math.round(away(a, b) * 100) / 100, edges: Math.round(edges(a) / edges(b) * 1000) / 1000 })
  }
  const words = await put('poster', await evaluate(poster), whole, 10000)
  for (const z of [.05, .1, .14, .2, .3]) await held(words, z)
  const striped = await put('lines', await evaluate(lines), { w: 1024, h: 1024 }, 14000)
  for (const z of [.1, .2, .3]) await held(striped, z)
  // Words and fine strokes must come out nearly point for point. The stripes, the worst there is, may ripple faintly; in
  // the wide colours of the screen they are 17 apart.
  const same = one => one.name === 'lines' ? one.away < 6 : one.away < 2 && one.edges > .93
  if (!seen.every(same)) throw new Error(`图片检查：用小图画出来和用原图不一样 ${JSON.stringify(seen)}`)
  return { seen }
}
