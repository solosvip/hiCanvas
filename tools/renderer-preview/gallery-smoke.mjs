import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { resolveEmbedUrl } from '../../model/index.js'
import { layoutText, measureText } from '../../renderer/geometry.js'
import { pngPixels, bgra } from '../png-pixels.mjs'
import { externalSamples } from './external-samples.js'
import { caseClock, everyStage } from './native-part.mjs'
import { countSections, editingGalleries, galleryCounts, strokeGalleries, walkedByOwnCheck } from './smoke-sections.mjs'
import { cameraLayoutProbe } from './camera-layout-guard.mjs'
import { checkCameraGeometry } from './camera-geometry-guard.mjs'
import { checkOpaqueBorderCut } from './clip-negative-guard.mjs'
import { textLayoutCorpus } from './text-layout-corpus.js'
import { cameraSmoke } from './camera-smoke.mjs'
import { selectionSmoke } from './selection-smoke.mjs'
import { minimapSmoke } from './minimap-smoke.mjs'
import { keyboardSmoke } from './keyboard-smoke.mjs'
import { checkShapeCompositing } from './compositing-guard.mjs'
import { frameTitlesFollowZoom } from './frame-title-zoom.mjs'
import { imageSmoke } from './image-smoke.mjs'
import { creationSmoke } from './creation-smoke.mjs'
import { connectionSmoke } from './connection-smoke.mjs'
import { noteSmoke } from './note-smoke.mjs'
import { prepareVideoProbe, videoSmoke } from './video-smoke.mjs'
import { untilDrawn } from './wait-ready.mjs'

// The gallery window of the browser regression (tools/renderer-smoke.mjs) in WebKit (#718, #622): each
// count, gallery, stroke gallery and editing gallery of its share in a window of its own.

const check = (condition, message) => { if (!condition) throw new Error(message) }
const run = (window, code) => window.webContents.executeJavaScript(code)
const state = window => run(window, 'window.__HICANVAS_RENDERER_PREVIEW__?.getState()')
const probe = (window, module, call) => run(window, `import('/tools/renderer-preview/${module}.js').then(module => module.${call})`)
const nextFrames = 'new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))'

async function until(predicate) {
  const end = Date.now() + 30000
  while (Date.now() < end) { const value = await predicate(); if (value) return value; await delay(20) }
  throw new Error('等待渲染器就绪超时。')
}
const waited = window => untilDrawn(code => run(window, code), 30000)
const camera = window => run(window, 'window.__HICANVAS_RENDERER_PREVIEW__.getCamera()')
const picture = async (window, output, name) => writeFile(join(output, name), (await window.webContents.capturePage()).toPNG())

const screenshot = png => { const image = pngPixels(png); return { toBitmap: () => bgra(image) } }

// The size of the page, waited for: WebKit's window does not say when it has drawn at the new one.
async function resize(window, width, height) {
  await window.setContentSize(width, height)
  await until(async () => await run(window, `innerWidth === ${width} && innerHeight === ${height}`))
  await run(window, nextFrames)
}

// A provider's page a frame asks for sends the frame on to the local fake page, which is then the
// preview's own: the external probe reads into it. Playwright cannot redirect the request itself in WebKit.
async function providerPages(origin) {
  const sources = new Map(externalSamples.flatMap(sample => {
    const src = resolveEmbedUrl(sample.input)?.src
    return src ? [[new URL(src).href.split('#')[0], sample.id]] : []
  }))
  const fake = await readFile(new URL('./fake-embed.html', import.meta.url), 'utf8')
  const simulated = []
  const serve = window => window.context.route(url => sources.has(url.href.split('#')[0]), route => {
    const request = route.request()
    if (!request.isNavigationRequest() || request.frame() === window.playwright.mainFrame()) return route.fallback()
    const service = sources.get(request.url().split('#')[0])
    const local = `${origin}/tools/renderer-preview/fake-embed.html?service=${service}`
    simulated.push({ service, source: request.url(), referer: request.headers().referer, local })
    // A player in the content host's page (#781) is answered with the fake page itself: that page frames only HTTPS.
    const hosted = request.frame().parentFrame()?.url().startsWith('http://embed.localhost:')
    const body = hosted ? fake : `<script>location.replace(${JSON.stringify(local)})</script>`
    return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body })
  })
  return { serve, simulated, origins: [...new Set([...sources.keys()].map(source => new URL(source).origin))] }
}

// The embed probes ask each frame who it is until it answers, and check that they cannot reach into a
// generated page: WebKit says so in the console, where Chromium says nothing. Taken out of the errors by
// their exact words, only for the addresses of generated pages and of the sampled providers (their
// frames are not the preview's until the fake page arrives), and kept with the section's sample.
export function frameProbeSaid(errors, from, own, providerOrigins) {
  const literal = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const generated = 'http://[a-f0-9]{48}\\.localhost:\\d+', stranger = [generated, ...providerOrigins.map(literal)].join('|')
  const unready = new RegExp(`^Unable to post message to ${generated}\\. Recipient has origin ${literal(own)}\\.\\s*$`)
  const refused = new RegExp(`^Uncaught Blocked a frame with origin "http:[^"]*127\\.0\\.0\\.1:\\d+" from accessing a frame with origin "(${stranger})"\\.`)
  const fresh = errors.slice(from), said = fresh.filter(message => unready.test(message) || refused.test(message))
  errors.splice(from, fresh.length, ...fresh.filter(message => !said.includes(message)))
  return said
}

// A navigating frame may not have parsed its root yet. Exercise that state deliberately; a failure
// inside the frame would still reach the console and must not be hidden by the readiness loop.
async function embedInstances(createWindow, window) {
  const instanceReady = '!!document.documentElement?.dataset.instance'
  // A side window, so the section's stays the one pictured when something fails.
  const pending = await createWindow('embed-readiness', { requests: [], executions: [] })
  try {
    await pending.loadURL('data:text/html,<html></html>')
    await run(pending, "document.documentElement.dataset.instance='ready';void 0")
    check(await run(pending, instanceReady) === true, '已就绪的实例没有被识别')
    await run(pending, 'document.documentElement.remove();void 0')
    check(await run(pending, instanceReady) === false, '未解析根节点的实例不得就绪')
  } finally { await pending.destroy() }
  // A frame that never loaded has nothing to answer with: each is given two seconds.
  const asked = frame => Promise.race([frame.evaluate(instanceReady).catch(() => false), delay(2000, false)])
  await until(async () => (await Promise.all(window.playwright.mainFrame().childFrames().map(asked))).filter(Boolean).length === 3)
}

async function countSection(window, initial, count, output) {
  const images = count / 5
  check(initial.renderedShapes === count && initial.imageCount === images && initial.decodedImages === images, `元素/图片数量不符：${JSON.stringify(initial)}`)
  await picture(window, output, `${count}-elements.png`)
  const cameraGeometry = await checkCameraGeometry(window.webContents, count, { directory: output, label: `${count}-clip`, failureOnly: true })
  window.webContents.sendInputEvent({ type: 'mouseWheel', x: 640, y: 400, deltaX: 20, deltaY: 30, canScroll: true })
  const pan = await until(async () => { const value = await camera(window); return value.x !== initial.camera.x && value })
  window.webContents.sendInputEvent({ type: 'mouseWheel', x: 640, y: 400, deltaX: 0, deltaY: -40, modifiers: ['control'], canScroll: true })
  const zoom = await until(async () => { const value = await camera(window); return value.z !== pan.z && value })
  console.log(`${count} 元素与 ${initial.decodedImages} 张图片通过；真实滚轮平移/缩放通过。`)
  return { initial, pan, zoom, cameraGeometry }
}
// What a section asks of its board of so many elements (smoke-sections.mjs `countSections`).
const asked = {
  board: countSection,
  // Its words: how they are scaled, drawn and laid out. Formatted ones are the text check's (rich-text-smoke.mjs), which
  // runs wherever this does.
  scaling: async window => ({
    scalingDispatch: await probe(window, 'scale-render-probe', 'runScaleRenderProbe()'), lifecycle: await probe(window, 'probe', 'runLifecycleProbe()'),
  }),
  words: async window => ({ text: await probe(window, 'text-probe', 'runTextProbe()'), fonts: await probe(window, 'font-probe', 'runFontProbe()') }),
  layout: async window => {
    const corpus = JSON.stringify(textLayoutCorpus(measureText, layoutText))
    return { textLayout: await probe(window, 'text-layout-probe', `runTextLayoutProbe(${corpus})`) }
  },
  camera: async (window, initial, count, output) => ({ camera: await cameraSmoke(window, output) }),
  selection: async (window, initial, count, output) => ({ selection: await selectionSmoke(window, output) }),
  keys: async (window, initial, count, output) => ({ keyboard: await keyboardSmoke(window, output) }),
  minimap: async (window, initial, count, output) => ({ minimap: await minimapSmoke(window, output) }),
  // The pixel gate refuses one CSS pixel really cut off: the proof that its passes mean something.
  cut: async (window, initial, count, output) => ({
    opaqueBorderCut: await checkOpaqueBorderCut(window.webContents, { directory: output, label: 'opaque-one-css-cut', failureOnly: true }, screenshot),
  }),
  still: async window => ({ cameraLayout: await cameraLayoutProbe(window) }),
  selected: async window => ({ cameraLayout: await cameraLayoutProbe(window, true) }),
  painting: async (window, initial, count) => ({ compositing: await checkShapeCompositing(window, count) }),
  titles: async window => ({ frameTitles: await frameTitlesFollowZoom(window) }),
}

async function gallerySection({ createWindow, errors, providerOrigins, simulated }, window, initial, gallery, output) {
  const before = errors.length, count = galleryCounts[gallery]
  const type = gallery === 'images' ? 'image' : gallery.startsWith('note-') ? 'note' : gallery === 'frame-titles' ? 'frame' : 'geo'
  const complete = gallery === 'embeds' ? initial.counts.embed === 6 && initial.counts.bookmark === 1
    : gallery === 'bookmarks' ? initial.counts.bookmark === 9
      : gallery === 'external' ? initial.counts.embed === 18 : count === null || initial.counts[type] === count
  check(initial.renderedShapes === initial.count && complete, '图鉴元素未完整绘制')
  if (gallery === 'embeds') await embedInstances(createWindow, window)
  await picture(window, output, `${gallery}-gallery.png`)
  // The images gallery holds an animated GIF whose frames change between the
  // clip pixel captures. Pause it with the gallery's own reduce-motion control
  // for this check only, then resume so imageSmoke still sees it play.
  const pauseImages = async paused => {
    const box = `document.querySelector('[data-image-action="reduce-motion"]')`
    const toggled = await run(window, `(() => { const box = ${box}; if (box.checked !== ${paused}) box.click(); return box.checked })()`)
    check(toggled === paused, '图片图鉴的减少动画开关没有切换')
    if (paused) await until(() => run(window, `Boolean(document.querySelector('[data-image-static="ready"]'))`))
  }
  if (gallery === 'images') await pauseImages(true)
  const cameraGeometry = await checkCameraGeometry(window.webContents, initial.count, { directory: output, label: `${gallery}-clip`, failureOnly: true })
  if (gallery === 'images') await pauseImages(false)
  const images = gallery === 'images' ? await imageSmoke(window, output) : undefined
  const geometry = gallery === 'shapes' ? await probe(window, 'geo-probe', 'runGeoProbe()') : undefined
  const handDrawn = gallery === 'draw' ? await probe(window, 'hand-drawn-probe', 'runHandDrawnProbe()') : undefined
  const embeds = gallery === 'embeds' ? await probe(window, 'embed-probe', 'runEmbedProbe()') : undefined
  const notes = gallery === 'note-layout' ? await probe(window, 'note-probe', 'runNoteProbe()') : undefined
  const titles = gallery === 'frame-titles' ? await probe(window, 'note-probe', 'runFrameTitleProbe()') : undefined
  const painted = ['note-colors', 'note-text', 'note-whitespace'].includes(gallery)
  const notePaint = painted ? await probe(window, 'note-probe', `checkNoteGallery('${gallery}')`) : undefined
  const bookmarks = gallery === 'bookmarks' ? await probe(window, 'bookmark-probe', 'runBookmarkProbe()') : undefined
  const external = gallery === 'external' ? await probe(window, 'external-probe', 'runExternalProbe()') : undefined
  // YouTube is asked for its player by the content host's page, and told that it is shown there (#781).
  const told = one => one.service === 'G13' && /^http:\/\/embed\.localhost:\d+\/$/.test(one.referer)
  if (gallery === 'external') await until(() => simulated.some(told))
  const framed = gallery === 'embeds' || gallery === 'external'
  const said = framed ? frameProbeSaid(errors, before, new URL(window.webContents.getURL()).origin, providerOrigins) : undefined
  if (['embeds', 'bookmarks', 'external'].includes(gallery)) {
    await resize(window, 390, 800)
    await run(window, `window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x: 15, y: 180, z: ${gallery === 'external' ? .13 : .26}})`)
    await delay(100)
    await picture(window, output, `${gallery}-narrow.png`)
  }
  const connections = gallery === 'bindings' ? await probe(window, 'arrow-probe', 'runConnectionProbe()') : undefined
  return { gallery, initial, images, geometry, embeds, said, bookmarks, external, connections, handDrawn, notes, titles, notePaint, cameraGeometry }
}

async function strokeSection(window, initial, gallery, output) {
  check(initial.renderedShapes === initial.count && initial.counts.draw + initial.counts.highlight > 0, '笔迹图鉴未完整绘制')
  const capture = await window.webContents.capturePage()
  await writeFile(join(output, `${gallery}-gallery.png`), capture.toPNG())
  const cameraGeometry = await checkCameraGeometry(window.webContents, initial.count, { directory: output, label: `${gallery}-clip`, failureOnly: true })
  let overlaps
  if (gallery === 'stroke-highlights') {
    const size = capture.getSize(), bytes = capture.toBitmap(), ratio = size.width / 1280
    overlaps = Array.from({ length: 4 }, (_, col) => {
      const x = (130 + col * 280 + initial.camera.x) * initial.camera.z, y = (600 + initial.camera.y) * initial.camera.z
      const offset = (Math.round(y * ratio) * size.width + Math.round(x * ratio)) * 4
      return [bytes[offset + 2], bytes[offset + 1], bytes[offset]]
    })
    const expected = [87, 188, 181], close = rgb => rgb.every((value, i) => Math.abs(value - expected[i]) <= 2)
    check(overlaps.every(close), `荧光笔全局叠色顺序或透明度不符：${JSON.stringify(overlaps)}`)
  }
  const strokes = gallery === 'stroke-styles' ? await probe(window, 'stroke-probe', 'runStrokeProbe()') : undefined
  return { gallery, initial, strokes, overlaps, cameraGeometry }
}

// The editing galleries: each one's own walk over its board.
const editing = {
  creation: async (window, output) => ({ creation: await creationSmoke(window, output) }),
  'connection-editing': async (window, output) => ({ connections: await connectionSmoke(window, output, everyStage) }),
  'note-editing': async (window, output) => ({ notes: await noteSmoke(window, output, everyStage) }),
  videos: async (window, output) => ({ videos: await videoSmoke(window, output, null, 'webkit') }),
}

// Every section of `manifest.counts` and `manifest.galleries`, each in a new window; its sample is kept
// as soon as it passes.
export async function gallerySmoke({ createWindow, manifest, samples, errors }) {
  const { url, output, counts, galleries } = manifest
  const providers = await providerPages(new URL(url).origin)
  const clock = caseClock('renderer-smoke'), shared = { createWindow, errors, providerOrigins: providers.origins, simulated: providers.simulated }
  async function section(name, query, work, prepare) {
    clock.start(name)
    const window = await createWindow(String(name))
    await providers.serve(window)
    await prepare?.(window)
    await window.loadURL(`${url}/?${query}`)
    await waited(window)
    // What the board holds, read once, for the sections that ask for it.
    samples.push(await work(window, () => state(window)))
    await window.destroy()
  }
  for (const name of counts) {
    const [count, what] = countSections[name]
    await section(name, `count=${count}`, async (window, read) => {
      const initial = what === 'board' ? await read() : null
      return { name, count, ...await asked[what](window, initial, count, output) }
    })
  }
  for (const gallery of Object.keys(galleryCounts).filter(name => galleries.includes(name))) {
    await section(gallery, `gallery=${gallery}`, async (window, read) => gallerySection(shared, window, await read(), gallery, output))
  }
  // A share of the regression opens only its own galleries (#321). Each is named in
  // smoke-sections.mjs, or a split run would leave it out: one that is not stops the run.
  for (const gallery of editingGalleries) check(editing[gallery], `${gallery} 不知道怎么跑`)
  for (const gallery of Object.keys(editing)) {
    check(editingGalleries.includes(gallery) || walkedByOwnCheck.includes(gallery), `${gallery} 没有登记在 smoke-sections.mjs`)
    if (!galleries.includes(gallery)) continue
    await section(gallery, `gallery=${gallery}&edgeScrolling=0`, window => editing[gallery](window, output),
      gallery === 'videos' ? prepareVideoProbe : undefined)
  }
  for (const gallery of strokeGalleries.filter(name => galleries.includes(name))) {
    await section(gallery, `gallery=${gallery}`, async (window, read) => strokeSection(window, await read(), gallery, output))
  }
  clock.done()
  return { sections: counts.length + galleries.length, simulated: providers.simulated }
}
