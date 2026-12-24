import '../test-sandbox.mjs'
// Trial branch only (#948): the bar over what is chosen beside the approved prototype's, both over one synthetic board of
// the local service, in both themes, pixel by pixel; then the product's bar in English. Not merged.
import { execFileSync } from 'node:child_process'
import { mkdir, symlink, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'
import { toRichText } from '@tldraw/tlschema'
import { startAppPage } from '../page-server.mjs'
import { launchWebKit, newWebKitPage } from '../webkit-page.mjs'
import { pngPixels } from '../png-pixels.mjs'
import { hostWindow } from './host-window.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, '.scratch/studio-bar-compare')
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
const port = 43473, url = `http://127.0.0.1:${port}`
const server = await startAppPage({ root, port })
const browser = await launchWebKit()
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

function picture(width, height, colour) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8)
  const rows = Buffer.concat(Array(height).fill(Buffer.from([0, ...Array(width).fill(colour).flat()])))
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

const shape = (id, shapeType, x, y, props) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props })
const solid = (id, x, y, more) => shape(id, 'geo', x, y, { w: 90, h: 60, fill: 'solid', ...more })

// What is chosen for each kind: where on the thing to press, and what else is held or done.
const kinds = [
  ['text', 't'], ['note', 'n'], ['geo', 'w'], ['arrow', 'r'], ['image', 'img'], ['frame', 'f', { edge: true }],
  ['many', 'g1', { and: 'lk2' }], ['group', 'g3'], ['locked', 'lk', { right: true }],
]
// The prototype's buttons for what is not in this product yet (the user's choice, #948): out of the way.
const later = ['快捷编辑', '变清晰', '去背景', '扩图', '拆分图层', '拆图层', '调色', '问 AI', '发给智能体', '标注', '抠图']

async function open(page, at, how = {}) {
  await page.keyboard.press('Escape')
  await page.mouse.click(1540, 840)
  await wait(250)
  const box = id => page.evaluate(name => {
    const found = document.querySelector(`[data-shape-id="shape:${name}"]`)
    if (!found) return null
    const r = found.getBoundingClientRect()
    return [r.left, r.top, r.width, r.height]
  }, id)
  const [x, y, w, h] = await box(at)
  const spot = how.edge ? [x + 1, y + h / 2] : [x + w / 2, y + h / 2]
  await page.mouse.click(...spot, how.right ? { button: 'right' } : undefined)
  if (how.right) { await wait(350); await page.keyboard.press('Escape') }
  if (how.and) {
    const [a, b, c, d] = await box(how.and)
    await page.keyboard.down('Shift')
    await page.mouse.click(a + c / 2, b + d / 2)
    await page.keyboard.up('Shift')
  }
  await page.mouse.move(1540, 700)
  await page.waitForSelector('.st-bar:not([data-measuring])', { timeout: 15000 })
  await wait(500)
}

const tidy = page => page.evaluate(names => {
  const bar = document.querySelector('.st-bar')
  if (!bar) return []
  const gone = []
  for (const button of bar.querySelectorAll('button')) {
    const name = (button.getAttribute('aria-label') || button.textContent).trim()
    if (names.some(word => name.startsWith(word))) { button.style.display = 'none'; gone.push(name) }
  }
  // A line with nothing before it, or another line before it, goes too.
  let before = null
  const own = bar.querySelector('.st-bar-in') ?? bar
  for (const part of own.querySelectorAll('button, .st-line-y, .st-bar-note')) {
    if (getComputedStyle(part).display === 'none') continue
    const line = part.classList.contains('st-line-y')
    if (line && (!before || before.classList.contains('st-line-y'))) part.style.display = 'none'
    else before = part
  }
  if (before?.classList.contains('st-line-y')) before.style.display = 'none'
  return gone
}, later)

const measure = (page, selector = '.st-bar') => page.evaluate(sel => {
  const own = document.querySelector(sel)
  if (!own) return null
  const r = own.getBoundingClientRect(), round = n => Math.round(n * 100) / 100
  const style = getComputedStyle(own)
  return {
    size: [round(r.width), round(r.height)],
    style: [style.backgroundColor, style.borderRadius, style.boxShadow, style.padding],
    parts: [...own.querySelectorAll('button, i, .st-bar-note, [role="menuitem"]')].filter(e => e.getBoundingClientRect().width).map(e => {
      const box = e.getBoundingClientRect(), s = getComputedStyle(e)
      return [(e.getAttribute('aria-label') || e.textContent).trim(), round(box.left - r.left), round(box.width), round(box.height), s.color, s.fontSize]
    }),
    wide: own.scrollWidth > own.clientWidth + 1,
  }
}, selector)

async function shot(page, selector = '.st-bar', pad = 14) {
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
  let count = 0, most = 0
  for (let at = 0; at < a.data.length; at += 4) {
    let by = 0
    for (let c = 0; c < 3; c++) by = Math.max(by, Math.abs(a.data[at + c] - b.data[at + c]))
    if (by <= 2) continue
    count++
    most = Math.max(most, by)
  }
  return count ? { count, most } : { count: 0 }
}

// The two beside each other and what differs, made eight times as strong.
async function sheet(name, pairs) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  const src = buffer => `data:image/png;base64,${buffer.toString('base64')}`
  await page.setContent(`<body style="margin:0;padding:24px;font:13px sans-serif;background:#888;color:#fff;width:max-content">${pairs.map(([label, a, b]) =>
    `<p style="margin:16px 0 6px">${label}：产品 / 原型 / 差别（放大 8 倍）</p>
    <div style="display:flex;gap:16px;align-items:flex-start"><img src="${src(a)}">${b ? `<img src="${src(b)}">
    <div style="position:relative;isolation:isolate;filter:brightness(8);background:#000"><img src="${src(a)}" style="display:block">
    <img src="${src(b)}" style="position:absolute;left:0;top:0;mix-blend-mode:difference"></div>` : ''}</div>`).join('')}</body>`)
  await page.screenshot({ path: join(output, `${name}.png`), fullPage: true })
  await context.close()
}

const report = {}
try {
  const it = await hostWindow({ browser, url, output, query: '&ui=studio' })
  await it.load()
  const src = `data:image/png;base64,${picture(240, 150, [80, 140, 220]).toString('base64')}`
  const kept = await it.api('/api/canvas/reference', 'POST', { dataUrl: src, purpose: 'file-import' })
  await it.elsewhere([
    { type: 'put', record: { id: 'asset:pic', typeName: 'asset', type: 'image',
      props: { name: 'pic.png', src: kept.src, w: 240, h: 150, mimeType: 'image/png', isAnimated: false }, meta: {} } },
    shape('img', 'image', 300, 540, { assetId: 'asset:pic', w: 240, h: 150 }),
    shape('t', 'text', 640, 140, { richText: toRichText('节气海报'), font: 'sans' }),
    shape('n', 'note', 880, 110, { richText: toRichText('便签') }),
    shape('w', 'geo', 720, 340, { w: 180, h: 120, fill: 'solid', richText: toRichText('字'), font: 'sans' }),
    shape('r', 'arrow', 960, 380, { start: { x: 0, y: 0 }, end: { x: 140, y: 80 } }),
    shape('f', 'frame', 660, 580, { w: 260, h: 160, name: '参考' }),
    solid('lk', 1000, 560), solid('lk2', 140, 340), solid('g1', 420, 300),
    solid('g3', 520, 420), solid('g4', 620, 420),
    { type: 'group_shapes', ids: ['shape:g3', 'shape:g4'], groupId: 'shape:grp' },
    { type: 'toggle_lock', ids: ['shape:lk'] },
  ])
  for (const theme of ['light', 'dark']) {
    await it.run(`localStorage.setItem('hicanvas:preferences', JSON.stringify({ version: 13, user: { id: 'studio-bar-compare', colorScheme: '${theme}' } }))`)
    await it.page.loadURL(`${url}/?conversation=${it.board}&lang=zh-cn&ui=studio`)
    await it.playwright.waitForSelector('.st-dock', { timeout: 60000 })
    await it.playwright.waitForSelector('.hicanvas-new-editor-cover', { state: 'detached', timeout: 60000 })
    await it.playwright.setViewportSize({ width: 1600, height: 900 })
    const opened = await newWebKitPage(browser, { width: 1600, height: 900 }), other = opened.playwright
    await other.emulateMedia({ colorScheme: theme })
    await other.route('**/*', async route => {
      const asked = new URL(route.request().url())
      if (asked.pathname === '/api/canvas-events') return route.fulfill({ contentType: 'text/event-stream', body: 'retry: 600000\n\n' })
      if (!asked.pathname.startsWith('/api/') && !asked.pathname.startsWith('/assets/')) return route.continue()
      const answer = await route.fetch({ url: `${url}${asked.pathname}${asked.search}`,
        headers: { ...route.request().headers(), origin: url, referer: `${url}/` } })
      return route.fulfill({ response: answer })
    })
    await other.goto(`${proto.url}?service=${it.board}`)
    await other.waitForSelector('.st-dock', { timeout: 60000 })
    await other.waitForSelector('[data-shape-id="shape:img"]', { timeout: 60000 })
    await it.playwright.waitForSelector('[data-shape-id="shape:img"]', { timeout: 60000 })
    await wait(1500)
    const pairs = []
    for (const [kind, at, how] of kinds) {
      const told = report[`${theme}-${kind}`] = {}
      try {
        await open(it.playwright, at, how)
        await open(other, at, how)
        told.hidden = await tidy(other)
        await wait(300)
        told.product = await measure(it.playwright)
        told.prototype = await measure(other)
        const a = await shot(it.playwright), b = await shot(other)
        told.pixels = differ(a, b)
        pairs.push([`${theme} ${kind}`, a, b])
        // The two panels that open from the bar and are compared as a whole.
        for (const [panel, word, where, menu] of [['colour', '颜色', 'geo', '.st-colour-pop'], ['align', '对齐', 'many', '.st-align']]) {
          if (kind !== where) continue
          for (const page of [it.playwright, other]) {
            await page.locator(`.st-bar button[aria-label^="${word}"]`).first().click()
            await page.waitForSelector(menu, { timeout: 15000 })
            await page.mouse.move(1540, 700)
          }
          await wait(700)
          const c = await shot(it.playwright, menu), d = await shot(other, menu)
          told[panel] = { pixels: differ(c, d), product: await measure(it.playwright, menu), prototype: await measure(other, menu) }
          pairs.push([`${theme} ${panel}`, c, d])
          for (const page of [it.playwright, other]) await page.keyboard.press('Escape')
          await wait(300)
        }
      } catch (error) {
        told.failed = error.message.slice(0, 300)
        await it.playwright.screenshot({ path: join(output, `failed-${theme}-${kind}-product.png`) })
        await other.screenshot({ path: join(output, `failed-${theme}-${kind}-prototype.png`) })
      }
    }
    await it.playwright.screenshot({ path: join(output, `whole-${theme}-product.png`) })
    await other.screenshot({ path: join(output, `whole-${theme}-prototype.png`) })
    if (pairs.length) await sheet(`compare-${theme}`, pairs)
    await opened.close()
  }

  // In English: nothing wraps or runs out of the bar, the More menus too.
  await it.page.loadURL(`${url}/?conversation=${it.board}&lang=en&ui=studio`)
  await it.playwright.waitForSelector('.st-dock', { timeout: 60000 })
  await it.playwright.waitForSelector('.hicanvas-new-editor-cover', { state: 'detached', timeout: 60000 })
  await it.playwright.waitForSelector('[data-shape-id="shape:img"]', { timeout: 60000 })
  await wait(1500)
  const english = []
  for (const [kind, at, how] of kinds) {
    const told = report[`en-${kind}`] = {}
    try {
      await open(it.playwright, at, how)
      told.bar = await measure(it.playwright)
      english.push([`en ${kind}`, await shot(it.playwright)])
      if (['geo', 'image', 'many'].includes(kind)) {
        const button = kind === 'many' ? '.st-bar button[aria-label="Align"]' : '.st-bar [data-testid="bar.more"]'
        await it.playwright.locator(button).click()
        const menu = kind === 'many' ? '.st-align' : '.ui-menu'
        await it.playwright.waitForSelector(menu, { timeout: 15000 })
        await wait(600)
        english.push([`en ${kind} menu`, await shot(it.playwright, menu)])
        await it.playwright.keyboard.press('Escape')
        await wait(300)
      }
    } catch (error) { told.failed = error.message.slice(0, 300) }
  }
  await sheet('english', english)
  await it.close()
} finally {
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 1))
  await browser.close()
  await server.close()
  await proto.close()
}
console.log(JSON.stringify(Object.fromEntries(Object.entries(report).map(([key, at]) => [key, at.failed ? at : {
  pixels: at.pixels, sizes: at.product ? [at.product.size, at.prototype.size] : at.bar?.size, wide: at.bar?.wide,
  colour: at.colour?.pixels, align: at.align?.pixels }]))))
