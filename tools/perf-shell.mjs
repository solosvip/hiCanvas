// Frame readings in the Swift shell itself (#621): the new editor as the installed app runs it, a
// production build on the app's own service (server/local-service.mjs), in the system's WebKit, under the
// development shell's control port (tools/shell-control.mjs). For each size of tools/perf/fixture.mjs, each
// run on a board of its own in a shell started afresh: how long the board takes to open (navigation to every
// shape drawn, fonts and pictures ready, two frames), then the frame rate as the view pans (the wheel), zooms
// (Control and the wheel) and a shape is dragged (./perf/shell-gestures.mjs). Only its own numbers, as
// perf-baseline's: set against #585's Electron run in #623, never a gate. Usage: ./perf/shell-gestures.mjs.
import './test-sandbox.mjs'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { createHiCanvasService, retireService } from '../server/local-service.mjs'
import { workspaceIdentity } from '../server/workspace-identity.mjs'
import { canvasDeepLink } from '../mcp/connection.mjs'
import { openShell } from './shell-control.mjs'
import { createFixture } from './perf/fixture.mjs'
import { median, summarizeFrames } from './perf/config.mjs'
import { gesturePlan, parseShellPerfOptions, shellPhases } from './perf/shell-gestures.mjs'

const root = fileURLToPath(new URL('../', import.meta.url)), options = parseShellPerfOptions(process.argv.slice(2))
const output = join(root, '.scratch', 'perf-results', `shell-${new Date().toISOString().replace(/[:.]/g, '-')}`), dist = join(output, 'dist')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const { HICANVAS_DESKTOP_CONFIG_DIR, HICANVAS_PROJECT_DIR, HICANVAS_CANVAS_DIR, HICANVAS_SETTINGS_DIR, HOME } = process.env
const url = `http://127.0.0.1:${options.port}`
const api = async (path, method = 'GET', body) => (await fetch(url + path, {
  method, headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body),
})).json()

// In the page: opened once every shape is drawn and every picture decoded, fonts ready, two frames on;
// the time since navigation began. Asked as soon as the window is there; a page already done by then
// was not timed and says so (null).
const opening = `if (document.querySelectorAll('.hicanvas-new-editor [data-shape-id]').length >= count) return null
  for (;;) {
    const drawn = document.querySelectorAll('.hicanvas-new-editor [data-shape-id]').length
    if (drawn >= count && [...document.images].every(image => image.complete)) break
    await new Promise(resolve => setTimeout(resolve, 16))
  }
  await document.fonts.ready
  await Promise.all([...document.images].map(image => image.decode().catch(() => {})))
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  return performance.now()`
// After ⇧1 (fit all, as perf-baseline's board starts): whether every shape is in view once the view stops
// moving, where the fixture's target is (the gestures start on it), and the frame rate with nothing to do.
const fitted = `const node = document.querySelector('[data-shape-id="' + id + '"]'), at = () => JSON.stringify(node.getBoundingClientRect())
  for (let last = at(), still = 0; still < 10; ) {
    await new Promise(resolve => requestAnimationFrame(resolve))
    const now = at(); still = now === last ? still + 1 : 0; last = now
  }
  const inside = [...document.querySelectorAll('.hicanvas-new-editor [data-shape-id]')].every(shape => {
    const r = shape.getBoundingClientRect()
    return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1
  })
  let idle = 0
  const until = performance.now() + 500, tick = () => { idle++; if (performance.now() < until) requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
  await new Promise(resolve => setTimeout(resolve, 520))
  const r = node.getBoundingClientRect()
  return { inside, idleFps: idle * 2, view: [innerWidth, innerHeight], scale: devicePixelRatio, target: [r.width, r.height],
    at: { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } }`
// Every frame while a gesture runs, and whether it had input of its own (./perf/frame-probe.mjs); where the
// shape is, every tenth frame, to show the view did move (a rectangle read each frame costs a layout).
const startFrames = `const node = document.querySelector('[data-shape-id="' + id + '"]')
  const capture = { start: performance.now(), times: [], inputs: 0, began: false, withoutInput: 0, places: [], widths: [], active: true }
  capture.input = () => { capture.inputs++; capture.began = true }
  for (const type of ['pointermove', 'wheel']) addEventListener(type, capture.input, { capture: true, passive: true })
  const tick = time => {
    if (!capture.active) return
    capture.times.push(time)
    if (capture.began && !capture.inputs) capture.withoutInput++
    capture.inputs = 0
    if (capture.times.length % 10 === 1) { const r = node.getBoundingClientRect(); capture.places.push([r.left, r.top]); capture.widths.push(r.width) }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  window.__shellPerf = capture`
const stopFrames = `const capture = window.__shellPerf
  capture.active = false
  for (const type of ['pointermove', 'wheel']) removeEventListener(type, capture.input, { capture: true })
  const spread = values => Math.max(...values) - Math.min(...values)
  return { start: capture.start, end: performance.now(), times: capture.times, withoutInput: capture.withoutInput,
    moved: Math.hypot(spread(capture.places.map(([x]) => x)), spread(capture.places.map(([, y]) => y))), resized: spread(capture.widths) }`

// The requests at their pace, each sent on time whether the last was answered yet or not.
async function play(shell, steps) {
  const start = performance.now(), sent = []
  for (const [i, { method, params }] of steps.entries()) {
    const wait = start + i * 1000 / 120 - performance.now()
    if (wait > 0) await sleep(wait)
    sent.push(shell.request(method, { window: 'canvas', ...params }))
  }
  await Promise.all(sent)
}

async function sample(count, repeat, app, environment) {
  const { conversation } = await api('/api/conversations/open', 'POST', { createNew: true, title: `帧率 ${count}-${repeat}` })
  const board = `?conversation=${conversation.id}`, { revision } = await api(`/api/canvas${board}`)
  const fixture = createFixture(count)
  const put = await api(`/api/canvas${board}`, 'PUT', { expectedRevision: revision, snapshot: fixture.snapshot })
  if (!put.revision) throw new Error(`合成画板没放上：${JSON.stringify(put).slice(0, 200)}`)
  const link = canvasDeepLink(`${url}/${board}&lang=zh-cn`, workspaceIdentity(HICANVAS_CANVAS_DIR))
  const shell = await openShell({ app, environment, args: [link] })
  try {
    // The canvas window comes a moment after the port opens.
    let openMs
    for (const end = Date.now() + 60000; ;) {
      try { openMs = await shell.evaluate(opening, { count }, 'canvas', 180000); break } catch (error) {
        if (!/No window canvas/.test(error.message) || Date.now() > end) throw error
        await sleep(20)
      }
    }
    if (openMs === null) throw new Error(`${count} 个元素第 ${repeat} 轮：问到页面时画板已经画完，打开时间没量上。`)
    // Before each gesture, as perf-baseline readies its phases: nothing selected and the whole board in view.
    const ready = async () => {
      await shell.press('Escape', 53)
      await shell.press('!', 18, ['shift'])
      const view = await shell.evaluate(fitted, { id: fixture.targetId })
      if (!view.inside) throw new Error(`⇧1 之后不是所有形状都在窗口里：${JSON.stringify(view)}`)
      return view
    }
    const opened = await ready(), phases = {}
    for (const name of shellPhases) {
      const { at } = await ready(), before = (await api(`/api/canvas${board}`)).revision
      const { steps, release } = gesturePlan(name, at, options.durationMs)
      await shell.evaluate(startFrames, { id: fixture.targetId })
      await play(shell, steps)
      const frames = await shell.evaluate(stopFrames)
      if (release) await shell.request(release.method, { window: 'canvas', ...release.params })
      // A frame with no input of its own had nothing new to draw (./perf/frame-probe.mjs). perf-baseline throws
      // such a sample away past 5%; here they are the engine's own: WebKit merges wheel events while the page is
      // busy, and the port's events pass the shell's main thread. So both rates: every frame, and the frames
      // that moved with the hand.
      const { fps, p95FrameMs, maxFrameMs } = summarizeFrames(frames.times, frames.start, frames.end)
      const followFps = (frames.times.length - frames.withoutInput) * 1000 / (frames.end - frames.start)
      await sleep(1000)
      // Whether the board was saved since the gesture began: a drag's release saves it, a view's change does not.
      const saved = (await api(`/api/canvas${board}`)).revision !== before
      phases[name] = { fps, followFps, p95FrameMs, maxFrameMs, frames: frames.times.length, withoutInput: frames.withoutInput,
        moved: frames.moved, resized: frames.resized, saved }
    }
    const window = (await shell.windows()).find(item => item.kind === 'canvas')?.frame
    return { count, repeat, openMs, idleFps: opened.idleFps, view: opened.view, scale: opened.scale, target: opened.target, window, phases }
  } finally {
    shell.kill()
    await shell.exited
  }
}

mkdirSync(output, { recursive: true })
const app = join(output, 'hiCanvas.app'), skillHome = join(HOME, 'skill-home')
mkdirSync(join(skillHome, '.claude', 'skills'), { recursive: true })
const environment = {
  HICANVAS_DESKTOP_CONFIG_DIR, HICANVAS_PROJECT_DIR, HICANVAS_CANVAS_DIR, HICANVAS_SETTINGS_DIR, HICANVAS_URL: url, HICANVAS_SKILL_HOME: skillHome,
}
let service
try {
  console.log('按正式方式打包页面…')
  await build({ root, configFile: join(root, 'vite.config.js'), logLevel: 'warn', build: { outDir: dist, emptyOutDir: true } })
  service = createHiCanvasService({ distDir: dist, canvasDir: HICANVAS_CANVAS_DIR, settingsDir: HICANVAS_SETTINGS_DIR })
  await new Promise((resolve, reject) => { service.once('error', reject); service.listen(options.port, '127.0.0.1', resolve) })
  const loadBefore = os.loadavg(), samples = []
  for (let repeat = 1; repeat <= options.runs; repeat++) {
    for (const count of options.sizes) {
      samples.push(await sample(count, repeat, app, environment))
      console.log(`  ${count} 个元素第 ${repeat} 轮：打开 ${Math.round(samples.at(-1).openMs)} 毫秒`)
    }
  }
  const summary = options.sizes.map(count => {
    const group = samples.filter(entry => entry.count === count)
    return { count, openMs: median(group.map(entry => entry.openMs)), idleFps: median(group.map(entry => entry.idleFps)),
      ...Object.fromEntries(shellPhases.map(name => [`${name}Fps`, median(group.map(entry => entry.phases[name].fps))])),
      ...Object.fromEntries(shellPhases.map(name => [`${name}FollowFps`, median(group.map(entry => entry.phases[name].followFps))])),
      ...Object.fromEntries(shellPhases.map(name => [`${name}P95Ms`, median(group.map(entry => entry.phases[name].p95FrameMs))])) }
  })
  const metadata = {
    finishedAt: new Date().toISOString(), host: 'Swift 外壳开发版（系统 WebKit），正式打包的页面，本机服务', options, loadBefore,
    loadAfter: os.loadavg(), cpu: os.cpus()[0]?.model, logicalCpus: os.cpus().length, release: os.release(),
    knownDifferences: [
      '平移用滚轮（#585 用中键拖）',
      '帧率只有 rAF（WebKit 没有绘制事件），上限是屏幕刷新率（#585 离屏 60）',
      '整套应用界面（perf-baseline 是预览页），真窗口按屏幕倍数画（perf-baseline 离屏 1 倍）',
      '打开时间从导航算起，含整套界面载入（perf-baseline 只算预览页）',
      '外壳窗口透明、点击穿透（控制口）',
    ],
  }
  writeFileSync(join(output, 'report.json'), JSON.stringify({ metadata, samples, summary }, null, 2))
  console.table(summary.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Math.round(value * 10) / 10]))))
  console.log(`原始样本和环境：${join(output, 'report.json')}`)
} finally {
  if (service) await retireService(service)
  rmSync(dist, { recursive: true, force: true })
  rmSync(app, { recursive: true, force: true })
}
process.exit(0)
