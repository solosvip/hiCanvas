import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { launchWebKit } from '../webkit-page.mjs'
import { compareGoing, compareKind, compareLayers, compareLive, compareStaying, liveHelpers, servePages, standStill } from './sharp-pages-compare.mjs'
import { kinds } from './sharp-pages-kinds.js'
import { changing, going } from './sharp-pages-changing.js'
import { passing } from './sharp-pages-passing.js'
import { staying } from './sharp-pages-staying.js'

// #847: a page in a frame is drawn at the size it shows while the board is zoomed in, as nothing in it has a layer of its
// own then (content-channel/sharp.js). Whether it is sharp only the app's own window shows; here, in WebKit: that each way
// of writing something that moves looks the same at every moment, that a page that changes goes on as it would have, that
// no layer is left in the frame, nor comes back for a moment each time something begins in it, and that the page is given
// back to the letter. What stays while a page scrolls (content-channel/scrolling.js) is seen the same dot for dot.
const live = { ...passing, ...changing }
const browser = await launchWebKit()
const viewport = { width: 640, height: 360 }
async function all(pages, compare, init, atOnce, scale) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale }), names = Object.keys(pages), wrong = []
  if (init) await context.addInitScript(init)
  await servePages(context, pages)
  const turn = async () => {
    for (let name = names.shift(); name; name = names.shift()) {
      const found = await compare(context, name, pages[name]).catch(error => [error.message])
      wrong.push(...found.map(text => `「${name}」${text}`))
    }
  }
  await Promise.all(Array.from({ length: atOnce }, turn))
  await context.close()
  return wrong
}
const half = which => Object.fromEntries(Object.entries(kinds).filter((_, i) => i % 2 === which))
// What each share of the check does (tools/run-native-checks.mjs), every one by itself.
const shares = [
  {
    '每种写法换着时和原样比，单数的': () => all(half(0), compareKind, standStill, 6),
    会变的网页换着时和原样比: () => all(live, compareLive, liveHelpers, 4),
  },
  {
    '每种写法换着时和原样比，双数的': () => all(half(1), compareKind, standStill, 6),
    固定和吸顶的换着时逐点一样: () => all(staying, compareStaying, standStill, 4, 2),
  },
  {
    async 换着时框里不剩层() {
      const context = await browser.newContext({ viewport })
      const pages = Object.fromEntries(Object.entries(kinds).filter(([, kind]) => !kind.refused))
      await servePages(context, pages)
      return compareLayers(context, pages)
    },
    自己变个不停的网页也静得下来: () => all(going, compareGoing, undefined, 6),
  },
]
const [part, parts] = (process.env.HICANVAS_NATIVE_PART ?? '1/1').split('/').map(Number)
const steps = shares.flatMap((share, i) => i % parts === part - 1 ? Object.entries(share) : [])
try {
  assert.ok(steps.length, `第 ${part} 份什么都分不到`)
  const wrong = {}
  // One after the other to the end, whatever is wrong in one of them.
  for (const [name, run] of steps) {
    const from = performance.now(), found = await run().catch(error => [error.message])
    if (found.length) wrong[name] = found
    console.log(`${name}：${found.length} 处不对，${((performance.now() - from) / 1000).toFixed(1)} 秒`)
  }
  assert.deepEqual(wrong, {})
} finally { await browser.close() }
