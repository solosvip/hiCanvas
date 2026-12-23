import { timelineDuring } from '../webkit-inspect.mjs'
import { pageActivity, titleLayouts, wholePage } from './title-layout-guard.mjs'

const modulePath = '/tools/renderer-preview/frame-title-zoom.js'
const nextFrames = 'new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))'

// The camera has just been put back, and on a busy machine what that sets off can still be under way two
// frames later: a layout of the whole page would then be counted against the first title (#733). So the titles
// are measured once two frames pass without one; after `limit` this gives up, saying what was still going on.
export async function quietPage(twoFrames, [width, height], { limit = 5000, now = Date.now } = {}) {
  const until = now() + limit
  for (;;) {
    const records = await twoFrames()
    if (!records.some(record => wholePage(record, [width, height]))) return
    if (now() < until) continue
    throw new Error(`页面 ${limit / 1000} 秒内没静下来，还在整页排版；最后两帧里在做：${pageActivity(records)}`)
  }
}

// One title's width written as a zoom writes it, and put back. WebKit lays the whole page out once
// two places ask at the same time, so each title is asked alone (#718): every fifth of the fifty, which are all one
// kind of element under one style and stand all over the board (#883).
async function isolation(window, evaluate) {
  const page = await evaluate('[innerWidth, innerHeight]')
  const settle = () => quietPage(() => timelineDuring(window.playwright, () => evaluate(nextFrames)), page)
  await settle()
  const boxes = await evaluate(`[...document.querySelectorAll('[data-frame-title-root]')].map(root => {
    const { left, top, right, bottom } = root.getBoundingClientRect(); return { left, top, right, bottom } })`)
  if (boxes.length !== 50) throw new Error(`标题缩放合成规模不符：${boxes.length} 个标题框`)
  const title = index => `document.querySelectorAll('[data-frame-title-root] > [data-frame-title]')[${index}]`
  let layouts = 0
  const asked = [...boxes.entries()].filter(([index]) => index % 5 === 0)
  for (const [index, box] of asked) {
    const width = await evaluate(`${title(index)}.style.width`)
    const narrower = `${Math.max(1, parseFloat(width) - 9)}px`
    const measure = async () => {
      const records = await timelineDuring(window.playwright, () => evaluate(`(${title(index)}.style.width = '${narrower}', ${nextFrames})`))
      await evaluate(`(${title(index)}.style.width = '${width}', ${nextFrames})`)
      return records
    }
    layouts += await titleLayouts(measure, box, page, { settle })
  }
  return { isolatedTitles: asked.length, titleLayouts: layouts }
}

// 50 frame titles over 5000 shapes while the camera zooms: the titles follow by their own writes (the page's guard
// throws if a shape is read or anything else written), and a title written alone lays out nothing outside itself.
export async function frameTitlesFollowZoom(window) {
  const evaluate = code => window.webContents.executeJavaScript(code)
  const call = code => evaluate(`import('${modulePath}').then(module => ${code})`)
  const count = await call('module.mountTitleWorkload()')
  try {
    const zoomed = await call('module.zoomTitles()')
    return { ...count, ...zoomed, ...await isolation(window, evaluate) }
  } finally { await call('module.unmountTitleWorkload()') }
}
