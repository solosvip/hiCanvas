import { menuSteps } from './main-menu-scenario.mjs'
import { measure } from './scenario.mjs'
import { centre, pointerSteps, still } from './steps.mjs'

// 编辑链接 (#443 part 6), met the way a person meets it, on the three shapes readings-check.mjs lays
// out: opened from the right-click menu's 编辑 over the rectangle; the dialog where it is painted, its
// colours, its title bar and close button, the URL field, the line under it and the two buttons; the
// focus on opening and on Tab; each button under the pointer. An address typed and Enter (what is
// saved, where the focus goes, whether the keys reach the board); opened again from the main menu (the
// address shown, all of it selected), Esc; one the service would not take typed over the link (清除
// in place of 继续), 清除; one typed where there is no link (继续 greyed), 取消; a click on the dimmed
// board, 继续, the field emptied and Enter, the close button; and from the actions panel, Esc. In both
// themes. The same steps run on the old interface, for the readings kept in link-dialog-readings.json,
// and on the new editor, checked against them. An address the service would not take is not sent
// with Enter here: the old one throws then, and shows its error page (an intentional difference).

// Runs in the page, given the parts' helpers (scenario.mjs): what the steps read.
const linkDialog = parts => {
  const { box, style, dialog, find, tile } = parts
  const round = v => Math.round(v * 10000) / 10000
  const content = () => document.querySelector('[role="dialog"]')
  const text = ['color', 'font-size', 'font-weight', 'line-height']
  // The dialog's own parts: the field, the words before it, the line under it and the buttons below.
  const pieces = d => {
    const close = d.firstElementChild.querySelector('button'), input = d.querySelector('input')
    const leaves = [...d.querySelectorAll('*')].filter(e => !e.children.length && e.textContent.trim() && e.getBoundingClientRect().width)
    const label = leaves.find(e => e.textContent.trim() === 'URL')
    // The line the field names as its description, in any language (#539); else the one that speaks of the link.
    const described = input?.getAttribute('aria-describedby') && document.getElementById(input.getAttribute('aria-describedby'))
    const help = described || leaves.find(e => /链接/.test(e.textContent) && !e.closest('h1, h2, h3, button'))
    const buttons = [...d.querySelectorAll('button')].filter(b => b !== close && b.getBoundingClientRect().width)
    return { close, input, label, help, buttons }
  }
  const words = b => b.textContent.trim()
  const looks = () => {
    const d = content()
    if (!d) return null
    const c = box(d), at = e => { const b = box(e); return [round(b[0] - c[0]), round(b[1] - c[1]), b[2], b[3]] }
    const { input, label, help, buttons } = pieces(d)
    return {
      ...dialog(), width: c[2],
      label: [at(label), style(label, text)],
      input: [at(input), input.placeholder,
        style(input, ['background-color', 'border-radius', 'padding', 'border-top', 'caret-color', 'outline-style', 'box-shadow', ...text]),
        style(input, ['color'], '::placeholder')],
      help: [at(help), help.textContent, style(help, text)],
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
  // What it shows now: the address, what of it is selected, the line under it, each button (its
  // words, greyed or not, its colour) and where the focus is.
  const state = () => {
    const d = content()
    if (!d) return null
    const { input, help, buttons } = pieces(d)
    return { value: input.value, selection: [input.selectionStart, input.selectionEnd], help: help?.textContent,
      buttons: buttons.map(b => [words(b), b.disabled, getComputedStyle(b).color]), active: active() }
  }
  // A button of the dialog by its words, or its close button.
  const button = name => {
    const d = content()
    if (!d) return null
    const { close, buttons } = pieces(d)
    return box(name === 'close' ? close : buttons.find(b => words(b) === name))
  }
  // A button under the pointer: its colours and its words'.
  const hovered = name => {
    const b = pieces(content()).buttons.find(e => words(e) === name)
    return [style(b, ['background-color', 'color']), tile(b), ...[...b.querySelectorAll('*')].filter(e => e.getBoundingClientRect().width)
      .map(e => style(e, ['background-color', 'color']))]
  }
  const tool = () => [...document.querySelectorAll('[data-testid^="tools."][aria-pressed="true"]')].map(e => e.dataset.testid)
  // Whether anything is chosen, as the quick 删除 button says.
  const chosen = () => Boolean(find('quick-actions.delete') && !find('quick-actions.delete').disabled)
  return { looks, state, active, button, hovered, tool, chosen, open: () => Boolean(content()) }
}

async function readPage(driver, expression) {
  const answer = await driver.run(`(() => { try { const t = (${linkDialog})((${measure})()); return { value: (${expression})(t) } }
    catch (error) { return { error: String(error.stack) } } })()`)
  if (answer.error) throw new Error(`页面里读 ${expression} 出错：${answer.error}`)
  return answer.value
}

// The rectangle and the ellipse on the synthetic board; a point on the dimmed board below them.
const first = [300, 300], third = [460, 480], outside = [100, 800]

export async function readLinkDialog(driver, { theme = 'light' } = {}) {
  const r = {}, s = menuSteps(driver), read = expression => readPage(driver, expression)
  const { key, letter } = pointerSteps(driver, { key: 300, letter: 300 })
  const settle = async () => { await driver.wait(300); await still(driver) }
  const type = async words => { await driver.cdp('Input.insertText', { text: words }); await settle() }
  const press = async name => { await s.click(centre(await read(`t => t.button(${JSON.stringify(name)})`))); await settle() }
  const state = () => read('t => t.state()')
  // The link the local service keeps for a shape, once it has stopped changing (at most 3 s).
  const saved = async id => {
    const ask = `fetch('/api/canvas' + location.search, { headers: { 'x-hicanvas-client': '1' } }).then(r => r.json())
      .then(j => (j.snapshot?.store ?? j.store ?? {})[${JSON.stringify(id)}]?.props?.url ?? null)`
    let last = await driver.run(ask)
    for (const end = Date.now() + 3000; Date.now() < end;) {
      await driver.wait(400)
      const now = await driver.run(ask)
      if (now === last) return now
      last = now
    }
    return last
  }
  // Opened from the right-click menu's 编辑, over `point`.
  const fromBoard = async point => {
    await s.choose(point); await pointerSteps(driver).rightClick(point); await still(driver)
    await s.rest('context-menu-sub.edit-button', 2)
    await s.click('context-menu.edit-link'); await settle()
  }
  const closed = async id => ({ open: await read('t => t.open()'), active: await read('t => t.active()'), chosen: await read('t => t.chosen()'),
    saved: await saved(id) })

  await s.start(theme)
  await fromBoard(first)
  r.looks = await read('t => t.looks()')
  r.opened = await state()
  r.tabs = []
  for (let i = 0; i < 4; i++) { await key('Tab'); r.tabs.push(await read('t => t.active()')) }
  r.hovered = {}
  for (const name of ['取消', '继续']) {
    await s.move(centre(await read(`t => t.button(${JSON.stringify(name)})`))); await settle()
    r.hovered[name] = await read(`t => t.hovered(${JSON.stringify(name)})`)
  }
  await s.move(outside); await settle()
  await s.click(centre(await read('t => t.looks() && t.button("取消")'))); await settle()

  // An address typed and Enter; the keys reach the board then.
  await fromBoard(first)
  await type('example.com')
  r.typed = await state()
  await key('Enter'); await settle()
  r.entered = await closed('shape:a')
  await letter('h'); r.entered.keys = await read('t => t.tool()'); await letter('v')

  // Opened again from the main menu: the address, all selected; Esc.
  await s.through(['edit-button'], { keepOpen: true })
  await s.click('main-menu.edit-link'); await settle()
  r.again = await state()
  await key('Escape'); await settle()
  r.escaped = await closed('shape:a')

  // One the service would not take, over the link: 清除 in place of 继续; then where there is none: 继续 greyed, 取消.
  await fromBoard(first)
  await letter('a', 4); await type('javascript:alert(1)')
  r.bad = await state()
  await press('清除')
  r.cleared = await closed('shape:a')
  await fromBoard(first)
  await type('javascript:x')
  r.badNone = await state()
  await press('取消')
  r.cancelled = await closed('shape:a')

  // The dimmed board pressed; 继续; the field emptied and Enter; the close button.
  await fromBoard(third)
  await type('abc.com'); await s.click(outside); await settle()
  r.outside = await closed('shape:c')
  await fromBoard(third)
  await type('abc.com'); await press('继续')
  r.continued = await closed('shape:c')
  await fromBoard(third)
  await key('Backspace')
  r.emptied = await state()
  await key('Enter'); await settle()
  r.emptiedEntered = await closed('shape:c')
  await fromBoard(third)
  await type('abc.com'); await press('close')
  r.closeButton = await closed('shape:c')

  // From the actions panel; Esc.
  await s.choose(first)
  await s.click('actions-menu.button'); await settle()
  await s.click('actions-menu.edit-link'); await settle()
  r.panel = [await read('t => t.open()'), await read('t => t.active()')]
  await key('Escape'); await settle()
  r.panel.push(await read('t => t.open()'), await read('t => t.active()'), await read('t => t.chosen()'))
  return r
}

// What is left out of the comparison on purpose (readings-parts.mjs). The colour of the line under the
// title, which neither draws. In the old one's readings: Esc closes only the dialog, the object
// staying chosen, as Esc closes only the top layer elsewhere (#461, 阶段 5 决策页), the old one's
// letting go of it too; and an address is saved as the browser writes it (#205: a bare host ends in
// /), the old one's as it was typed with https:// before it.
export function adjustLinkDialog(reading, old) {
  if (reading.looks) reading.looks['header-border-bottom'] = reading.looks['header-border-bottom'].replace(/ rgba?\(.*\)$/, '')
  if (!old) return
  if (reading.escaped) reading.escaped.chosen = true
  if (reading.panel) reading.panel[4] = true
  const written = url => url ? new URL(url).href : url
  for (const step of Object.values(reading)) if (step && typeof step === 'object' && 'saved' in step) step.saved = written(step.saved)
  if (reading.again?.value) {
    const full = reading.again.selection[1] === reading.again.value.length
    reading.again.value = written(reading.again.value)
    if (full) reading.again.selection[1] = reading.again.value.length
  }
}
