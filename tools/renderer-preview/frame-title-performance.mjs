import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { timelineDuring } from '../webkit-inspect.mjs'
import { checkTitleLayoutRoots } from './title-layout-guard.mjs'

const modulePath = '/tools/renderer-preview/frame-title-performance.js'
const nextFrames = 'new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))'

// The camera has just been put back, and on a busy machine what that sets off can still be under way two
// frames later: a layout of the whole page would then be counted against the first title (#733). So the titles
// are measured once two frames pass without one; after `limit` this gives up, saying what was still going on.
export async function quietPage(twoFrames, [width, height], { limit = 5000, now = Date.now } = {}) {
  const until = now() + limit
  // How far a layout's quad reaches across (0) or down (1). One that does not say where it began counts as the whole page's.
  const reach = (root, at) => { const values = [0, 2, 4, 6].map(corner => root[corner + at]); return Math.max(...values) - Math.min(...values) }
  const whole = ({ type, data }) => type === 'Layout' && !(data?.root && (reach(data.root, 0) < width - 1 || reach(data.root, 1) < height - 1))
  for (;;) {
    const records = await twoFrames()
    if (!records.some(whole)) return
    if (now() < until) continue
    const counts = new Map()
    for (const { type, data } of records) {
      const script = data?.scriptName?.split('?')[0].split('/').pop(), name = script ? `${type}（${script}）` : type
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    throw new Error(`页面 ${limit / 1000} 秒内没静下来，还在整页排版；最后两帧里在做：${[...counts].map(([name, n]) => `${name}×${n}`).join('、')}`)
  }
}

// One title's width written as a zoom writes it, and put back. WebKit lays the whole page out once
// two places ask at the same time, so each title is asked alone (#718).
async function isolation(window, evaluate) {
  await quietPage(() => timelineDuring(window.playwright, () => evaluate(nextFrames)), await evaluate('[innerWidth, innerHeight]'))
  const boxes = await evaluate(`[...document.querySelectorAll('[data-frame-title-root]')].map(root => {
    const { left, top, right, bottom } = root.getBoundingClientRect(); return { left, top, right, bottom } })`)
  if (boxes.length !== 50) throw new Error(`标题性能合成规模不符：${boxes.length} 个标题框`)
  const title = index => `document.querySelectorAll('[data-frame-title-root] > [data-frame-title]')[${index}]`
  let layouts = 0
  for (const [index, box] of boxes.entries()) {
    const width = await evaluate(`${title(index)}.style.width`)
    const narrower = `${Math.max(1, parseFloat(width) - 9)}px`
    const records = await timelineDuring(window.playwright, () => evaluate(`(${title(index)}.style.width = '${narrower}', ${nextFrames})`))
    await evaluate(`(${title(index)}.style.width = '${width}', ${nextFrames})`)
    layouts += checkTitleLayoutRoots(records, box)
  }
  return { isolatedTitles: boxes.length, titleLayouts: layouts }
}

// 50 frame titles over 5000 shapes while the camera zooms: the titles follow by their own writes (the
// page's guard throws if a shape is read or anything else written), and a title written alone lays
// out nothing outside itself. Frame rates and layout times are kept, not judged.
export async function measureFrameTitlePerformance(window, output) {
  const contents = window.webContents
  const evaluate = code => contents.executeJavaScript(code)
  const call = code => evaluate(`import('${modulePath}').then(module => ${code})`)
  const count = await call('module.mountTitleWorkload()'), samples = []
  contents.debugger.attach('1.3')
  try {
    await contents.debugger.sendCommand('Performance.enable')
    const metric = async () => Object.fromEntries((await contents.debugger.sendCommand('Performance.getMetrics')).metrics.map(item => [item.name, item.value]))
    // Warm both cases, then alternate order to expose warm-up / load drift.
    for (const hidden of [false, true]) await call(`module.runTitleFrames({hidden:${hidden},frames:30})`)
    for (const hidden of [false, true, true, false, false, true]) {
      const before = await metric(), sample = await call(`module.runTitleFrames({hidden:${hidden}})`), after = await metric()
      samples.push({ ...sample, layouts: after.LayoutCount - before.LayoutCount, layoutMs: (after.LayoutDuration - before.LayoutDuration) * 1000 })
    }
    await writeFile(join(output, 'frame-title-samples.json'), JSON.stringify({ ...count, samples }, null, 2))
    await call('module.prepareTitleFrames(false)')
    const records = await timelineDuring(window.playwright, () => call('module.runTitleFrames({frames:30,prepared:true})'))
    await writeFile(join(output, 'frame-title-layout-trace.json'), JSON.stringify({ records }))
    await call('module.prepareTitleFrames(false)')
    const isolated = await isolation(window, evaluate)
    const visible = samples.filter(sample => !sample.hidden), hidden = samples.filter(sample => sample.hidden)
    const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
    const ratio = median(visible.map(sample => sample.fps)) / median(hidden.map(sample => sample.fps))
    const activity = types => {
      const matching = records.filter(record => types.includes(record.type))
      return { slices: matching.length, sumMs: matching.reduce((sum, record) => sum + ((record.endTime ?? record.startTime) - record.startTime) * 1000, 0) }
    }
    return {
      ...count, baseline: 'same records and frame bodies; title display:none; 50 subscriptions retained; diagnostic ratio only, not acceptance threshold',
      samples, fpsRatio: ratio,
      trace: {
        ...isolated, activities: { layout: activity(['Layout']), style: activity(['RecalculateStyles']), paint: activity(['Paint']) },
        activityUnits: 'sum of timeline record durations in ms, from WebKit’s inspector; it records no raster work',
      },
    }
  } finally { contents.debugger.detach(); await call('module.unmountTitleWorkload()') }
}
