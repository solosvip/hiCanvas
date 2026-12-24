import '../test-sandbox.mjs'
// Trial branch only (#946): the dock and the strip of the product beside the approved prototype's, at three widths in
// both themes, pixel by pixel; then how fast a big board drags under each interface.
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startAppPage } from '../page-server.mjs'
import { launchWebKit, newWebKitPage } from '../webkit-page.mjs'
import { pngPixels } from '../png-pixels.mjs'
import { hostWindow } from './host-window.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, '.scratch/studio-compare')
const protoDir = join(root, '..', 'studio-proto'), built = join(root, '..', 'studio-proto-built')
await mkdir(output, { recursive: true })
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
if (!existsSync(protoDir)) {
  git('fetch', '--depth=1', 'origin', 'proto/studio')
  git('worktree', 'add', '--detach', protoDir, 'FETCH_HEAD')
  await symlink(join(root, 'node_modules'), join(protoDir, 'node_modules'))
}
const { serve } = await import('../../../studio-proto/tools/studio-preview/walk/serve.mjs')
const proto = await serve(built)
const port = 43472, url = `http://127.0.0.1:${port}`
const server = await startAppPage({ root, port })
const browser = await launchWebKit()
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

// What the prototype shows that this block does not yet: out of the way, so that what both have lies the same.
const protoOnly = `.st-dock > [data-tool="mark"], .st-dock > .st-line-y ~ .st-line-y, .st-dock > .st-line-y ~ .st-line-y ~ *,
  .st-strip > :not(:nth-last-child(-n+2)) { display: none !important }`
const shapesUnseen = '[data-shape-id] { visibility: hidden !important }'
const measure = () => {
  const box = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(n => Math.round(n * 100) / 100) }
  const seen = e => getComputedStyle(e).display !== 'none'
  const inside = selector => {
    const own = document.querySelector(selector)
    if (!own) return null
    const [left, top] = box(own)
    return {
      box: box(own), style: ['backgroundColor', 'borderRadius', 'boxShadow', 'padding', 'gap'].map(name => getComputedStyle(own)[name]),
      parts: [...own.querySelectorAll('button, i, svg')].filter(e => seen(e) && e.getBoundingClientRect().width).map(e => {
        const [x, y, w, h] = box(e), style = getComputedStyle(e)
        return [e.tagName.toLowerCase(), x - left, y - top, w, h, style.color, style.backgroundColor, e.getAttribute('stroke-width')]
      }),
    }
  }
  return { dock: inside('.st-dock'), strip: inside('.st-strip'), paper: getComputedStyle(document.querySelector('.st-app') ?? document.body).backgroundColor }
}

async function shot(page, selector, pad = 14) {
  const [x, y, width, height] = await page.evaluate(sel => {
    const r = document.querySelector(sel).getBoundingClientRect()
    return [r.left, r.top, r.width, r.height]
  }, selector)
  const view = page.viewportSize(), left = Math.max(0, Math.floor(x - pad)), top = Math.max(0, Math.floor(y - pad))
  return page.screenshot({ clip: { x: left, y: top, width: Math.min(view.width - left, Math.ceil(width + pad * 2)),
    height: Math.min(view.height - top, Math.ceil(height + pad * 2)) } })
}

function differ(one, two) {
  const a = pngPixels(one), b = pngPixels(two)
  if (a.width !== b.width || a.height !== b.height) return { sizes: [[a.width, a.height], [b.width, b.height]] }
  let count = 0, most = 0, left = a.width, top = a.height, right = -1, bottom = -1
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
    const at = (y * a.width + x) * 4
    let by = 0
    for (let c = 0; c < 3; c++) by = Math.max(by, Math.abs(a.data[at + c] - b.data[at + c]))
    if (by <= 2) continue
    count++
    most = Math.max(most, by)
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  return count ? { count, most, area: [left, top, right - left + 1, bottom - top + 1] } : { count: 0 }
}

// The two beside each other and what differs, made eight times as strong, under them.
async function sheet(name, pairs) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  const src = buffer => `data:image/png;base64,${buffer.toString('base64')}`
  await page.setContent(`<body style="margin:0;padding:24px;font:13px sans-serif;background:#888;color:#fff;width:max-content">${pairs.map(([label, a, b]) =>
    `<p style="margin:16px 0 6px">${label}：产品 / 原型 / 差别（放大 8 倍）</p>
    <div style="display:flex;gap:16px;align-items:flex-start"><img src="${src(a)}"><img src="${src(b)}">
    <div style="position:relative;isolation:isolate;filter:brightness(8);background:#000"><img src="${src(a)}" style="display:block">
    <img src="${src(b)}" style="position:absolute;left:0;top:0;mix-blend-mode:difference"></div></div>`).join('')}</body>`)
  await page.screenshot({ path: join(output, `${name}.png`), fullPage: true })
  await context.close()
}

const report = {}
try {
  const it = await hostWindow({ browser, url, output, query: '&ui=studio' })
  await it.load()
  for (const theme of ['light', 'dark']) {
    const opened = await newWebKitPage(browser, { width: 1280, height: 800 }), other = opened.playwright
    await other.emulateMedia({ colorScheme: theme })
    await other.goto(proto.url)
    await other.waitForSelector('.st-dock', { timeout: 60000 })
    await other.addStyleTag({ content: `${protoOnly} ${shapesUnseen}` })
    await wait(1500)
    await other.keyboard.press('Shift+0')
    await it.run(`localStorage.setItem('hicanvas:preferences', JSON.stringify({ version: 13, user: { id: 'studio-compare', colorScheme: '${theme}' } }))`)
    await it.page.loadURL(`${url}/?conversation=${it.board}&lang=zh-cn&ui=studio`)
    await it.playwright.waitForSelector('.st-dock', { timeout: 60000 })
    await it.playwright.addStyleTag({ content: shapesUnseen })
    const pairs = []
    for (const width of [1280, 1440, 1920]) {
      await other.setViewportSize({ width, height: 800 })
      await it.page.resize(width, 800)
      for (const page of [other, it.playwright]) await page.mouse.move(width / 2, 300)
      await wait(1200)
      const at = report[`${theme}-${width}`] = { product: await it.playwright.evaluate(measure), prototype: await other.evaluate(measure) }
      for (const [part, selector] of [['dock', '.st-dock'], ['strip', '.st-strip']]) {
        const a = await shot(it.playwright, selector), b = await shot(other, selector)
        at[`${part}Pixels`] = differ(a, b)
        pairs.push([`${theme} ${width} ${part}`, a, b])
      }
      await it.playwright.screenshot({ path: join(output, `whole-${theme}-${width}-product.png`) })
      await other.screenshot({ path: join(output, `whole-${theme}-${width}-prototype.png`) })
    }
    await sheet(`compare-${theme}`, pairs)

    // What comes up over the dock and the strip.
    await other.setViewportSize({ width: 1440, height: 800 })
    await it.page.resize(1440, 800)
    const popups = [], away = async page => { await page.mouse.move(700, 300); await wait(400) }
    const look = async (label, selector, act, undo) => {
      for (const page of [it.playwright, other]) { await away(page); await act(page) }
      await wait(900)
      const a = await shot(it.playwright, selector), b = await shot(other, selector)
      ;(report.popups ??= {})[`${theme}-${label}`] = differ(a, b)
      popups.push([`${theme} ${label}`, a, b])
      for (const page of [it.playwright, other]) await undo(page)
    }
    const key = name => page => page.keyboard.press(name), group = n => page => page.locator('.st-dock .st-group > button').nth(n).hover()
    await look('pen-draw', '.st-pen', key('d'), key('v'))
    await look('pen-rectangle', '.st-pen', key('r'), key('v'))
    await look('pen-text', '.st-pen', key('t'), key('v'))
    await look('flyout-hand', '.st-flyout', group(0), away)
    await look('flyout-shape', '.st-flyout', group(1), away)
    await look('flyout-pen', '.st-flyout', group(2), away)
    await look('zoom-menu', '.ui-menu', page => page.click('.st-zoom'), key('Escape'))
    await sheet(`popups-${theme}`, popups)
    await opened.close()
  }
  await it.close()

  // A big board dragged by its hand tool, under the default interface and under the studio's, turn about.
  const big = await hostWindow({ browser, url, output })
  for (let part = 0; part < 6; part++) {
    const made = Array.from({ length: 500 }, (_, i) => {
      const n = part * 500 + i
      return { type: 'create_shape', id: `shape:big${n}`, shapeType: 'geo', x: (n % 75) * 130, y: 520 + Math.floor(n / 75) * 100, props: { w: 100, h: 70 } }
    })
    await big.elsewhere(made)
  }
  report.frames = []
  for (const query of ['', '&ui=studio', '', '&ui=studio', '', '&ui=studio']) {
    await big.page.loadURL(`${url}/?conversation=${big.board}&lang=zh-cn${query}`)
    await big.playwright.waitForSelector(query ? '.st-dock' : '.ui-toolbar', { timeout: 60000 })
    await big.playwright.waitForSelector('.hicanvas-new-editor-cover', { state: 'detached', timeout: 60000 })
    await wait(2500)
    await big.playwright.mouse.click(600, 300)
    await big.playwright.keyboard.press('h')
    await wait(300)
    await big.playwright.evaluate(() => {
      window.__frames = []
      let last = performance.now()
      const step = now => { window.__frames.push(now - last); last = now; window.__stop || requestAnimationFrame(step) }
      window.__stop = false
      requestAnimationFrame(step)
    })
    for (let turn = 0; turn < 3; turn++) {
      await big.playwright.mouse.move(900, 500)
      await big.playwright.mouse.down()
      for (let i = 1; i <= 40; i++) await big.playwright.mouse.move(900 - i * 15, 500 - i * 8)
      await big.playwright.mouse.up()
      await big.playwright.mouse.move(300, 180)
      await big.playwright.mouse.down()
      for (let i = 1; i <= 40; i++) await big.playwright.mouse.move(300 + i * 15, 180 + i * 8)
      await big.playwright.mouse.up()
    }
    const frames = await big.playwright.evaluate(() => { window.__stop = true; return window.__frames.slice(1) })
    frames.sort((a, b) => a - b)
    report.frames.push({ ui: query ? 'studio' : 'default', count: frames.length, median: frames[Math.floor(frames.length / 2)],
      p90: frames[Math.floor(frames.length * 0.9)], worst: frames[frames.length - 1], total: Math.round(frames.reduce((a, b) => a + b, 0)) })
  }
  await big.picture('big-board')
  await big.close()
} finally {
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 1))
  await browser.close()
  await server.close()
  await proto.close()
}
console.log(JSON.stringify({ frames: report.frames, popups: report.popups, pixels: Object.fromEntries(Object.entries(report)
  .filter(([key]) => key !== 'frames' && key !== 'popups')
  .map(([key, at]) => [key, { dock: at.dockPixels, strip: at.stripPixels, sizes: [at.product.dock.box, at.prototype.dock.box, at.product.strip.box,
    at.prototype.strip.box] }])) }))
