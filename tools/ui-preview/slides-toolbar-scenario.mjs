import { createHash } from 'node:crypto'
import { samePlayer } from './same-names.mjs'
import { appeared, centre, still } from './steps.mjs'
import { toolbarSteps } from './image-toolbar-scenario.mjs'
import { darkExportMenu as dark, readPageToolbarPage } from './page-toolbar-scenario.mjs'
import { readSlidesAnnotation } from './slides-annotation-steps.mjs'

// The toolbar over a slide set (#443 part 5), met the way a person meets it, on the board
// readings-check.mjs lays out with `slidesBoard`: a set of two pages (a web page hiCanvas made, which
// links to an address online, and a picture), a red note below it, and an empty set right of it. The set chosen: where the toolbar
// is painted, how 导出 looks and the hint over it; its menu opened, each row, a row under the pointer,
// shut by 导出 again; 导出为图片 and 导出为 HTML chosen, how the button goes on and what is handed to the
// local service (each file: its folder, name, kind and what is in it; and the pages made ready, with
// the online addresses they still need), the service saving them into the synthetic board's exports;
// the empty set, its 导出 greyed and not opening, no 按标注修改; 按标注修改 on the set (slides-annotation-steps.mjs);
// the set locked (⇧L lets it go) and chosen with the right button, the toolbar over it. In both themes. The same steps run on the old interface, for the
// readings kept in slides-toolbar-readings.json, and on the new editor, checked against them; the
// page is read with the image and page toolbars' helpers. The ids in test ids, addresses and requests
// are each board's own: they are read without them. 演示幻灯片 (#447) stands between 导出 and 按标注修改;
// what it opens is slides-show-scenario.mjs's.
const full = [140, 546], empty = [1220, 546], away = [700, 120]

// The made-up slide sets, added through the board's own routes with its revision (`api(path, method,
// body)` asks the service, `id` names the board): their frames and the note (red words, as the
// annotation tool writes them), then the web page and the picture, each placed into the set as
// hiCanvas places a new page.
const slideHtml = '<!doctype html><html><head><meta charset="utf-8"><title>Slide 1</title><style>body{margin:0;font:24px sans-serif;'
  + 'background:#e8f0ff;color:#333}h1{margin:24px}</style></head><body><h1>Slide 1</h1><a href="https://example.invalid/probe">Probe link</a></body></html>'
const slidePicture = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="144"><rect width="256" height="144" fill="#fff2e0"/>'
  + '<circle cx="64" cy="72" r="40" fill="#f4a259"/></svg>'
export async function slidesBoard(api, id, at) {
  const query = `?conversation=${id}`
  const written = answer => { if (!answer.revision) throw new Error(`幻灯片画板没建成：${JSON.stringify(answer)}`); return answer.revision }
  const meta = { cowartAiSlides: true, cowartAiSlidesVersion: 1, cowartAiSlidesFlow: 'horizontal', cowartAiSlidesGap: 32, cowartAiSlidesPadding: 12 }
  const sets = [['shape:probe-slides', 120, 560, 560, 200], ['shape:probe-slides-empty', 1200, 560, 200, 120]]
  const words = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '标题改成蓝色' }] }] }
  // Its words are 32.4 high, so that their foot is at 1203.8, where the old and the new screenshot are
  // the same size (see slides-annotation-steps.mjs).
  const note = { type: 'create_shape', id: 'shape:probe-note', shapeType: 'text', x: 200, y: 1171.4, props: { color: 'red', richText: words },
    meta: { cowartAnnotationText: true } }
  at = written(await api(`/api/canvas/operations${query}`, 'POST', { expectedRevision: at, operations: [...sets.map(([shape, x, y, w, h]) =>
    ({ type: 'create_shape', id: shape, shapeType: 'frame', x, y, meta, props: { w, h, name: 'AI 幻灯片' } })), note] }))
  at = written(await api(`/api/canvas/html${query}`, 'POST', { expectedRevision: at, htmlContent: slideHtml, fileName: 'probe-slide-1.html',
    draftShapeId: 'shape:probe-slides', displayWidth: 256, displayHeight: 144, avoidOverlap: false }))
  const image = { src: `data:image/svg+xml;base64,${Buffer.from(slidePicture).toString('base64')}`, name: 'probe-slide-2.svg', w: 256, h: 144,
    mimeType: 'image/svg+xml' }
  const operations = [{ type: 'insert_image', args: { draftShapeId: 'shape:probe-slides', displayWidth: 256, displayHeight: 144 }, image }]
  return written(await api(`/api/canvas/operations${query}`, 'POST', { expectedRevision: at, operations }))
}

// Runs in the page: what is handed to the local service for 导出, caught on its way and let through,
// the first request held until `window.__release()` (so that 正在导出 is read however fast it goes).
// Each file: its folder, subfolder, name, kind, whether it may overwrite or must make a new folder,
// what is in it (an HTML's text, or its length and digest when long; a picture's size) and the folder
// it went into; the pages made ready: how many, from where, and the online addresses they still need.
// A long one is compared by its length and digest, the player in it by what it does rather than by
// the names its variables got (same-names.mjs, #799).
const fingerprint = save => {
  if (typeof save.text !== 'string' || save.text.length < 2000) return save
  const text = samePlayer(save.text)
  return { ...save, text: { length: text.length, sha256: createHash('sha256').update(text).digest('hex') } }
}
const catchSaves = () => {
  window.__saves = []
  const hold = new Promise(release => { window.__release = release })
  const real = window.__realFetch ??= window.fetch.bind(window)
  // The player's first line names its sources' digest, which any edit to them changes, the player
  // or not; what is compared is the player itself (#545).
  const own = text => text.replaceAll(/\/c\/[^/"'\s]+\/(?=assets\/|page-assets\/)/g, '/c/board/')
    .replaceAll(/[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}-?/g, '')
    .replaceAll(/(\/\/ hiCanvas [a-z-]+-bundle sha256:)[\da-f]{64}/g, '$1')
  const content = async (entry, dataUrl, kind) => {
    const blob = await (await real(dataUrl)).blob()
    if (kind.startsWith('image/')) { const picture = await createImageBitmap(blob); entry.size = [picture.width, picture.height]; return }
    entry.text = own(await blob.text())
  }
  window.fetch = async (input, init) => {
    const path = new URL(String(input?.url ?? input), location.href).pathname
    if (!['/api/exports/file', '/api/content-host/slides-export'].includes(path)) return real(input, init)
    await hold
    const body = JSON.parse(init.body)
    if (path === '/api/content-host/slides-export') {
      // Asked for page after page (#874), and read as the set the old one asked for at once.
      let entry = window.__saves.find(save => save.prepare)
      if (!entry) window.__saves.push(entry = { prepare: [], online: [] })
      entry.prepare.push([own(body.page.html).length, body.page.sourceUrl ? own(body.page.sourceUrl) : null])
      const answer = await real(input, init)
      entry.online.push(...(await answer.clone().json()).externalResources ?? [])
      return answer
    }
    const entry = { directoryName: body.directoryName, subdirectory: body.subdirectory ?? null, fileName: body.fileName, mimeType: body.mimeType,
      overwrite: body.overwrite ?? null, uniqueDirectory: body.uniqueDirectory ?? null }
    window.__saves.push(entry)
    await content(entry, body.dataUrl, body.mimeType)
    const answer = await real(input, init)
    entry.saved = (await answer.clone().json()).directoryName ?? null
    return answer
  }
  return true
}

export async function readSlidesToolbar(driver, { theme = 'light', stage }) {
  const r = {}, s = toolbarSteps(driver), { steps } = s, page = expression => readPageToolbarPage(driver, expression)
  const button = () => page('t => t.button()'), menu = () => page('t => t.menu()')
  const pressExport = async () => { await driver.click(...centre(await page('t => t.trigger()'))); await driver.wait(300); await still(driver) }
  const rowAt = words => appeared(driver, () => driver.run(`(e => e && (r => [r.x + r.width / 2, r.y + r.height / 2])(e.getBoundingClientRect()))(
      [...document.querySelectorAll('[role="menuitem"]')].find(e => e.textContent === ${JSON.stringify(words)}))`), `菜单里没有「${words}」`)
  const saves = async () => (await driver.run('window.__saves')).map(fingerprint)
  // A format chosen from the menu: how 导出 goes on (each change, until it is as it was or 10 s; once
  // 正在导出 is read, 导出 is pressed again, which opens nothing, and the service is answered), and what
  // was handed to the local service.
  const exported = async words => {
    await driver.run(`(${catchSaves})()`)
    await pressExport()
    const at = await rowAt(words)
    await driver.mouse('mouseMoved', ...at); await driver.click(...at)
    const seen = []
    let again = null
    for (const end = Date.now() + 10000; Date.now() < end;) {
      const now = await button()
      if (JSON.stringify(seen.at(-1)) !== JSON.stringify(now)) seen.push(now)
      if (now?.status === 'sending' && !again) {
        await driver.click(...centre(await page('t => t.trigger()'))); await driver.wait(300)
        again = [await menu(), (await button())?.status]
        await driver.run('window.__release()')
      }
      if (seen.length > 1 && now?.status === 'idle' || now?.status === 'error') break
      await driver.wait(50)
    }
    await steps.move(away)
    return { seen, again, saves: await saves(), failure: await page('t => t.failure()') }
  }
  await steps.start(theme, away); await still(driver)
  await slidesToolbarStages[stage].walk(r, driver, { ...s, page, button, menu, pressExport, rowAt, exported })
  return JSON.parse(JSON.stringify(r).replaceAll(/tool\.cowart-export-slides-shape:[\w-]+/g, 'tool.cowart-export-slides'))
}

async function readExports(r, driver, { read, steps, choose, button, menu, pressExport, rowAt, exported, page }) {
  // The set chosen: the toolbar, 导出 and the hint over it.
  await choose(full); await steps.move(away); await still(driver)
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
  // 导出为图片, then 导出为 HTML.
  await steps.move(away); await still(driver)
  r.image = await exported('导出为图片')
  r.html = await exported('导出为 HTML')
}

async function readEmptyAndNotes(r, driver, { read, steps, key, choose, press, button, menu, pressExport }) {
  // The empty set: 导出 greyed; pressed, nothing opens.
  await choose(empty); await steps.move(away); await still(driver)
  r.empty = { bar: await read('t => t.bar()'), looks: await read('t => t.looks()'), button: await button() }
  await pressExport()
  r.empty.pressed = [await menu(), await button()]
  r.empty.annotation = await read('t => Boolean(t.find("tool.cowart-slides-annotation-edit"))')

  // 按标注修改 on the set.
  r.annotation = await readSlidesAnnotation(driver, { read, choose, press, steps })

  // Locked: ⇧L lets it go; chosen with the right button, the toolbar over it, while its menu is open
  // and once Esc has shut that.
  await choose(away); await choose(full); await steps.move(away)
  await steps.letter('l', 8); await driver.wait(300); await still(driver)
  r.locked = { after: await read('t => t.shown()') }
  await steps.rightClick(full); await still(driver)
  // A slow machine draws the toolbar late, so each reading waits until it is there (#799).
  r.locked.menu = await appeared(driver, () => read('t => t.bar()'), '锁定后点右键，工具条没出来')
  await key('Escape')
  r.locked.bar = await read('t => t.bar()')
  r.locked.button = await button()
}

export const slidesToolbarStages = {
  exports: { seconds: 10, walk: readExports, gives: ['bar', 'looks', 'button', 'hint', 'open', 'again', 'image', 'html'] },
  notes: { seconds: 14, walk: readEmptyAndNotes, gives: ['empty', 'annotation', 'locked'] },
}

// What is left out of the comparison on purpose (readings-parts.mjs), in the old one's readings: as the
// web page's 导出 (page-toolbar-scenario.mjs, 阶段 5 决策页), opened, the menu takes the keys; in the
// dark the menu, its rows and the chevron keep to the dark, the old one's staying as in the light; as
// the web page's 按标注 buttons, once pressed the old 按标注修改 comes into the Tab order, this one's
// staying out of it as the rest of the toolbar.
export function adjustSlidesToolbar(reading, old, theme) {
  if (!old) return
  if (reading.open?.menu) reading.open.menu.focused = true
  for (const { done, after } of [reading.annotation?.pressed, reading.annotation?.again].filter(Boolean)) {
    for (const look of [done?.[1], after?.[1]]) if (look?.tab === 0) look.tab = -1
  }
  if (theme !== 'dark') return
  const menu = reading.open?.menu
  if (menu) Object.assign(menu, { 'background-color': dark.surface, 'border-top-color': dark.border, 'box-shadow': dark.shadow })
  for (const row of [...menu?.rows ?? [], ...reading.open?.hovered ?? []]) {
    Object.assign(row, { 10: dark.ink, 11: row[11] === 'rgb(244, 244, 245)' ? dark.hover : dark.surface })
  }
  const buttons = [reading.button, reading.open?.button, ...reading.image?.seen ?? [], ...reading.html?.seen ?? [], reading.empty?.button,
    reading.empty?.pressed?.[1], reading.locked?.button]
  for (const button of buttons) if (button?.chevron) button.chevron = dark.chevron
}
