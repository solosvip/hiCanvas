import '../test-sandbox.mjs'
// Trial branch only (#947): the top left of the product beside the approved prototype's: the bar pixel by pixel, and of
// every menu and window how each part both have is drawn (its size, type, colours, corners, shadows), whatever it says.
import { execFileSync } from 'node:child_process'
import { mkdir, symlink, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startAppPage } from '../page-server.mjs'
import { launchWebKit, newWebKitPage } from '../webkit-page.mjs'
import { pngPixels } from '../png-pixels.mjs'
import { hostWindow } from './host-window.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, '.scratch/studio-corner-compare')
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
const port = 43474, url = `http://127.0.0.1:${port}`
const server = await startAppPage({ root, port }), browser = await launchWebKit()
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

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
async function shot(page, selector, pad = 8) {
  const [x, y, width, height] = await page.evaluate(sel => {
    const r = [...document.querySelectorAll(sel)].at(-1).getBoundingClientRect()
    return [r.left, r.top, r.width, r.height]
  }, selector)
  const view = page.viewportSize(), left = Math.max(0, Math.floor(x - pad)), top = Math.max(0, Math.floor(y - pad))
  return page.screenshot({ clip: { x: left, y: top, width: Math.min(view.width - left, Math.ceil(width + pad * 2)),
    height: Math.min(view.height - top, Math.ceil(height + pad * 2)) } })
}
// Of each kind of part (tag, class, what it is told to be) the first there is: how it is drawn.
const drawn = selector => {
  const names = ['width', 'height', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'gap', 'marginTop', 'marginBottom', 'fontSize', 'fontWeight',
    'lineHeight', 'letterSpacing', 'color', 'backgroundColor', 'borderRadius', 'boxShadow', 'borderTopWidth', 'borderTopColor', 'opacity', 'outlineStyle']
  const own = [...document.querySelectorAll(selector)].at(-1), found = {}
  if (!own) return null
  const kind = e => {
    const said = ['data-on', 'data-tone', 'data-size', 'aria-selected', 'aria-checked', 'data-disabled', 'data-danger']
    const told = said.filter(name => e.hasAttribute(name)).map(name => `[${name}=${e.getAttribute(name)}]`).join('')
    return `${e.tagName.toLowerCase()}.${[...e.classList].join('.')}${told}`
  }
  for (const e of [own, ...own.querySelectorAll('*')]) {
    if (e.closest('svg') && e.tagName !== 'svg') continue
    const up = e === own ? '' : `${kind(e.parentElement)} > `, key = up + kind(e)
    if (found[key] || !e.getBoundingClientRect().width) continue
    const style = getComputedStyle(e)
    found[key] = Object.fromEntries(names.map(name => [name, style[name]]))
  }
  return found
}
// Widths and heights that come of what is written are not the look's.
function apart(product, prototype) {
  const list = {}
  for (const [key, one] of Object.entries(product ?? {})) {
    const two = prototype?.[key]
    if (!two) continue
    const off = Object.entries(one).filter(([name, value]) => value !== two[name]).map(([name, value]) => `${name}: ${value} ← ${two[name]}`)
    if (off.length) list[key] = off
  }
  const only = Object.keys(product ?? {}).filter(key => !prototype?.[key]), theirs = Object.keys(prototype ?? {}).filter(key => !product?.[key])
  return { same: Object.keys(product ?? {}).length - only.length - Object.keys(list).length, apart: list, only, theirs }
}

const report = { pixels: {}, parts: {} }
try {
  const it = await hostWindow({ browser, url, output, query: '&ui=studio' })
  await it.load()
  const { ask } = it, put = (path, method, body) => ask(path, method, body)
  const models = [['标准模型', 'standard', 'https://api.example.com/v1', 'made-up'], ['我的模型', 'mine', 'https://b.example.com/v1', '']]
  for (const [name, model, baseUrl, apiKey] of models) {
    await put('/api/image-models', 'POST', { name, model, baseUrl, apiKey, protocol: 'openai-images', clearApiKey: false })
  }
  for (const theme of ['light', 'dark']) {
    const opened = await newWebKitPage(browser, { width: 1440, height: 800 }), other = opened.playwright
    await other.emulateMedia({ colorScheme: theme })
    await other.goto(proto.url)
    await other.waitForSelector('.st-title', { timeout: 60000 })
    const title = await other.evaluate(() => document.querySelector('.st-title').textContent.trim())
    await put(`/api/conversations/${it.board}`, 'PUT', { title })
    await it.run(`localStorage.setItem('hicanvas:preferences', JSON.stringify({ version: 13, user: { id: 'studio-compare', colorScheme: '${theme}' } }))`)
    await it.page.loadURL(`${url}/?conversation=${it.board}&lang=zh-cn&ui=studio`)
    await it.page.resize(1440, 800)
    const mine = it.playwright
    await mine.waitForSelector('.st-title:not(:disabled)', { timeout: 60000 })
    const both = [mine, other]
    for (const page of both) {
      await page.addStyleTag({ content: '[data-shape-id] { visibility: hidden !important }' })
      await page.mouse.move(700, 400)
    }
    await wait(1500)
    const compare = async (name, selector, pixels = false) => {
      await wait(700)
      const [a, b] = await Promise.all(both.map(page => shot(page, selector).catch(() => null)))
      if (a) await writeFile(join(output, `${theme}-${name}-product.png`), a)
      if (b) await writeFile(join(output, `${theme}-${name}-prototype.png`), b)
      if (pixels && a && b) report.pixels[`${theme}-${name}`] = differ(a, b)
      report.parts[`${theme}-${name}`] = apart(await mine.evaluate(drawn, selector), await other.evaluate(drawn, selector))
    }
    const missed = page => error => { (report.missed ??= []).push(`${theme} ${page === mine ? '产品' : '原型'} ${error.message.split('\n')[0]}`) }
    const each = async act => { for (const page of both) await act(page).catch(missed(page)) }
    const row = name => page => page.locator('.ui-menu-item', { hasText: name }).first().click({ timeout: 4000 })
    const press = selector => page => page.click(selector, { timeout: 4000 })
    const away = () => each(async page => {
      for (let i = 0; i < 3; i++) {
        await page.keyboard.press('Escape')
        await wait(160)
      }
      await page.mouse.move(700, 400)
    })
    await compare('top', '.st-top', true)
    await each(press('.st-title'))
    await compare('rename', '.st-title-edit', true)
    await away()
    await each(press('.st-brand'))
    await compare('menu', '.ui-menu')
    for (const [name, sub] of [['edit', '编辑'], ['view', '查看'], ['theme', '外观']]) {
      await each(row(sub))
      await compare(`menu-${name}`, '.ui-menu', true)
    }
    await away()
    await each(page => page.locator('.st-top button').last().click({ timeout: 4000 }))
    await compare('boards-list', '.ui-menu')
    await away()
    const windows = { boards: '所有画板', library: '图片结果库', models: '模型设置', general: '偏好设置', shortcuts: '键盘快捷键' }
    for (const [name, title] of Object.entries(windows)) {
      await each(press('.st-brand'))
      await each(row(title))
      await compare(name, '.ui-dialog')
      await away()
    }
    await opened.close()
  }
  await it.close()
} finally {
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 1))
  await browser.close()
  await server.close()
  await proto.close()
}
console.log(JSON.stringify({ pixels: report.pixels, missed: report.missed }))
