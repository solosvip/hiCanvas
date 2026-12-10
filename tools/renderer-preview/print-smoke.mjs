import { BrowserWindow } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { prepareCopyImageProbe } from './copy-image-electron.mjs'

const check = (condition, message) => { if (!condition) throw new Error(message) }

const SANDBOX = 'allow-same-origin allow-modals'

// Serialized before page scripts. The print frame runs no scripts, so nothing
// can be installed inside it: its window is replaced at the only way in, the
// contentWindow getter. The recorder stands in for the OS dialog and follows
// the HTML standard (beforeprint, print, afterprint). No original is kept.
function printBoundary() {
  if (window.__PRINT_BOUNDARY__) return
  const rows = [], original = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get
  let fault = null, held = false, pending = Promise.resolve()
  const recorders = new WeakSet()
  function recorder(frame, view) {
    const print = function () {
      const doc = view.document, image = doc.querySelector('img'), row = { title: doc.title, sandbox: frame.getAttribute('sandbox'), html: doc.documentElement.outerHTML, image: image && { complete: image.complete, natural: [image.naturalWidth, image.naturalHeight], attributes: [image.width, image.height] }, visibility: getComputedStyle(frame).visibility, rect: (({ width, height }) => [width, height])(frame.getBoundingClientRect()), active: document.activeElement?.id || document.activeElement?.tagName, fault: !!fault }
      rows.push(row)
      if (image) pending = fetch(image.src).then(response => response.text()).then(svg => { row.svg = svg })
      if (fault) throw new Error(fault)
      view.dispatchEvent(new Event('beforeprint'))
      if (!held) view.dispatchEvent(new Event('afterprint'))
    }
    recorders.add(print); return print
  }
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { configurable: false, get() {
    const view = original.call(this)
    try {
      const own = view && Object.getOwnPropertyDescriptor(view, 'print')
      if (view && own?.configurable !== false) Object.defineProperty(view, 'print', { value: recorder(this, view), configurable: false, writable: false })
    } catch (error) { if (error.name !== 'SecurityError') throw error }
    return view
  } })
  Object.defineProperty(window, '__PRINT_BOUNDARY__', { configurable: false, value: Object.freeze({
    guarded: frame => { const own = Object.getOwnPropertyDescriptor(frame.contentWindow, 'print'); return recorders.has(own?.value) && !own.configurable && !own.writable && !String(own.value).includes('[native code]') },
    inspect: async () => { await pending; return structuredClone(rows) },
    configure(value = {}) { fault = value.fault || null; held = !!value.hold },
  }) })
}

export async function preparePrintProbe(context) {
  // Clipboard, dialogs, downloads, network and the top-level window.print stay
  // denied by the copy-image guards, whose red proofs run first.
  const prepared = await prepareCopyImageProbe({ ...context, printSandbox: SANDBOX }), { window, blocked, proof } = prepared, wc = window.webContents
  const source = `try{(${printBoundary.toString()})()}catch(error){__copyImageBoundary(JSON.stringify({error:'print boundary:'+error}));window.stop();throw error}`
  await wc.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source })
  await window.loadURL(new URL(context.manifest.url).origin + '/__export_guard')
  const rows = await wc.executeJavaScript(`(async()=>{
    const frame=document.createElement('iframe');frame.setAttribute('sandbox','${SANDBOX}');
    frame.srcdoc='<!doctype html><title>proof</title><p>synthetic';
    await new Promise(resolve=>{frame.onload=resolve;document.body.append(frame)});
    if(!__PRINT_BOUNDARY__.guarded(frame))throw Error('Print frame is not guarded; refusing to call print');
    let replaced=false;try{Object.defineProperty(frame.contentWindow,'print',{value(){}})}catch{replaced=true}
    if(!replaced)throw Error('Print recorder can be replaced');
    frame.contentWindow.print();frame.remove();
    return __PRINT_BOUNDARY__.inspect()})()`)
  check(rows.length === 1 && rows[0].html.includes('synthetic'), 'Recorder did not receive the proof page')
  check(!blocked.length, 'Print proof reached a denied path')
  proof.push({ label: 'print-recorder', rows: rows.length })
  await writeFile(join(context.manifest.output, 'guard-proof.json'), JSON.stringify({ proof, frames: prepared.frames }, null, 2))
  return prepared
}

// The recorded page, with its picture as data, laid out by print rules on paper.
// printToPDF writes bytes to memory: no dialog, printer or file is involved.
async function paper(row, size, name, output) {
  check(/img-src blob:/.test(row.html) && row.svg?.startsWith('<svg'), 'Recorded page or picture is incomplete')
  const html = '<!doctype html>' + row.html.replace('img-src blob:', 'img-src data:').replace(/src="blob:[^"]+"/, () => `src="data:image/svg+xml;base64,${Buffer.from(row.svg).toString('base64')}"`)
  const target = new BrowserWindow({ show: false, useContentSize: true, webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'print-paper' } }), wc = target.webContents
  wc.session.webRequest.onBeforeRequest(({ url }, callback) => callback({ cancel: !url.startsWith('data:') }))
  try {
    target.setContentSize(...size)
    await target.loadURL('data:text/html;base64,' + Buffer.from(html).toString('base64'))
    wc.debugger.attach('1.3')
    await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { media: 'print' })
    await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false })
    const layout = await wc.executeJavaScript(`document.querySelector('img').decode().then(()=>{const r=document.querySelector('img').getBoundingClientRect(),i=document.querySelector('img');return{image:[r.x,r.y,r.width,r.height],natural:[i.naturalWidth,i.naturalHeight],page:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],background:getComputedStyle(document.body).backgroundColor}})`)
    await delay(150)
    const { data } = await wc.debugger.sendCommand('Page.captureScreenshot', { format: 'png' })
    await writeFile(join(output, `paper-${name}.png`), Buffer.from(data, 'base64'))
    const ink = await wc.executeJavaScript(`(async()=>{const i=new Image();i.src='data:image/png;base64,${data}';await i.decode();const c=new OffscreenCanvas(i.width,i.height).getContext('2d');c.drawImage(i,0,0);const{data:d}=c.getImageData(0,0,i.width,i.height);let l=i.width,t=i.height,r=-1,b=-1,transparent=0;for(let n=0;n<d.length;n+=4){if(d[n+3]<255)transparent++;if(d[n]<250||d[n+1]<250||d[n+2]<250){const x=n/4%i.width,y=n/4/i.width|0;l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}}return{left:l,top:t,right:r,bottom:b,transparent}})()`)
    const pdf = await wc.printToPDF({ pageSize: 'A4', landscape: size[0] > size[1], margins: { marginType: 'none' }, printBackground: true })
    const pages = pdf.toString('latin1').match(/\/Type\s*\/Page(?![a-z])/gi)?.length || 0
    await writeFile(join(output, `paper-${name}.pdf`), pdf)
    return { name, size, layout, ink, pages, pdfBytes: pdf.length }
  } finally { if (wc.debugger.isAttached()) wc.debugger.detach(); target.destroy() }
}

export async function printSmoke({ window, manifest, prepared }) {
  const { output, url } = manifest, wc = window.webContents, evaluate = code => wc.executeJavaScript(code), stages = [], papers = []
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
    stages.push({ label, state: await state(), output: await outputState(), prints: (await prints()).map(({ html, svg, ...row }) => ({ ...row, html: html.length, svg: svg?.length })) })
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
  check(single.sandbox === SANDBOX && single.visibility === 'hidden' && !/<script/i.test(single.html), 'Print frame is visible or can run scripts')
  check(await frames() === 0, 'Print frame stayed after afterprint')
  check((await outputState()).message === '已交给系统打印', 'Handover was not reported')
  check(JSON.stringify((await state()).selectedIds) === JSON.stringify(selected), 'Printing changed the selection')
  await record('selection'); papers.push(await paper(single, [794, 1123], 'selection', output))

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
  window.setContentSize(580, 800); await flush()
  const { camera } = await state(); check(await evaluate('innerWidth') < (620 + camera.x) * camera.z, 'One object must be outside the viewport')
  const all = await print(); check(/<svg[^>]*width="684"[^>]*height="334"/.test(all.svg), 'Whole page print missed the offscreen object')
  window.setContentSize(1280, 800); await flush(); await record('whole-page-offscreen')
  papers.push(await paper(all, [794, 1123], 'page', output))

  await key('D'); check((await state()).toolId === 'draw', 'Draw tool premise missing')
  await print(); check((await state()).toolId === 'draw', 'Printing left the draw tool'); await key('V'); await record('draw-tool')

  await pointClick({ x: 230, y: 265 })
  await evaluate("__PRINT_BOUNDARY__.configure({fault:'合成系统拒绝打印'});true")
  await print(); check((await outputState()).message.startsWith('打印失败：合成系统拒绝打印') && await frames() === 0, 'Refusal was not reported or left its frame'); await record('system-refusal')
  await writeFile(join(output, 'refused.png'), (await wc.capturePage()).toPNG())
  await evaluate('__PRINT_BOUNDARY__.configure({hold:true});true')
  for (let n = 0; n < 2; n++) { await print(); check(await frames() === 1, 'Frames accumulate when the system never reports the end') }
  await evaluate('__PRINT_BOUNDARY__.configure();true'); await print(); check(await frames() === 0, 'A later print did not clean up'); await record('no-afterprint')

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
    await evaluate(`(async()=>{const{createBrowserPrint}=await import('/src/new-editor/print.js');const port=createBrowserPrint({document});
      await port.print(${picture});port.dispose();return true})()`)
    const row = (await prints()).at(-1); check(row.svg === svg, 'Host printed another picture')
    for (const size of [[794, 1123], [1123, 794]]) papers.push(await paper(row, size, `${name}-${size[0] > size[1] ? 'landscape' : 'portrait'}`, output))
  }
  check(await evaluate('typeof window.__printEscaped') === 'undefined', 'A script inside the picture ran')
  for (const row of papers) {
    const pad = 10 / 25.4 * 96, [w, h] = row.size, box = [w - 2 * pad, h - 2 * pad], [nw, nh] = row.layout.natural, scale = Math.min(box[0] / nw, box[1] / nh)
    check(row.pages === 1, `${row.name}: ${row.pages} pages instead of one`)
    check(row.layout.background === 'rgb(255, 255, 255)' && row.ink.transparent === 0, `${row.name}: paper is not white`)
    check(row.layout.page[0] <= w && row.layout.page[1] <= h, `${row.name}: content exceeds the page`)
    check([pad, pad, ...box].every((value, n) => Math.abs(row.layout.image[n] - value) < .5), `${row.name}: 10 mm padding missing`)
    check(row.ink.left >= pad - 1 && row.ink.top >= pad - 1 && row.ink.right <= w - pad + 1 && row.ink.bottom <= h - pad + 1, `${row.name}: picture enters the margin`)
    check(Math.abs((row.ink.left + row.ink.right + 1) / 2 - w / 2) < 2 && Math.abs((row.ink.top + row.ink.bottom + 1) / 2 - h / 2) < 2 || /^(selection|page)/.test(row.name), `${row.name}: picture is not centred`)
    if (!/^(selection|page)/.test(row.name)) check(Math.abs(row.ink.right + 1 - row.ink.left - nw * scale) < 2 && Math.abs(row.ink.bottom + 1 - row.ink.top - nh * scale) < 2, `${row.name}: picture does not fill the content box`)
  }
  await record('paper')

  await window.loadURL(`${url}/?gallery=export&case=empty&edgeScrolling=0`)
  await until(async () => (await state())?.ready, 'empty fixture'); await pointClick({ x: 230, y: 265 })
  await refuses('Empty page', () => key('P', [mod])); check(await frames() === 0, 'Empty page created a frame'); await record('empty-page')
  check(!prepared.pending.size && prepared.frames.every(row => row.ready && row.resumed), 'Child guards were not acknowledged')
  return { stages: stages.length, papers, proof: prepared.proof, native: prepared.blocked, manual: ['real system print dialog', 'real paper and printer', 'Safari'] }
}
