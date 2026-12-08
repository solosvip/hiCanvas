import { menuSteps } from './main-menu-scenario.mjs'
import { measure } from './scenario.mjs'
import { centre, pointerSteps, still } from './steps.mjs'

// 创建嵌入 (#443 part 7), met the way a person meets it, on the three shapes readings-check.mjs lays
// out: opened from the main menu; the dialog where it is painted, its colours, its title bar and close
// button, the list of services (each row's words, size and colours, where its name and its mark sit;
// the marks themselves are each service's own, #449), how far the list scrolls; the focus on opening
// and on Tab; a row under the pointer. A service chosen: the title naming it, URL and its field, the
// line under it, 返回, 取消 and 创建; an address it will not take, one it will, each button under the pointer; Enter: what is made on the board
// (where, how big, its address), what is chosen and where the focus goes. Opened again with ⌘I: 返回
// to the list, Esc; a service and 取消; a service and the close button; a service and a press on the
// dimmed board; 创建 pressed, and then 编辑 in the main menu with that embed chosen. In both themes. The same steps run on the old interface, for the readings
// kept in embed-dialog-readings.json, and on the new editor, checked against them.

// Runs in the page, given the parts' helpers (scenario.mjs): what the steps read.
const embedDialog = parts => {
  const { box, style, dialog, tile } = parts
  const round = v => Math.round(v * 10000) / 10000
  const content = () => document.querySelector('[role="dialog"]')
  const text = ['color', 'font-size', 'font-weight', 'line-height']
  const words = b => b.textContent.trim()
  const shown = e => e.getBoundingClientRect().width > 0
  const pieces = d => {
    const close = d.firstElementChild.querySelector('button'), input = d.querySelector('input')
    const leaves = [...d.querySelectorAll('*')].filter(e => !e.children.length && e.textContent.trim() && shown(e))
    const label = input && leaves.find(e => e.textContent.trim() === 'URL')
    // The line under the field: what follows the row of URL and its field.
    const help = input?.parentElement.nextElementSibling ?? null
    const buttons = [...d.querySelectorAll('button')].filter(b => b !== close && shown(b))
    return { close, input, label, help, buttons }
  }
  const looks = () => {
    const d = content()
    if (!d) return null
    const c = box(d), at = e => { const b = box(e); return [round(b[0] - c[0]), round(b[1] - c[1]), b[2], b[3]] }
    const { input, label, help, buttons } = pieces(d)
    const body = d.children[1]
    const look = {
      ...dialog(), width: c[2], title: d.querySelector('h1, h2, h3')?.textContent ?? d.firstElementChild.firstElementChild.textContent,
      scroll: [body.scrollHeight, body.clientHeight],
    }
    if (!input) {
      // A row's name and its mark, where each sits in the row, and what is under each.
      const parts = b => [...b.children].filter(shown).map(e => {
        const r = box(b), q = box(e)
        return [[round(q[0] - r[0]), round(q[1] - r[1]), q[2], q[3]], style(e, ['background-color', 'border-radius'])]
      })
      look.rows = buttons.map(b => [at(b), words(b), style(b, ['background-color', 'border-radius', 'padding', 'cursor', 'gap', 'justify-content', ...text]),
        tile(b), parts(b)])
      return look
    }
    return {
      ...look,
      label: [at(label), style(label, text)],
      input: [at(input), input.placeholder,
        style(input, ['background-color', 'border-radius', 'padding', 'border-top', 'caret-color', 'outline-style', 'box-shadow', ...text]),
        style(input, ['color'], '::placeholder')],
      help: help ? [at(help), help.textContent, style(help, text)] : null,
      buttons: buttons.map(b => [at(b), words(b), style(b, ['background-color', 'border-radius', 'cursor', ...text])]),
    }
  }
  // Where the focus is: the board (the old one's body, or either one's board), the field, or a button by its words.
  const active = () => {
    const e = document.activeElement
    if (!e || e === document.body || e.matches('[role="application"], .hicanvas-new-editor-canvas')) return 'board'
    if (e.tagName === 'INPUT') return 'input'
    return e.dataset?.testid ?? (words(e) || e.getAttribute('aria-label'))
  }
  // What it shows now: the title, the address, the line under the field, each button (its words, greyed
  // or not, its colour) and where the focus is; on the list, how far it is scrolled.
  const state = () => {
    const d = content()
    if (!d) return null
    const { input, help, buttons } = pieces(d)
    const title = (d.querySelector('h1, h2, h3') ?? d.firstElementChild.firstElementChild).textContent
    if (!input) return { title, rows: buttons.length, scrolled: d.children[1].scrollTop, active: active() }
    return { title, value: input.value, help: help?.textContent ?? null, buttons: buttons.map(b => [words(b), b.disabled, getComputedStyle(b).color]),
      active: active() }
  }
  // A button of the dialog by its words (a service's row too), or its close button.
  const button = name => {
    const d = content()
    if (!d) return null
    const { close, buttons } = pieces(d)
    return box(name === 'close' ? close : buttons.find(b => words(b) === name))
  }
  // A button under the pointer: its colours and its words'.
  const hovered = name => {
    const b = pieces(content()).buttons.find(e => words(e) === name)
    return [style(b, ['background-color', 'color']), tile(b), ...[...b.querySelectorAll('*')].filter(shown)
      .filter(e => !e.matches('img, svg, svg *')).map(e => style(e, ['background-color', 'color']))]
  }
  return { looks, state, active, button, hovered, box, open: () => Boolean(content()) }
}

async function readPage(driver, expression) {
  const answer = await driver.run(`(() => { try { const t = (${embedDialog})((${measure})()); return { value: (${expression})(t) } }
    catch (error) { return { error: String(error.stack) } } })()`)
  if (answer.error) throw new Error(`页面里读 ${expression} 出错：${answer.error}`)
  return answer.value
}

// A point on the dimmed board left of the dialog; addresses each service would and would not take.
const outside = [100, 800]
const video = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', map = 'https://www.desmos.com/calculator/abcdefghij'

export async function readEmbedDialog(driver, { theme = 'light' } = {}) {
  const r = {}, s = menuSteps(driver), read = expression => readPage(driver, expression)
  const { key, letter } = pointerSteps(driver, { key: 300, letter: 300 })
  const settle = async () => { await driver.wait(300); await still(driver) }
  const type = async words => { await driver.cdp('Input.insertText', { text: words }); await settle() }
  const press = async name => { await s.click(centre(await read(`t => t.button(${JSON.stringify(name)})`))); await settle() }
  const state = () => read('t => t.state()')
  // The embeds the local service keeps (address, place, size), and what is chosen, once still (at most 3 s).
  const embeds = async () => {
    const ask = `fetch('/api/canvas' + location.search, { headers: { 'x-hicanvas-client': '1' } }).then(r => r.json())
      .then(j => Object.values(j.snapshot?.store ?? j.store ?? {}).filter(s => s.typeName === 'shape' && s.type === 'embed')
        .map(s => [s.props.url, Math.round(s.x), Math.round(s.y), s.props.w, s.props.h]).sort().join(';'))`
    let last = await driver.run(ask)
    for (const end = Date.now() + 3000; Date.now() < end;) {
      await driver.wait(400)
      const now = await driver.run(ask)
      if (now === last) break
      last = now
    }
    return last
  }
  const chosen = () => driver.run(`Boolean(document.querySelector('[data-testid="quick-actions.delete"]:not([disabled])'))`)
  const closed = async () => ({ open: await read('t => t.open()'), active: await read('t => t.active()'), chosen: await chosen(), embeds: await embeds() })
  const fromMenu = async () => { await s.openMenu(); await s.click('main-menu.insert-embed'); await settle() }
  const shortcut = async () => { await letter('i', 4); await settle() }

  await s.start(theme)
  await fromMenu()
  r.list = await read('t => t.looks()')
  r.listOpened = await state()
  r.tabs = []
  for (let i = 0; i < 3; i++) { await key('Tab'); r.tabs.push(await read('t => t.active()')) }
  await s.move(centre(await read('t => t.button("YouTube")'))); await settle()
  r.rowHovered = await read('t => t.hovered("YouTube")')
  // A service chosen: how it looks, what has the focus; an address it will not take, then one it will.
  await press('YouTube')
  r.service = await read('t => t.looks()')
  r.serviceOpened = await state()
  await type('https://example.com/watch')
  r.wrong = await state()
  r.wrongLooks = await read('t => t.looks()')
  // All of it chosen, as ⌘A would (offscreen, ⌘A does not reach a field), and written over.
  await driver.run('document.activeElement.select()'); await type(video)
  r.right = await state()
  r.hovered = {}
  for (const name of ['返回', '取消', '创建']) {
    await s.move(centre(await read(`t => t.button(${JSON.stringify(name)})`))); await settle()
    r.hovered[name] = await read(`t => t.hovered(${JSON.stringify(name)})`)
  }
  // Enter with the field pressed again (the pointer having been over the buttons).
  await s.click(centre(await read('t => t.box(document.querySelector("[role=dialog] input"))')))
  r.pressedField = await read('t => t.active()')
  await key('Enter'); await settle()
  r.enteredState = await state()
  r.entered = await closed()
  if (r.entered.open) { await press('创建'); r.enteredCreated = await closed() }
  await letter('h'); r.keys = await driver.run(`[...document.querySelectorAll('[data-testid^="tools."][aria-pressed="true"]')].map(e => e.dataset.testid)`)
  await letter('v')

  // ⌘I: a service, 返回 to the list; Esc.
  await s.choose(outside)
  await shortcut()
  r.shortcut = await state()
  await press('Desmos')
  await press('返回')
  r.back = await state()
  await key('Escape'); await settle()
  r.escaped = await closed()
  // A service and 取消; the close button; a press on the dimmed board; an address and 创建.
  for (const [step, how] of [['cancelled', '取消'], ['closeButton', 'close'], ['outside', null]]) {
    await fromMenu()
    await press('Desmos'); await type(map)
    if (how) await press(how)
    else { await s.click(outside); await settle() }
    r[step] = await closed()
  }
  await fromMenu()
  await press('Desmos'); await type(map)
  await press('创建')
  r.created = await closed()
  // The embed just made, chosen: 编辑 in the main menu, with its row that turns it into a bookmark
  // (#445). The row is not pressed: the bookmark would ask for the service's page.
  r.createdEdit = await s.through(['edit-button'])
  return r
}

// The old one's rows this one leaves out on purpose (said below).
const leftOut = ['AI 网页', 'Val Town']

// What is compared, alike on both sides: the line under the field as it reads (the old one ends it with
// a space, and keeps an empty one as a no-break space); the colour of the line under the title, which
// neither draws. In the old one's readings, what this one does
// on purpose: no AI 网页 row at the top of the list (a page hiCanvas made is not one to paste an address
// of) and no Val Town row (it shuts down on 2027-01-10; the user chose on 2026-12-08 to take it off now,
// #443), so the rows below each, the list's height and where the dialog stands move up; each
// service's own mark where the old one's icon was, with no white tile under it (#449, the user's
// choice on 2026-12-08); CodePen spelt as the service spells it (the old one's Codepen); Enter in a field whose address will do makes
// the embed, as 创建 does (the old one's only leaves the field, 创建 then pressed).
export function adjustEmbedDialog(reading, old) {
  const trim = help => { if (help) help[1] = help[1].trim() }
  for (const step of [reading.list, reading.service, reading.wrongLooks]) {
    trim(step?.help)
    // The colour of the line under the title, which neither draws.
    if (step) step['header-border-bottom'] = step['header-border-bottom'].replace(/ rgba?\(.*\)$/, '')
  }
  for (const step of Object.values(reading)) if (step && typeof step === 'object' && typeof step.help === 'string') step.help = step.help.trim()
  if (!old) return
  const named = words => leftOut.reduce((all, name) => all.replace(name, ''), words).replace('Codepen', 'CodePen')
  const list = reading.list
  if (list?.rows?.some(row => leftOut.includes(row[1]))) {
    const pitch = list.rows[1][0][1] - list.rows[0][0][1], before = list.height
    let gone = 0
    list.rows = list.rows.flatMap(([at, words, ...rest]) => leftOut.includes(words) ? (gone += 1, [])
      : [[[at[0], at[1] - pitch * gone, at[2], at[3]], named(words), ...rest]])
    const body = list.scroll[0] - pitch * gone
    list.height = Math.min(before, list.header[3] + body)
    list.top += (before - list.height) / 2
    list.scroll = [body, list.height - list.header[3]]
  }
  for (const step of [reading.listOpened, reading.shortcut, reading.back]) if (step?.rows) step.rows -= leftOut.length
  if (reading.back?.active) reading.back.active = named(reading.back.active)
  // No tile under a mark (#449).
  const bare = look => ({ ...look, 'background-color': 'rgba(0, 0, 0, 0)', ...'border-radius' in look && { 'border-radius': '0px' } })
  for (const row of list?.rows ?? []) if (row[4]?.[1]) row[4][1] = [row[4][1][0], bare(row[4][1][1])]
  if (reading.rowHovered?.[3]) reading.rowHovered[3] = bare(reading.rowHovered[3])
  if (reading.tabs) reading.tabs = reading.tabs.map(at => ({ 'AI 网页': 'tldraw', tldraw: 'Figma' })[at] ?? named(at))
  if (reading.enteredCreated) {
    reading.enteredState = null
    reading.entered = reading.enteredCreated
    delete reading.enteredCreated
  }
}
