// A walk through the studio preview: a page opened on it, and what someone at the computer does there. Every walk is a
// program of its own that prints a line for each thing it looked at and ends with 1 when one of them was wrong; run.mjs
// starts them, on GitHub's machines, each with its own engine, width and colours.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright-core'

const engines = { chromium, webkit },
  talls = { 1280: 800, 1440: 900, 1920: 1080 }

export const given = {
  at: process.env.STUDIO_AT ?? 'http://127.0.0.1:43291/',
  engine: process.env.STUDIO_ENGINE ?? 'chromium',
  theme: process.env.STUDIO_THEME ?? 'light',
  width: Number(process.env.STUDIO_WIDTH ?? 1440),
  out: process.env.STUDIO_OUT ?? '.scratch/studio-walk/alone',
}
const mac = process.platform === 'darwin'

// `quick`: the stand-in for the agent answers fast. `calm`: the system asks for less motion. `at`, `ask`: another
// place to open, what more to ask of it, and what is there once it is open.
export async function start({ quick = true, calm = false, at = given.at, ask = '', there = 'body[data-ready]' } = {}) {
  const { engine, theme, width, out } = given,
    height = talls[width] ?? 900
  mkdirSync(out, { recursive: true })
  const browser = await engines[engine].launch()
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    colorScheme: theme,
    locale: 'zh-CN',
    reducedMotion: calm ? 'reduce' : 'no-preference',
    acceptDownloads: true,
    ...(engine === 'chromium' && { permissions: ['clipboard-read', 'clipboard-write'] }),
  })
  const page = await context.newPage(),
    errors = []
  page.setDefaultTimeout(9000)
  page.on('pageerror', error => errors.push(String(error.message).slice(0, 300)))
  page.on('console', message => message.type() === 'error' && errors.push(message.text().slice(0, 300)))
  page.on('dialog', dialog => {
    errors.push(`浏览器自己的弹窗：${dialog.message()}`)
    void dialog.dismiss()
  })
  const ready = () => page.waitForSelector(there, { state: 'attached', timeout: 60000 })
  await page.goto(`${at}?${[quick && 'quick', ask].filter(Boolean).join('&')}`, { waitUntil: 'load', timeout: 90000 })
  await ready()
  await page.waitForTimeout(300)

  let bad = 0
  const written = value => (typeof value === 'string' ? value : JSON.stringify(value))
  const wait = ms => page.waitForTimeout(ms)
  const run = (what, arg) => page.evaluate(what, arg)
  const u = { browser, context, page, errors, engine, theme, width, height, wait, run, ready }

  // What was found.
  Object.assign(u, {
    say: (...words) => console.log('  ', ...words),
    is(what, got, want) {
      const a = written(got),
        ok = want instanceof RegExp ? want.test(a) : a === written(want)
      if (!ok) bad++
      console.log(ok ? '✓' : '✗', what, ok ? '' : `得到 ${a}，应该是 ${want instanceof RegExp ? want : written(want)}`)
      u.flush(what)
      return ok
    },
    flush(what) {
      if (!errors.length) return
      bad++
      console.log('✗', what, '页面报错：', [...new Set(errors.splice(0))].join(' | ').slice(0, 600))
    },
    async step(what, does) {
      try {
        await does()
      } catch (error) {
        bad++
        console.log(`✗ ${what}：走不下去`, String(error.message).split('\n').slice(0, 4).join(' ').slice(0, 400))
        await u.shot(`stuck-${what.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)}`).catch(() => {})
      }
      u.flush(what)
    },
    async end() {
      console.log(bad ? `${bad} 处不对` : '都对')
      await browser.close()
      process.exitCode = bad ? 1 : 0
    },
    shot: (name, clip) =>
      page.screenshot({ path: join(out, `${name}.png`), ...(clip && { clip: { x: clip[0], y: clip[1], width: clip[2], height: clip[3] } }) }),
    // Asked again until it is so, at most `ms`.
    async until(holds, ms = 9000) {
      const began = Date.now()
      while (Date.now() - began < ms) {
        const got = await holds()
        if (got) return got
        await wait(50)
      }
      return null
    },
  })

  // The hand and the keyboard.
  Object.assign(u, {
    async key(name, times = 1, ms = 160) {
      for (let i = 0; i < times; i++) await page.keyboard.press(name)
      await wait(ms)
    },
    type: words => page.keyboard.type(words),
    // Everything in the field chosen and taken out.
    async clear() {
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.press('Backspace')
    },
    // On a Mac WebKit goes to buttons with Option held only, as Safari does.
    tab: (back = false) => page.keyboard.press(`${engine === 'webkit' && mac ? 'Alt+' : ''}${back ? 'Shift+' : ''}Tab`),
    at: (id, x = 0.5, y = 0.5) =>
      run(
        ([id, x, y]) => {
          const board = window.studio.current.get(),
            box = board.box(id),
            p = board.onScreen({ x: box.x + box.w * x, y: box.y + box.h * y }),
            c = board.canvas.getBoundingClientRect()
          return { x: p.x + c.left, y: p.y + c.top }
        },
        [id, x, y],
      ),
    async click(id, x, y, options, ms = 200) {
      const p = await u.at(id, x, y)
      await page.mouse.click(p.x, p.y, options)
      await wait(ms)
    },
    async drag(from, to, { hold, ms = 260 } = {}) {
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 })
      await page.mouse.move(to.x, to.y, { steps: 6 })
      await hold?.()
      await page.mouse.up()
      await wait(ms)
    },
    middle: async one => {
      const box = await one.boundingBox()
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    },
    // A place on the board with nothing on it and none of the interface over it.
    empty: () =>
      run(() => {
        const board = window.studio.current.get(),
          c = board.canvas.getBoundingClientRect()
        for (let y = c.bottom - 150; y > c.top + 90; y -= 24)
          for (let x = c.right - 60; x > c.left + 40; x -= 24)
            if (board.nothingAt({ x: x - c.left, y: y - c.top }) && board.canvas.contains(document.elementFromPoint(x, y)))
              return { x: Math.round(x), y: Math.round(y) }
        return null
      }),
    button: name => page.locator(`button[aria-label="${name}"], [role="button"][aria-label="${name}"]`).first(),
    async press(name, options) {
      await u.button(name).click(options)
      await wait(260)
    },
    // A row of a menu or a list by its words, or by its name where it shows only an icon.
    row: name =>
      page
        .locator('[role^="menuitem"], [role="option"]')
        .and(page.locator(`[aria-label*="${name}"], :has-text("${name}")`))
        .first(),
    async item(name) {
      await u.row(name).click()
      await wait(300)
    },
  })

  // What is there.
  Object.assign(u, {
    chosen: () => run(() => window.studio.current.get().interaction.state.get().selectedIds),
    async choose(...ids) {
      await run(ids => window.studio.current.get().interaction.select({ ids }), ids)
      await wait(260)
    },
    async toBoard() {
      await run(() => window.studio.current.get().focus())
      await wait(60)
    },
    async fit() {
      await u.toBoard()
      await page.keyboard.press('Shift+Digit1')
      await wait(800)
    },
    tool: () => run(() => window.studio.current.get().interaction.state.get().toolId),
    camera: () =>
      run(() => {
        const { x, y, z } = window.studio.current.get().interaction.state.get().camera
        return [x, y, z].map(n => Math.round(n * 1000) / 1000)
      }),
    shapes: () =>
      run(() => {
        const all = window.studio.current.get().session.store.getStoreSnapshot('document').store
        return Object.values(all)
          .filter(one => one.typeName === 'shape')
          .map(({ id, type, x, y, parentId, opacity, isLocked, index, props }) => ({
            id,
            type,
            x,
            y,
            parentId,
            opacity,
            isLocked,
            index,
            props: JSON.parse(JSON.stringify(props)),
            name: props.assetId ? all[props.assetId]?.props.name : props.name,
          }))
      }),
    count: async () => (await u.shapes()).length,
    // What `does` put on the board.
    async made(does) {
      const before = new Set((await u.shapes()).map(({ id }) => id))
      await does()
      return (await u.shapes()).filter(({ id }) => !before.has(id))
    },
    steps: () =>
      run(() =>
        window.studio.current
          .get()
          .steps.get()
          .list.map(step => step.label),
      ),
    marks: () =>
      run(() =>
        window.studio.ui.studio.marks.list
          .get()
          .map(({ id, n, name, shapeId, x, y }) => ({ id, n, name, shapeId, x: +x.toFixed(3), y: +y.toFixed(3) })),
      ),
    // The message as it stands: its words, and its blocks in brackets.
    said: () =>
      run(() =>
        window.studio.ui.studio.composer
          .items()
          .map(one => one.text ?? `[${one.block.n ?? '图'} ${one.block.name}]`)
          .join(''),
      ),
    toasts: () => run(() => window.studio.ui.studio.ui.toasts.get().map(one => one.text)),
    names: selector =>
      run(
        selector =>
          [...document.querySelectorAll(selector)].map(
            one => (one.getAttribute('aria-label') ?? one.textContent.trim()) + (one.disabled ? '（按不动）' : ''),
          ),
        selector,
      ),
    menu: () => run(() => [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].map(one => one.textContent)),
    focus: () =>
      run(() => {
        const one = document.activeElement
        if (!one || one === document.body) return ''
        return one.getAttribute('aria-label') ?? one.closest('[aria-label]')?.getAttribute('aria-label') ?? one.textContent.trim().slice(0, 16)
      }),
    chat: () =>
      run(() => {
        const state = window.studio.agent.state.get(),
          chat = state.chats.find(one => one.id === state.current)
        return { title: chat.title, messages: chat.messages, queue: state.queue.length, working: Boolean(state.working) }
      }),
    async idle(ms = 30000) {
      await wait(200)
      await page.waitForFunction(
        () => {
          const state = window.studio.agent.state.get()
          return !state.working && !state.pending.length
        },
        null,
        { timeout: ms },
      )
      await wait(400)
    },
    async write(words, send = true) {
      await page.click('.st-compose .st-write')
      await page.keyboard.type(words)
      if (send) await page.keyboard.press('Enter')
    },
    async saved(does, ms = 30000) {
      const [file] = await Promise.all([page.waitForEvent('download', { timeout: ms }), does()]),
        path = join(out, file.suggestedFilename())
      await file.saveAs(path)
      return path
    },
    async again() {
      await page.reload({ waitUntil: 'load' })
      await ready()
      await wait(500)
    },
  })
  return u
}
