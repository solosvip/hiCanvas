import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pngPixels } from '../png-pixels.mjs'
import { newWebKitPage } from '../webkit-page.mjs'
import { prepareCopyImageWebKit } from './copy-image-webkit.mjs'
import { untilDrawn } from './wait-ready.mjs'

const check = (condition, message) => { if (!condition) throw new Error(message) }

const SANDBOX = 'allow-same-origin allow-modals'

// Serialized before page scripts, in the page's context (#622). In the shell the product hands the
// whole sheet to the shell's bridge (window.hiCanvasDesktop.print, #644), which prints it from a page
// of its own and answers once its panel has closed: WebKit tells nobody of a frame's own print().
// Here the page has that bridge, as a recorder: it keeps the sheet, and the print frame as it is when
// called, and answers at once, or with the system's refusal, or (held) when told, as the panel
// closing. The frame's own print is denied: the frame runs no scripts, so its window is reached at the
// only way in, the contentWindow getter. No original is kept.
function printBoundary(sandbox) {
  if (window.__PRINT_BOUNDARY__ || window !== window.top) return
  const send = globalThis.__copyImageBoundary, rows = [], answers = []
  const set = (object, name, value) => Object.defineProperty(object, name, { value, configurable: false, writable: false })
  const original = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get
  const printFrames = () => document.querySelectorAll(`iframe[sandbox="${sandbox}"]`)
  let fault = null, held = false
  const denied = function () { send(JSON.stringify({ denied: 'frame-print' })); throw new Error('COPY_IMAGE_DENIED:frame-print') }
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { configurable: false, get() {
    const view = original.call(this)
    try {
      const own = view && this.getAttribute('sandbox') === sandbox && Object.getOwnPropertyDescriptor(view, 'print')
      if (own && own.configurable !== false) set(view, 'print', denied)
    } catch (error) { if (error.name !== 'SecurityError') throw error }
    return view
  } })
  function print(sheet) {
    const frame = printFrames()[0], image = frame?.contentDocument.querySelector('img')
    const picture = /src="data:image\/svg\+xml;base64,([^"]+)"/.exec(sheet)?.[1]
    rows.push({
      sheet, svg: picture && new TextDecoder().decode(Uint8Array.from(atob(picture), letter => letter.charCodeAt(0))),
      frames: printFrames().length, sandbox: frame?.getAttribute('sandbox'), visibility: frame && getComputedStyle(frame).visibility,
      image: image && { complete: image.complete, natural: [image.naturalWidth, image.naturalHeight], attributes: [image.width, image.height] },
      active: document.activeElement?.id || document.activeElement?.tagName, fault: !!fault,
    })
    if (fault) return Promise.reject(new Error(fault))
    return held ? new Promise(resolve => answers.push(resolve)) : Promise.resolve(true)
  }
  set(window, 'hiCanvasDesktop', Object.freeze({ print }))
  set(window, '__PRINT_BOUNDARY__', Object.freeze({
    guarded: frame => Object.getOwnPropertyDescriptor(frame.contentWindow, 'print')?.value === denied,
    inspect: () => structuredClone(rows),
    configure(value = {}) {
      fault = value.fault || null; held = !!value.hold
      if (!held) for (const answer of answers.splice(0)) answer(true)
    },
  }))
}

export async function preparePrintProbe(context) {
  // Clipboard, dialogs, downloads, network and the top-level window.print stay
  // denied by the copy-image guards, whose red proofs run first.
  const prepared = await prepareCopyImageWebKit({ ...context, printSandbox: SANDBOX }), { window, blocked, proof } = prepared, wc = window.webContents
  const source = `try{(${printBoundary.toString()})(${JSON.stringify(SANDBOX)})}`
    + `catch(error){__copyImageBoundary(JSON.stringify({error:'print boundary:'+error}));window.stop();throw error}`
  await window.context.addInitScript(source)
  await window.loadURL(new URL(context.manifest.url).origin + '/__export_guard')
  const result = await wc.executeJavaScript(`(async()=>{
    const frame=document.createElement('iframe');frame.setAttribute('sandbox','${SANDBOX}');
    frame.srcdoc='<!doctype html><title>proof</title><p>synthetic';
    await new Promise(resolve=>{frame.onload=resolve;document.body.append(frame)});
    if(!__PRINT_BOUNDARY__.guarded(frame))throw Error('Print frame is not guarded; refusing to call print');
    let replaced=false;try{Object.defineProperty(frame.contentWindow,'print',{value(){}})}catch{replaced=true}
    if(!replaced)throw Error('Frame print can be replaced');
    let refused=false;try{frame.contentWindow.print()}catch(error){refused=String(error).includes('COPY_IMAGE_DENIED:frame-print')}
    frame.remove();
    let kept=false;try{Object.defineProperty(window,'hiCanvasDesktop',{value:{}})}catch{kept=true}
    const answer=await hiCanvasDesktop.print('<!doctype html><p>synthetic sheet');
    return {refused,kept,answer,rows:__PRINT_BOUNDARY__.inspect()}})()`)
  const end = Date.now() + 10000
  while (!blocked.length) { check(Date.now() < end, 'Frame print reached no deny stub'); await delay(20) }
  check(result.refused && blocked.length === 1 && blocked[0] === 'frame-print', 'Frame print was not denied')
  proof.push({ label: 'frame-print', denied: blocked.pop() })
  const taken = result.rows.length === 1 && result.rows[0].sheet.includes('synthetic sheet')
  check(result.kept && result.answer === true && taken, 'Shell print stand-in did not take the sheet')
  proof.push({ label: 'shell-print', rows: result.rows.length })
  await writeFile(join(context.manifest.output, 'guard-proof.json'), JSON.stringify({ proof, frames: prepared.frames }, null, 2))
  return prepared
}

// Where a picture put its ink (what is not near white), and how many of its pixels are not opaque.
function inkOf({ width, height, data }) {
  let left = width, top = height, right = -1, bottom = -1, transparent = 0
  for (let n = 0; n < data.length; n += 4) {
    if (data[n + 3] < 255) transparent++
    if (data[n] < 250 || data[n + 1] < 250 || data[n + 2] < 250) {
      const x = n / 4 % width, y = n / 4 / width | 0
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
    }
  }
  return { left, top, right, bottom, transparent }
}

// The sheet the shell was handed, its picture inside as data, laid out by print rules on a page of
// the paper's size, as the shell's own page does, in a WebKit page that reaches no network. How many
// sheets it takes is the real shell's print to say (the shell check, #644): WebKit here writes no PDF.
async function paper(browser, row, size, name, output) {
  check(/img-src data:/.test(row.sheet) && row.svg?.startsWith('<svg'), 'Handed sheet or picture is incomplete')
  const opened = await newWebKitPage(browser, { width: size[0], height: size[1], record: null }), page = opened.playwright
  try {
    await opened.context.route(() => true, route => route.abort())
    await page.emulateMedia({ media: 'print' })
    await page.goto('data:text/html;base64,' + Buffer.from(row.sheet).toString('base64'))
    const layout = await page.evaluate(async () => {
      const image = document.querySelector('img')
      await image.decode()
      const rect = image.getBoundingClientRect()
      return {
        image: [rect.x, rect.y, rect.width, rect.height], natural: [image.naturalWidth, image.naturalHeight],
        page: [document.documentElement.scrollWidth, document.documentElement.scrollHeight], background: getComputedStyle(document.body).backgroundColor,
      }
    })
    await delay(150)
    const png = await page.screenshot({ type: 'png' })
    await writeFile(join(output, `paper-${name}.png`), png)
    return { name, size, layout, ink: inkOf(pngPixels(png)) }
  } finally { await opened.close() }
}

export async function printSmoke({ window, manifest, prepared }) {
  const { output, url } = manifest, wc = window.webContents, evaluate = code => wc.executeJavaScript(code), stages = [], papers = []
  const browser = window.context.browser()
  const state = () => evaluate('globalThis.__HICANVAS_RENDERER_PREVIEW__?.getState()')
  const outputState = () => evaluate('__HICANVAS_EXPORT_PROBE__.inspect()')
  const prints = () => evaluate('__PRINT_BOUNDARY__.inspect()')
  const frames = () => evaluate(`document.querySelectorAll('iframe[sandbox="${SANDBOX}"]').length`)
  const flush = () => evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
  const until = async (condition, label) => { const end = Date.now() + 15000; while (!await condition()) { check(!prepared.blocked.length, JSON.stringify(prepared.blocked)); check(Date.now() < end, `Print timed out: ${label}`); await delay(20) } }
  async function pointClick(point, button = 'left') { for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...point, button, clickCount: 1 }); await flush() }
  async function click(selector) {
    await pointClick(await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();if(!r.width)throw Error('Unavailable control');return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`))
  }
  async function key(keyCode, modifiers = [], types = ['keyDown', 'keyUp']) { for (const type of types) wc.sendInputEvent({ type, keyCode, modifiers }); await flush() }
  const mod = process.platform === 'darwin' ? 'meta' : 'control'
  async function record(label) {
    const handed = (await prints()).map(({ sheet, svg, ...row }) => ({ ...row, sheet: sheet.length, svg: svg?.length }))
    stages.push({ label, state: await state(), output: await outputState(), prints: handed })
    await writeFile(join(output, 'native-stages.json'), JSON.stringify({ stages, papers }, null, 2))
  }
  async function print(modifiers = [mod]) {
    const before = (await prints()).length
    await key('P', modifiers)
    await until(async () => (await prints()).length === before + 1 && !(await outputState()).busy, 'print completion')
    return (await prints()).at(-1)
  }
  async function refuses(label, action) {
    const before = (await prints()).length
    await action(); await delay(120)
    check((await prints()).length === before && !(await outputState()).busy, `${label} printed`)
  }
  const initial = await state()
  await pointClick({ x: 230, y: 265 }); await until(async () => (await state()).selectedIds.length === 1, 'selection')
  const selected = (await state()).selectedIds, single = await print()
  check(/<svg[^>]*width="264"[^>]*height="164"[^>]*viewBox="168 208 264 164"/.test(single.svg), 'Selection print included another object')
  check(single.image.complete && JSON.stringify(single.image.natural) === '[264,164]', 'Picture was not decoded before printing')
  check(single.frames === 1 && single.sandbox === SANDBOX && single.visibility === 'hidden', 'Print frame is visible or can run scripts')
  check(!/<script/i.test(single.sheet), 'The handed sheet can run scripts')
  check(await frames() === 0, 'Print frame stayed after the shell answered')
  check((await outputState()).message === '已交给系统打印', 'Handover was not reported')
  check(JSON.stringify((await state()).selectedIds) === JSON.stringify(selected), 'Printing changed the selection')
  await record('selection'); papers.push(await paper(browser, single, [794, 1123], 'selection', output))

  const control = await print(['control'])
  check(control.svg === single.svg, 'Control+P printed another picture'); await record('control-key')
  await key('P', [mod], ['keyDown']); await until(async () => (await prints()).length === 3 && !(await outputState()).busy, 'held key')
  await refuses('Auto-repeat or key up', async () => { await key('P', [mod, 'isautorepeat'], ['keyDown']); await key('P', [mod, 'isautorepeat'], ['keyDown']); await key('P', [mod], ['keyUp']) })
  for (const modifiers of [[mod, 'shift'], [mod, 'alt'], []]) await refuses(`Modifiers ${modifiers}`, () => key('P', modifiers))
  await record('repeat-and-modifiers')

  for (const [tag, html] of [['input', ''], ['select', '<option>x</option>'], ['div', '']]) {
    await evaluate(`(()=>{const e=document.createElement(${JSON.stringify(tag)});e.innerHTML=${JSON.stringify(html)};e.id='print-focus';${tag === 'div' ? "e.contentEditable='true';" : ''}document.body.append(e);e.focus();return true})()`)
    await refuses(`${tag} focus`, () => key('P', [mod])); await evaluate('document.querySelector("#print-focus").remove();true'); await pointClick({ x: 230, y: 265 })
  }
  await click('[data-copy-image=edit]'); await refuses('Open menu', () => key('P', [mod])); await key('Escape'); await pointClick({ x: 230, y: 265 })
  await record('focus-owners')

  await click('[data-export=background]'); await pointClick({ x: 230, y: 265 })
  const transparent = await print()
  check(transparent.svg === single.svg, 'The download background switch changed the print'); await record('background-switch')
  await click('[data-export=background]'); await pointClick({ x: 230, y: 265 })

  await key('Escape'); await until(async () => (await state()).selectedIds.length === 0, 'no selection')
  window.setContentSize(580, 800); await until(async () => await evaluate('innerWidth') === 580, 'narrow window')
  const { camera } = await state(); check(await evaluate('innerWidth') < (620 + camera.x) * camera.z, 'One object must be outside the viewport')
  const all = await print(); check(/<svg[^>]*width="684"[^>]*height="334"/.test(all.svg), 'Whole page print missed the offscreen object')
  window.setContentSize(1280, 800); await until(async () => await evaluate('innerWidth') === 1280, 'wide window'); await record('whole-page-offscreen')
  papers.push(await paper(browser, all, [794, 1123], 'page', output))

  await key('D'); check((await state()).toolId === 'draw', 'Draw tool premise missing')
  await print(); check((await state()).toolId === 'draw', 'Printing left the draw tool'); await key('V'); await record('draw-tool')

  await pointClick({ x: 230, y: 265 })
  await evaluate("__PRINT_BOUNDARY__.configure({fault:'合成系统拒绝打印'});true")
  await print(); check((await outputState()).message.startsWith('打印失败：合成系统拒绝打印') && await frames() === 0, 'Refusal was not reported or left its frame'); await record('system-refusal')
  await writeFile(join(output, 'refused.png'), (await wc.capturePage()).toPNG())
  // While the shell's panel is open the print goes on: its frame stays and another ⌘P is refused;
  // the panel closing ends it.
  await evaluate('__PRINT_BOUNDARY__.configure({hold:true});true')
  const handed = (await prints()).length
  await key('P', [mod])
  await until(async () => (await prints()).length === handed + 1 && await frames() === 1 && (await outputState()).busy, 'panel open')
  await key('P', [mod]); await delay(120)
  check((await prints()).length === handed + 1 && await frames() === 1, 'A second print reached the shell while its panel was open')
  await evaluate('__PRINT_BOUNDARY__.configure();true')
  await until(async () => !(await outputState()).busy && await frames() === 0, 'panel closed')
  await print(); check(await frames() === 0, 'A later print did not clean up'); await record('panel-open')

  const before = await state(); check(before.revision === initial.revision && before.commitCalls === initial.commitCalls, 'Printing wrote a document transaction')
  check((await outputState()).history.length === 0 && (await outputState()).copies.length === 0, 'Printing downloaded or copied')
  // A second click on the already selected shape would begin something else.
  await key('Escape'); await until(async () => (await state()).selectedIds.length === 0, 'lock premise')
  await pointClick({ x: 230, y: 265 }); await key('L', ['shift'])
  await until(async () => { const now = await state(); return now.commitCalls === before.commitCalls + 1 && !now.submitting && now.selectedIds.length === 0 }, 'lock fixture')
  const locked = await print(); check(locked.svg === all.svg, 'Locked objects were left out of the page'); await record('locked')

  // The host port itself, with pictures the fixture does not have.
  const shapes = { tall: [224, 1864], wide: [2384, 164], small: [40, 30], hostile: [200, 140] }
  for (const [name, [w, h]] of Object.entries(shapes)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#1c4870"/>${name === 'hostile' ? '<script>parent.__printEscaped=true;top.__printEscaped=true</script><image href="https://print-denied.invalid/a.png" width="10" height="10"/>' : ''}</svg>`
    const picture = `{status:'complete',mime:'image/svg+xml',bytes:new TextEncoder().encode(${JSON.stringify(svg)}),width:${w},height:${h}}`
    await evaluate(`(async()=>{const{createBrowserPrint}=await import('/src/new-editor/print.js');
      const port=createBrowserPrint({document,shellPrint:hiCanvasDesktop.print});
      await port.print(${picture});port.dispose();return true})()`)
    const row = (await prints()).at(-1); check(row.svg === svg, 'Host printed another picture')
    for (const size of [[794, 1123], [1123, 794]]) {
      papers.push(await paper(browser, row, size, `${name}-${size[0] > size[1] ? 'landscape' : 'portrait'}`, output))
    }
  }
  check(await evaluate('typeof window.__printEscaped') === 'undefined', 'A script inside the picture ran')
  for (const row of papers) {
    const pad = 10 / 25.4 * 96, [w, h] = row.size, box = [w - 2 * pad, h - 2 * pad], [nw, nh] = row.layout.natural, scale = Math.min(box[0] / nw, box[1] / nh)
    check(row.layout.background === 'rgb(255, 255, 255)' && row.ink.transparent === 0, `${row.name}: paper is not white`)
    check(row.layout.page[0] <= w && row.layout.page[1] <= h, `${row.name}: content exceeds the page`)
    check([pad, pad, ...box].every((value, n) => Math.abs(row.layout.image[n] - value) < .5), `${row.name}: 10 mm padding missing`)
    check(row.ink.left >= pad - 1 && row.ink.top >= pad - 1 && row.ink.right <= w - pad + 1 && row.ink.bottom <= h - pad + 1, `${row.name}: picture enters the margin`)
    check(Math.abs((row.ink.left + row.ink.right + 1) / 2 - w / 2) < 2 && Math.abs((row.ink.top + row.ink.bottom + 1) / 2 - h / 2) < 2 || /^(selection|page)/.test(row.name), `${row.name}: picture is not centred`)
    if (!/^(selection|page)/.test(row.name)) check(Math.abs(row.ink.right + 1 - row.ink.left - nw * scale) < 2 && Math.abs(row.ink.bottom + 1 - row.ink.top - nh * scale) < 2, `${row.name}: picture does not fill the content box`)
  }
  await record('paper')

  await window.loadURL(`${url}/?gallery=export&case=empty&edgeScrolling=0`)
  await untilDrawn(evaluate); await pointClick({ x: 230, y: 265 })
  await refuses('Empty page', () => key('P', [mod])); check(await frames() === 0, 'Empty page created a frame'); await record('empty-page')
  check(!prepared.pending.size && prepared.frames.every(row => row.ready && row.resumed), 'Child guards were not acknowledged')
  return { stages: stages.length, papers, proof: prepared.proof, native: prepared.blocked, manual: ['real system print dialog', 'real paper and printer', 'Safari'] }
}
