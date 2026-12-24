import '../test-sandbox.mjs'
// Trial branch only (#949): the menus, the export window and the hints of the product beside the approved
// prototype's, in both themes, pixel by pixel; then the product's in English.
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

const shapesUnseen = '[data-shape-id] { visibility: hidden !important }'
const size = { width: 1280, height: 800 }, blank = [900, 500]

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
const menu = '[role="menu"]'
const drawFrame = async page => {
  await page.keyboard.press('Meta+a'); await page.keyboard.press('Backspace')
  await page.keyboard.press('f'); await page.mouse.move(400, 200); await page.mouse.down()
  await page.mouse.move(900, 700, { steps: 8 }); await page.mouse.up()
  await wait(400); await page.keyboard.press('Escape'); await page.mouse.wheel(0, 300)
}
const states = [
  ['menu-blank', menu, async page => page.mouse.click(...blank, { button: 'right' })],
  ['menu-all', menu, async page => { await page.keyboard.press('Meta+a'); await page.mouse.click(...blank, { button: 'right' }) }],
  ['create', menu, async page => page.mouse.dblclick(...blank)],
  ['export', '.ui-dialog', async page => page.keyboard.press('Meta+Shift+e')],
  ['away', '.st-away', async page => page.mouse.wheel(3000, 0)],
  ['empty', '.st-empty', async page => { await page.keyboard.press('Meta+a'); await page.keyboard.press('Backspace') }],
  ['frame-name', '.st-frame-name', drawFrame],
  ...['AI 图片', 'AI 网页', 'AI 影片', 'AI 幻灯片'].map((name, i) => [`ai-${i}`, '.st-bar', async (page, english) => {
    await page.click(`.st-dock button[aria-label^="${english ? ['AI Image', 'AI Web Page', 'AI Film', 'AI Slides'][i] : name}"]`, { timeout: 5000 })
    await wait(1200)
  }]),
]
// Three at a time.
async function each(list, act) {
  const left = [...list.entries()], out = []
  await Promise.all([0, 1, 2].map(async () => { for (let one; (one = left.shift());) out[one[0]] = await act(one[1]) }))
  return out
}
async function product(theme, language) {
  const it = await hostWindow({ browser, url, output, query: '&ui=studio' })
  await it.load()
  await it.run(`localStorage.setItem('hicanvas:preferences', JSON.stringify({ version: 13, user: { id: 'studio-compare', colorScheme: '${theme}' } }))`)
  const model = { name: 'GPT Image 1', protocol: 'openai-images', baseUrl: 'http://127.0.0.1:9/v1', model: 'made-up', apiKey: 'none' }
  await it.api('/api/image-models', 'POST', model).catch(() => {})
  await it.page.loadURL(`${url}/?conversation=${it.board}&lang=${language}&ui=studio`)
  await it.playwright.waitForSelector('.st-dock', { timeout: 60000 })
  await it.page.resize(size.width, size.height)
  await wait(800)
  return it
}
async function bring(page, label, selector, act, english = false) {
  await page.addStyleTag({ content: shapesUnseen })
  await page.mouse.move(640, 300)
  await wait(300)
  try {
    await act(page, english)
    await page.mouse.move(640, 20)
    await page.waitForSelector(selector, { timeout: 8000 })
    await wait(1200)
    return await shot(page, selector)
  } catch (error) {
    report[`${label}-failed`] = error.message.split('\n')[0]
    return page.screenshot()
  }
}
try {
  for (const theme of ['light', 'dark']) {
    const pairs = await each(states, async ([label, selector, act]) => {
      const it = await product(theme, 'zh-cn')
      const opened = await newWebKitPage(browser, size), other = opened.playwright
      await other.emulateMedia({ colorScheme: theme })
      await other.goto(proto.url)
      await other.waitForSelector('.st-dock', { timeout: 60000 })
      await wait(1500)
      // The talk at its right put away: the product has none yet, and the board is as wide.
      await other.click('.st-agent header button:last-of-type')
      await wait(900)
      const a = await bring(it.playwright, `${theme}-${label}-product`, selector, act)
      const b = await bring(other, `${theme}-${label}-prototype`, selector, act)
      await it.playwright.screenshot({ path: join(output, `whole-${theme}-${label}-product.png`) })
      await other.screenshot({ path: join(output, `whole-${theme}-${label}-prototype.png`) })
      report[`${theme}-${label}`] = differ(a, b)
      await opened.close()
      await it.close()
      return [`${theme} ${label}`, a, b]
    })
    await sheet(`compare-${theme}`, pairs)
  }
  // The product's own words in English: nothing may burst out of what holds it.
  await each(states, async ([label, selector, act]) => {
    const it = await product('light', 'en')
    await bring(it.playwright, `en-${label}`, selector, act, true)
    await it.playwright.screenshot({ path: join(output, `english-${label}.png`) })
    await it.close()
  })
} finally {
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 1))
  await browser.close()
  await server.close()
  await proto.close()
}
console.log(JSON.stringify(report))
