import { centre, still } from './steps.mjs'

// 编辑文本 on the web page and the film (#443 part 4b), met as a person meets it, a stage of the page
// toolbar's steps (page-toolbar-scenario.mjs): the page chosen, 编辑文本 and
// its hint; pressed, the toolbar with 完成编辑 alone and its hint, where the keys are and whether the
// page takes the pointer; a letter typed into the page (with input of its own: the page is a frame of
// another origin) and 完成编辑 pressed, the toolbar then and what the page's file now holds; a double
// press on the page, a letter, Esc in the page; a double press, a letter, a press on the board; the
// film's 编辑文本 and 完成编辑. `helpers` are the toolbar's (image-toolbar-scenario.mjs).
const web = [1200, 410], film = [1200, 760], away = [700, 120]
const EDIT = 'tool.cowart-html-draft-dom-edit'
// Where in the page a letter is typed: in its heading, after the first letter.
const IN_HEADING = [80, 60]

// The page's own frame at a point, reached with input of its own.
async function frameInput(driver, [x, y]) {
  const src = await driver.run(`[...document.querySelectorAll('iframe')]
    .find(f => (b => b.x < ${x} && b.right > ${x} && b.y < ${y} && b.bottom > ${y})(f.getBoundingClientRect()))?.src`)
  const { targetInfos } = await driver.cdp('Target.getTargets')
  const target = src && targetInfos.find(t => t.type === 'iframe' && new URL(t.url).origin === new URL(src).origin)
  if (!target) throw new Error(`找不到 ${x},${y} 那个网页自己的框`)
  return (await driver.cdp('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId
}
async function typeIn(driver, point, text) {
  const session = await frameInput(driver, point)
  for (const kind of ['mousePressed', 'mouseReleased']) {
    await driver.cdp('Input.dispatchMouseEvent', { type: kind, x: IN_HEADING[0], y: IN_HEADING[1], button: 'left', clickCount: 1 }, session)
  }
  await driver.wait(200)
  await driver.cdp('Input.insertText', { text }, session)
  await driver.wait(300)
  return session
}

// The web page edited once and saved, not read: its file is then the one an edit keeps it in.
export async function editPageOnce(driver, { choose, press }) {
  await choose(web); await still(driver)
  await press(EDIT); await driver.wait(1000); await still(driver)
  await typeIn(driver, web, 'X')
  await press(EDIT); await driver.wait(600); await still(driver)
}

export async function readPageEditing(driver, { read, choose, press, steps }) {
  const r = {}
  const items = async () => (await read('t => t.bar()'))?.items.map(([id]) => id) ?? null
  const escape = async session => {
    for (const kind of ['rawKeyDown', 'keyUp']) {
      await driver.cdp('Input.dispatchKeyEvent', { type: kind, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, session)
    }
  }
  // The page as its file now holds it (its body), once it is saved.
  const saved = async before => {
    for (let tries = 0; tries < 50; tries++) {
      const body = await driver.run(`(async () => {
        const id = new URLSearchParams(location.search).get('conversation')
        const answer = await (await fetch('/api/canvas?conversation=' + id, { headers: { 'x-hicanvas-client': '1' } })).json()
        const shape = Object.values(answer.snapshot.store).find(x => x.type === 'embed' && x.meta?.cowartHtmlDraft && !x.meta.cowartFilm)
        const text = await (await fetch(shape.meta.cowartHtmlDraftAssetUrl.replace(/^https?:\\/\\/cowart\\.local/, ''))).text()
        return text.slice(text.indexOf('<body'), text.indexOf('</body>')) })()`)
      if (body !== before) return body
      await driver.wait(100)
    }
    return before
  }
  // Where the keys are, and whether the page takes the pointer and is in the order of Tab.
  const frame = () => driver.run(`(() => {
    const f = [...document.querySelectorAll('iframe')]
      .find(f => (b => b.x < ${web[0]} && b.right > ${web[0]} && b.y < ${web[1]} && b.bottom > ${web[1]})(f.getBoundingClientRect()))
    return { focused: document.activeElement === f, pointer: getComputedStyle(f).pointerEvents, tab: f.tabIndex } })()`)
  const double = async point => { await driver.doubleClick(...point); await driver.wait(1200); await still(driver) }
  const settled = async () => { await steps.move(away); await driver.wait(300); await still(driver) }

  await choose(away); await choose(web); await settled()
  const start = await saved(null)
  r.edit = { frame: await frame() }
  await steps.move(await centreOf(read, EDIT)); await driver.wait(1000); await still(driver)
  r.edit.hint = await read(`t => t.tooltip(${JSON.stringify(EDIT)})`)
  await press(EDIT); await driver.wait(1000); await settled()
  r.editing = { bar: await read('t => t.bar()'), looks: await read('t => t.looks()'), frame: await frame() }
  await steps.move(await centreOf(read, EDIT)); await driver.wait(1000); await still(driver)
  r.editing.hint = await read(`t => t.tooltip(${JSON.stringify(EDIT)})`)
  await typeIn(driver, web, 'X')
  await press(EDIT); await driver.wait(600); await settled()
  r.done = { bar: await items(), frame: await frame(), page: await saved(start) }
  // A double press on the page, a letter, Esc in the page: saved, the page still chosen.
  await choose(web); await settled()
  await double(web)
  r.doubled = { bar: await items(), frame: await frame() }
  await escape(await typeIn(driver, web, 'Y')); await driver.wait(600); await settled()
  r.editEscaped = { bar: await items(), frame: await frame(), page: await saved(r.done.page) }
  // A double press, a letter, a press on the board: saved, nothing chosen.
  await double(web)
  await typeIn(driver, web, 'Z')
  await choose(away); await driver.wait(600); await settled()
  r.editLeft = { bar: await items(), frame: await frame(), page: await saved(r.editEscaped.page) }
  // The film: 编辑文本, then 完成编辑 with nothing written.
  await choose(film); await settled()
  await press(EDIT); await driver.wait(1000); await settled()
  r.filmEditing = await read('t => t.bar()')
  await press(EDIT); await driver.wait(600); await settled()
  r.filmDone = await items()
  return r
}

const centreOf = async (read, id) => centre(await read(`t => (e => e && t.box(e))(t.find(${JSON.stringify(id)}))`))
