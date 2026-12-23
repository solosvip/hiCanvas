// The app's own windows on a dark board (#782), in WebKit on a synthetic board: each is dark, its words
// and icons stand out from what they lie on (4.5:1, large ones and icons 3:1; what cannot be pressed is
// not asked), and the theme follows the editor, the kept preference and the computer, from the first
// paint on. Runs without a window, on Linux too.
import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { boardApi, readingBoard } from './readings-boards.mjs'
import { hostBoard } from '../ui-preview/english-host.mjs'
import { launchWebKit } from '../webkit-page.mjs'
import { look } from './dark-windows-look.mjs'
import { bundledPage } from '../page-bundle.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const cache = await mkdtemp(join(tmpdir(), 'hc-dark-windows-'))
const server = await createServer({ root, configFile: join(root, 'vite.config.js'), cacheDir: cache, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, plugins: [bundledPage(root)] })
let browser
const record = colorScheme => JSON.stringify({ version: 13, user: { id: 'check', locale: 'zh-cn', colorScheme } })

try {
  await server.listen()
  const base = `http://127.0.0.1:${server.httpServer.address().port}`
  const api = boardApi(base, 'zh-cn')
  const gone = await readingBoard(api, {}, '要删掉的画板')
  const id = await readingBoard(api, {}, '品牌手册')
  await hostBoard(api, id)
  browser = await launchWebKit()

  // A page whose agent requests are what the check says, and whose writes can be left unanswered.
  async function open({ kept = 'dark', system = 'light', url = `${base}/?conversation=${id}`, hold, ready = '[data-testid="toolbar.handle"]' } = {}) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN', colorScheme: system })
    await context.addInitScript(value => {
      // Only once, so that what the page keeps afterwards stays.
      if (value && !sessionStorage.getItem('seeded')) { localStorage.setItem('hicanvas:preferences', value); sessionStorage.setItem('seeded', '1') }
      const real = window.fetch.bind(window)
      window.__requests = []
      window.fetch = (input, init) => {
        const to = String(input?.url ?? input)
        if (to.includes('/api/agent/requests') && (!init?.method || init.method === 'GET')) {
          return Promise.resolve(new Response(JSON.stringify({ requests: window.__requests }), { headers: { 'content-type': 'application/json' } }))
        }
        if (window.__unanswered && to.includes('/api/canvas/operations')) return Promise.reject(new TypeError('Load failed'))
        return real(input, init)
      }
    }, kept && record(kept))
    const page = await context.newPage()
    let release = () => {}
    if (hold) {
      const held = new Promise(done => { release = done })
      await page.route(hold, async route => {
        await held
        await route.continue().catch(() => {})
      })
    }
    await page.goto(url)
    await page.waitForSelector(ready)
    const close = async () => {
      release()
      await context.close()
    }
    return { page, close }
  }
  const rest = page => page.waitForTimeout(450)
  const press = async (page, selector) => {
    await page.locator(selector).first().click()
    await rest(page)
  }
  const hover = async (page, selector) => {
    await page.locator(selector).first().hover()
    await rest(page)
  }
  const themeOf = page => page.evaluate(() => document.documentElement.dataset.hcTheme)
  let seen = 0
  // Every piece of words and every icon of the windows at `selector`, and the ground each window has.
  async function dark(page, state, selector) {
    const windows = await look(page, selector)
    assert.ok(windows.length, `${state}：没找到 ${selector}`)
    for (const { ground, faint, count } of windows) {
      assert.ok(ground < 0.06, `${state}：这个窗口在深色画板上还是浅底（亮度 ${ground}）`)
      assert.deepEqual(faint, [], `${state}：这些字或图标看不清`)
      seen += count
    }
  }

  { // 画板列表、它的小窗口、图片结果
    const { page, close } = await open()
    await press(page, '.hc-conversation-trigger')
    await dark(page, '画板列表', '.hc-board-popover')
    await hover(page, '.hc-conversation-list li:not(.hc-board-current) .hc-board-open')
    await dark(page, '画板列表指着一行', '.hc-board-popover')
    await press(page, '.hc-conversation-list li:not(.hc-board-current) .hc-board-more')
    await hover(page, '.hc-board-menu:popover-open .hc-danger')
    await dark(page, '画板操作菜单', '.hc-board-menu:popover-open')
    await press(page, '.hc-board-menu:popover-open .hc-danger')
    await dark(page, '删除画板', '.hc-board-popover')
    await press(page, '.hc-board-confirm button:not(.hc-danger-primary)')
    await press(page, '.hc-conversation-list li:not(.hc-board-current) .hc-board-more')
    await press(page, '.hc-board-menu:popover-open [role="menuitem"]')
    await page.locator('#hc-conversation-name').fill('')
    await rest(page)
    await dark(page, '重命名', '.hc-board-popover')
    await press(page, '.hc-board-popover .hc-model-close')
    await press(page, '.hc-board-popover .hc-conversation-add')
    await dark(page, '新建画板', '.hc-board-popover')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await rest(page)
    await press(page, 'button[aria-label="本画板的图片结果"]')
    await page.waitForTimeout(600)
    await dark(page, '图片结果', '[aria-labelledby="hc-image-results-title"]')
    await close()
  }
  { // 设置：模型、添加与出错、AI 接入（桌面应用给的几种状态）
    const { page, close } = await open()
    const dialog = '.hc-settings-dialog'
    await press(page, '[data-testid="hicanvas.settings-button"]')
    await dark(page, '设置', dialog)
    await press(page, '.hc-model-picker .hc-select-trigger')
    await hover(page, '.hc-model-picker .hc-select-option:last-of-type')
    await dark(page, '模型下拉', dialog)
    await press(page, '.hc-model-picker .hc-select-trigger')
    await press(page, '.hc-add-model')
    await dark(page, '添加模型', dialog)
    await page.locator('.hc-model-form input').nth(0).fill('演示配置')
    await page.locator('.hc-model-form input[type="url"]').fill('ftp://example.invalid')
    await page.locator('.hc-model-form input').nth(2).fill('demo')
    await press(page, '.hc-model-form .hc-primary')
    await page.locator('.hc-model-form .hc-model-error').waitFor()
    await dark(page, '保存出错', dialog)
    await page.evaluate(() => {
      window.__skill = { status: 'installed', directory: '/synthetic/skills', destination: '/synthetic/skills/hicanvas' }
      window.hiCanvasDesktop = { skillStatus: async () => window.__skill, copySkillPrompt: async () => '已复制', chooseSkillDirectory: async () => window.__skill }
    })
    await press(page, '#hc-tab-ai')
    await page.locator('.hc-ai-ok').waitFor()
    await dark(page, 'AI 接入已装好', dialog)
    for (const state of [{ status: 'conflict', directory: '/synthetic/skills' }, { status: 'error', message: '读不到技能目录' }, { status: 'missing' }]) {
      await page.evaluate(value => { window.__skill = value }, state)
      await page.waitForTimeout(1500)
      await dark(page, `AI 接入 ${state.status}`, dialog)
    }
    await close()
  }
  { // 请求提示卡、没存上、版本冲突；开着时切深浅色
    const { page, close } = await open()
    const tell = requests => page.evaluate(value => { window.__requests = value }, requests)
    await tell([{ id: 'one', status: 'pending', delivery: { status: 'waiting' } }])
    await page.waitForSelector('.hicanvas-toast')
    await page.waitForTimeout(900)
    await dark(page, '请求提示卡', '.hicanvas-toast')
    await tell([{ id: 'one', status: 'completed' }, { id: 'two', status: 'failed', message: '' }])
    await page.waitForTimeout(2900)
    await dark(page, '请求结果卡', '.hicanvas-toast')
    await page.evaluate(() => { window.__requests = []; window.__unanswered = true })
    const shape = await page.locator('[data-shape-id="shape:a"]').first().boundingBox()
    await page.mouse.click(shape.x + shape.width / 2, shape.y + shape.height / 2)
    await page.keyboard.press('ArrowRight')
    await page.waitForSelector('.hicanvas-save-feedback')
    await page.waitForTimeout(600)
    await dark(page, '没存上', '.hicanvas-save-feedback')
    const { revision } = await api(`/api/canvas?conversation=${id}`)
    await api(`/api/canvas/operations?conversation=${id}`, 'POST',
      { expectedRevision: revision, operations: [{ type: 'update', id: 'shape:a', changes: { x: 700 } }] })
    await page.evaluate(() => { window.__unanswered = false })
    await page.waitForSelector('.hicanvas-conflict-notice', { timeout: 20000 })
    await page.waitForTimeout(600)
    await dark(page, '版本冲突', '.hicanvas-conflict-notice')
    const notice = () => look(page, '.hicanvas-conflict-notice').then(([one]) => one.ground)
    await page.keyboard.press('Meta+/')
    await rest(page)
    assert.equal(await themeOf(page), 'light', '按 ⌘/ 该换成浅色')
    assert.ok(await notice() > 0.7, '开着的提示条该当场换回浅色')
    await page.keyboard.press('Meta+/')
    await rest(page)
    assert.equal(await themeOf(page), 'dark')
    assert.ok(await notice() < 0.06, '开着的提示条该当场换成深色')
    await close()
  }
  // 打开画板时的两屏。类名一样，后一屏要等它自己的元素：机器慢的时候，先看到的还是前一屏（#861）
  for (const [state, hold, screen] of [['正在打开画板', '**/api/health', 'main.cowart-status'],
    ['正在加载画布', /\/api\/canvas\?/, '.cowart-status.hicanvas-new-editor-cover']]) {
    const { page, close } = await open({ hold, ready: screen })
    await rest(page)
    await dark(page, state, screen)
    await close()
  }
  { // 第一次打开与跟随系统
    const first = await open({ kept: null, system: 'dark' })
    assert.equal(await themeOf(first.page), 'light', '没记过偏好时和编辑器一样从浅色起')
    await first.close()
    const follows = await open({ kept: 'system', system: 'dark' })
    await press(follows.page, '.hc-conversation-trigger')
    await dark(follows.page, '跟随系统、系统深色', '.hc-board-popover')
    await follows.page.emulateMedia({ colorScheme: 'light' })
    await rest(follows.page)
    assert.equal(await themeOf(follows.page), 'light', '系统换浅色，开着的窗口当场跟着换')
    await follows.page.emulateMedia({ colorScheme: 'dark' })
    await rest(follows.page)
    await dark(follows.page, '系统换回深色', '.hc-board-popover')
    await follows.close()
  }
  { // 第一帧：应用的脚本一行还没跑时就已经按记住的偏好标好
    const context = await browser.newContext()
    await context.addInitScript(value => localStorage.setItem('hicanvas:preferences', value), record('dark'))
    const page = await context.newPage()
    await page.route('**/src/main.jsx', route => route.abort())
    await page.goto(`${base}/?conversation=${id}`)
    assert.equal(await themeOf(page), 'dark', '第一帧就该是深色')
    await context.close()
  }
  { // 画板删掉以后的首页：没有编辑器，系统换了也跟着换
    const { revision } = await api(`/api/canvas?conversation=${gone}`)
    await api(`/api/conversations/${gone}`, 'DELETE', { expectedRevision: revision })
    const { page, close } = await open({ kept: 'system', system: 'dark', url: `${base}/?conversation=${gone}`, ready: '.hc-board-welcome' })
    await rest(page)
    await dark(page, '首页', '.hc-board-home')
    await page.emulateMedia({ colorScheme: 'light' })
    await rest(page)
    assert.equal(await themeOf(page), 'light', '首页上系统换浅色该跟着换')
    await close()
  }
  console.log(`深色窗口检查通过：逐处量了 ${seen} 段字和图标。`)
} finally {
  await browser?.close()
  await server.close()
  await rm(cache, { recursive: true, force: true })
}
