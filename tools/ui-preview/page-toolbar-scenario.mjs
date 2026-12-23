import { measure } from './scenario.mjs'
import { appeared, centre, over, still } from './steps.mjs'
import { readToolbarPage, toolbarSteps } from './image-toolbar-scenario.mjs'
import { readPageAnnotations } from './page-annotation-steps.mjs'
import { editPageOnce, readPageEditing } from './page-edit-steps.mjs'
import { renderWords } from '../../renderer/words.js'

// The toolbar over a web page and over a film hiCanvas made (#443), met the way a person meets it,
// on the board readings-check.mjs lays out with pages (`pages`: a web page right of the shapes and a
// film below it, each with a file of its own): the page chosen, where the toolbar is painted and how
// its 导出 looks, the hint over it; its menu opened by the pointer, where it is and how it looks, each
// row, a row under the pointer, the chevron turned; shut by pressing 导出 again, by Esc and by a press
// on the board; 导出为 HTML and 导出为图片 chosen, how the button goes on and the file it hands the
// window (its name, kind, and the HTML or the picture's size; nothing is saved); the film's toolbar and
// menu, 导出为 HTML, and 导出为影片, which the check's synthetic film cannot give (the box saying why);
// then 编辑文本 on both (page-edit-steps.mjs), and the web page's 按标注修改 and 按标注生图
// (page-annotation-steps.mjs). In both themes. The same steps run on the old interface, for the readings kept in
// page-toolbar-readings.json, and on the new editor, checked against them; the page is read with the
// image toolbar's helpers (image-toolbar-scenario.mjs). 导出's test id holds the page's id, and a file's
// name its asset's, which each board has its own of: they are read as tool.cowart-export and without it.
const web = [1200, 410], film = [1200, 760], away = [700, 120]

// Runs in the page, given the parts' helpers (scenario.mjs).
const pageParts = parts => {
  const { box, style } = parts
  const round = v => Math.round(v * 10000) / 10000
  const trigger = () => document.querySelector('[data-testid^="tool.cowart-export-"]')
  const icon = e => [...e.querySelectorAll('svg, .ui-icon')].find(x => x.getBoundingClientRect().width)
  // 导出 as it stands: what it says, its hint's words, open or not, greyed or not, its icon, and its
  // chevron's turn and colour.
  const button = () => {
    const e = trigger()
    if (!e) return null
    const chevron = e.querySelector('.cowart-export-chevron, .ui-export-chevron')
    const icons = [...e.querySelectorAll('svg, .ui-icon')].filter(x => !x.closest('.ui-export-chevron') && !x.classList.contains('cowart-export-chevron'))
    return { status: e.dataset.status, label: e.getAttribute('aria-label'), text: e.textContent, expanded: e.getAttribute('aria-expanded'),
      disabled: e.disabled, color: getComputedStyle(e).color, opacity: getComputedStyle(e).opacity,
      icon: icons[0] && box(icons[0]).slice(2), turn: chevron && getComputedStyle(chevron).transform, chevron: chevron && getComputedStyle(chevron).color }
  }
  // Its menu, placed from the button (from its start, how far over it), how it looks, and each row:
  // its words, place, height, icon (placed from the row), words' left edge, font and colours.
  const menu = () => {
    const m = document.querySelector('.cowart-export-popover, .ui-export-menu'), t = trigger()
    if (!m || !t) return null
    const b = box(m), tb = box(t)
    const rows = [...m.querySelectorAll('[role="menuitem"]')].map(e => {
      const r = box(e), i = icon(e), words = [...e.querySelectorAll('span')].find(x => !x.children.length && x.textContent.trim())
      return [e.textContent, round(r[0] - b[0]), round(r[1] - b[1]), r[2], r[3], i ? box(i).map((v, n) => n < 2 ? round(v - r[n]) : v) : null,
        words ? round(box(words)[0] - r[0]) : null,
        ...['font-family', 'font-size', 'font-weight', 'color', 'background-color', 'border-radius'].map(name => getComputedStyle(e).getPropertyValue(name))]
    })
    return { from: round(b[0] - tb[0]), above: round(tb[1] - b[1] - b[3]), width: b[2], height: b[3], label: m.getAttribute('aria-label'),
      focused: m.contains(document.activeElement),
      ...style(m, ['background-color', 'border-top-width', 'border-top-color', 'border-radius', 'box-shadow', 'padding']), rows }
  }
  // Why an export was not done, in its box over 导出: its place from the button, its look and words.
  const failure = () => {
    const e = document.querySelector('.cowart-export-error, .ui-export-failure'), t = trigger()
    if (!e || !t) return null
    const b = box(e), tb = box(t)
    return { from: round(b[0] - tb[0]), above: round(tb[1] - b[1] - b[3]), width: b[2], height: b[3], text: e.textContent, role: e.getAttribute('role'),
      ...style(e, ['background-color', 'color', 'font-size', 'font-weight', 'padding', 'border-radius', 'box-shadow']) }
  }
  // The files handed to the window, caught: each one's name, kind and what is in it (an HTML's text,
  // a picture's size). What an address holds is noted as the address is made: WebKit reads an address
  // fetched after the click only once it has been let go (#716).
  const catchFiles = () => {
    window.__files = []
    const held = window.__held ??= new Map(), make = window.__makeURL ??= URL.createObjectURL.bind(URL)
    URL.createObjectURL = object => { const url = make(object); held.set(url, object); return url }
    HTMLAnchorElement.prototype.click = function () {
      const file = { name: this.download }
      window.__files.push(file)
      Promise.resolve(held.get(this.href) ?? fetch(this.href).then(answer => answer.blob())).then(async blob => {
        const kind = blob.type.split(';')[0]
        if (kind.startsWith('image/')) { const picture = await createImageBitmap(blob); Object.assign(file, { kind, size: [picture.width, picture.height] }) }
        else Object.assign(file, { kind, text: await blob.text() })
      }).catch(error => { file.error = String(error) })
    }
    return true
  }
  const files = () => window.__files.every(file => file.kind || file.error) ? window.__files : null
  return { button, menu, failure, catchFiles, files, trigger: () => trigger() && box(trigger()) }
}

const readPage = async (driver, expression) => {
  const answer = await driver.run(`(() => { try { const t = (${pageParts})((${measure})()); return { value: (${expression})(t) } }
    catch (error) { return { error: String(error.stack) } } })()`)
  if (answer.error) throw new Error(`页面里读 ${expression} 出错：${answer.error}`)
  return answer.value
}

export async function readPageToolbar(driver, { theme = 'light', stage }) {
  const r = {}, s = toolbarSteps(driver), { steps } = s, page = expression => readPage(driver, expression)
  const button = () => page('t => t.button()'), menu = () => page('t => t.menu()')
  const pressExport = async () => { await driver.click(...centre(await page('t => t.trigger()'))); await driver.wait(300); await still(driver) }
  const rowAt = words => appeared(driver, () => driver.run(`(e => e && (r => [r.x + r.width / 2, r.y + r.height / 2])(e.getBoundingClientRect()))(
      [...document.querySelectorAll('[role="menuitem"]')].find(e => e.textContent === ${JSON.stringify(words)}))`), `菜单里没有「${words}」`)
  // A format chosen from the menu: how 导出 goes on (each change, until it is as it was or 15 s: a
  // picture of a page takes seconds on a busy Mac, and 导出完成 stays a while after), and the files
  // handed. One that is over `at once` may be met still on its way or not, by chance: left out.
  const exported = async (words, { atOnce = true } = {}) => {
    await pressExport()
    const at = await rowAt(words)
    await driver.mouse('mouseMoved', ...at); await driver.click(...at)
    const seen = []
    for (const end = Date.now() + 15000; Date.now() < end;) {
      const now = await button(), passing = atOnce && now?.status === 'sending'
      if (!passing && JSON.stringify(seen.at(-1)) !== JSON.stringify(now)) seen.push(now)
      if (seen.length > 1 && now?.status === 'idle' || now?.status === 'error') break
      await driver.wait(50)
    }
    await steps.move(away)
    let files = null
    await over(driver, async () => !(files = await page('t => t.files()')), { most: 4000 })
    const failure = await page('t => t.failure()')
    await page('t => t.catchFiles()')
    return { seen, files, failure }
  }
  await steps.start(theme, away); await still(driver)
  await page('t => t.catchFiles()')
  await pageToolbarStages[stage].walk(r, driver, { ...s, page, button, menu, pressExport, rowAt, exported })
  return JSON.parse(JSON.stringify(r).replaceAll(/tool\.cowart-export-html-shape:[\w-]+/g, 'tool.cowart-export')
    .replaceAll(/"name":"[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}-/g, '"name":"'))
}

async function readWebPage(r, driver, { read, steps, key, choose, page, button, menu, pressExport, rowAt, exported }) {
  // The web page chosen: the toolbar, 导出 and the hint over it.
  await choose(web); await steps.move(away); await still(driver)
  r.bar = await read('t => t.bar()')
  r.looks = await read('t => t.looks()')
  r.button = await button()
  await steps.move(centre(await page('t => t.trigger()'))); await driver.wait(1000); await still(driver)
  r.hint = await read(`t => t.tooltip(document.querySelector('[data-testid^="tool.cowart-export-"]').dataset.testid)`)
  // Its menu, opened by the pointer; a row under it; shut by 导出 again.
  await pressExport()
  r.open = { menu: await menu(), button: await button() }
  await steps.move(await rowAt('导出为图片')); await driver.wait(200); await still(driver)
  r.open.hovered = (await menu())?.rows
  await pressExport()
  r.again = [await menu(), (await button())?.expanded]
  // Shut by Esc, then by a press on the board (which lets the page go).
  await pressExport(); await key('Escape')
  r.escaped = [await menu(), Boolean(await button())]
  await choose(away); await choose(web); await steps.move(away)
  await pressExport(); await choose(away)
  r.pressedAway = [await menu(), Boolean(await button())]
  // 导出为 HTML, then 导出为图片.
  await choose(web); await steps.move(away); await still(driver)
  r.html = await exported('导出为 HTML')
  r.image = await exported('导出为图片', { atOnce: false })
}

async function readFilm(r, driver, { read, steps, choose, page, button, menu, pressExport, exported }) {
  // The film: its toolbar and menu, 导出为 HTML, and 导出为影片.
  await choose(film); await steps.move(away); await still(driver)
  r.filmBar = await read('t => t.bar()')
  r.filmLooks = await read('t => t.looks()')
  await pressExport()
  r.filmMenu = await menu()
  await pressExport()
  r.filmHtml = await exported('导出为 HTML')
  // The film's page is refused a place to run in, for this one export, so the box saying why can be read:
  // the old one was refused it by a bug since mended (#736), and its readings hold that box.
  await driver.run(`(() => { const real = window.__unrefused = window.fetch
    window.fetch = (url, options) => String(url).endsWith('/api/content-host/instances') && options?.method === 'POST'
      ? Promise.resolve(new Response('{}', { status: 403 })) : real.call(window, url, options) })()`)
  r.filmVideo = await exported('导出为影片')
  await driver.run('void (window.fetch = window.__unrefused)')
  // The box saying why stays while the film is chosen; another choice takes it away.
  await choose(away); await choose(film); await steps.move(away); await still(driver)
  r.filmAgain = [await page('t => t.failure()'), await button()]
}

export const pageToolbarStages = {
  web: { seconds: 12, walk: readWebPage, gives: ['bar', 'looks', 'button', 'hint', 'open', 'again', 'escaped', 'pressedAway', 'html', 'image'] },
  film: { seconds: 8, walk: readFilm, gives: ['filmBar', 'filmLooks', 'filmMenu', 'filmHtml', 'filmVideo', 'filmAgain'] },
  // 编辑文本 on both (page-edit-steps.mjs).
  editing: { seconds: 10, walk: async (r, driver, s) => { Object.assign(r, await readPageEditing(driver, s)) },
    gives: ['edit', 'editing', 'done', 'doubled', 'editEscaped', 'editLeft', 'filmEditing', 'filmDone'] },
  // The web page's 按标注修改 and 按标注生图 (page-annotation-steps.mjs), on a page edited before: the request names its file.
  annotations: { seconds: 14, gives: ['annotations'],
    walk: async (r, driver, s) => { await editPageOnce(driver, s); r.annotations = await readPageAnnotations(driver, s) } },
}

// What is left out of the comparison on purpose (readings-parts.mjs), in the old one's readings.
// Differences on purpose (阶段 5 决策页): Esc shuts the menu and keeps the page chosen (#461), the old
// one also letting it go; opened, the menu takes the keys, so the arrows go through its rows, where
// the old one leaves them on the board; in the dark the menu, its rows, the chevron and the box saying
// why keep to the dark, the old one's staying as in the light; once pressed, the old 按标注 buttons come
// into the Tab order, this one's staying out of it as the rest of the toolbar (as the image's); why a page has no
// place to run in is said in plain words, not as an 「实例」 and a number (#854).
const dark = { surface: 'rgb(32, 32, 37)', border: 'rgb(51, 51, 61)', ink: 'rgb(217, 217, 217)', hover: 'rgba(255, 255, 255, 0.05)',
  chevron: 'rgb(189, 192, 194)', failure: 'rgb(251, 146, 60)', shadow: 'rgba(0, 0, 0, 0.5) 0px 10px 30px 0px, rgba(0, 0, 0, 0.5) 0px 2px 8px 0px',
  failureShadow: 'rgba(0, 0, 0, 0.5) 0px 3px 12px 0px' }
export function adjustPageToolbar(reading, old, theme) {
  if (!old) return
  if (reading.escaped?.[1] === false) reading.escaped[1] = true
  if (reading.filmVideo) {
    reading.filmVideo = JSON.parse(JSON.stringify(reading.filmVideo).replaceAll('内容实例请求失败：403', renderWords('zh-cn').content.failed))
  }
  for (const { done, after } of Object.values(reading.annotations?.pressed ?? {})) {
    for (const look of [done?.[1], after?.[1]]) if (look?.tab === 0) look.tab = -1
  }
  const menus = [reading.open?.menu, reading.filmMenu].filter(Boolean)
  for (const menu of menus) menu.focused = true
  if (theme !== 'dark') return
  const rows = [...menus.flatMap(menu => menu.rows), ...reading.open?.hovered ?? []]
  for (const menu of menus) Object.assign(menu, { 'background-color': dark.surface, 'border-top-color': dark.border, 'box-shadow': dark.shadow })
  for (const row of rows) Object.assign(row, { 10: dark.ink, 11: row[11] === 'rgb(244, 244, 245)' ? dark.hover : dark.surface })
  const buttons = [reading.button, reading.open?.button, ...['html', 'image', 'filmHtml', 'filmVideo'].flatMap(step => reading[step]?.seen ?? []),
    reading.filmAgain?.[1]]
  for (const button of buttons) if (button?.chevron) button.chevron = dark.chevron
  for (const failure of [reading.filmVideo?.failure, reading.filmAgain?.[0]]) {
    if (failure) Object.assign(failure, { 'background-color': dark.surface, color: dark.failure, 'box-shadow': dark.failureShadow })
  }
}

export { readPage as readPageToolbarPage, dark as darkExportMenu }
