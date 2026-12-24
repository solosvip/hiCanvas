import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { externalSamples } from './external-samples.js'
import { resolveEmbedUrl } from '../../model/index.js'
import { createGistFixtures, routeGistFixtures } from './gist-fixtures.mjs'
import { embedsInteractionSmoke } from './embeds-interaction-smoke.mjs'
import { bookmarkMetadataSmoke } from './bookmark-metadata-smoke.mjs'
import { resizePage, tabModifiers as tab } from './embeds-page.mjs'
import { untilDrawn } from './wait-ready.mjs'

const check = (condition, message) => { if (!condition) throw new Error(message) }
// The page's own clipboard and execCommand's copy, cut and paste throw, in the page and in each of its
// frames; each try is counted. Installed before the page's scripts run.
const embedClipboardGuard = `(() => {
    if(window.__hicanvasEmbedClipboardBoundary?.check())return;
    window.__embedClipboardViolations = [];
    const denied = () => { window.__embedClipboardViolations.push('system clipboard'); throw new Error('System clipboard blocked by embed probe') };
    Object.defineProperty(navigator, 'clipboard', { configurable: false, get: denied });
    Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: false, get: denied });
    const exec = Document.prototype.execCommand;
    const guardedExec = function(name, ...args) { if (['copy','cut','paste'].includes(String(name).toLowerCase())) return denied(); return exec.call(this, name, ...args) };
    Object.defineProperty(Document.prototype, 'execCommand', { configurable: false, writable: false, value: guardedExec });
    Object.defineProperty(window, '__hicanvasEmbedClipboardBoundary', { configurable: false, writable: false, value: Object.freeze({
      check: () => Object.getOwnPropertyDescriptor(navigator, 'clipboard')?.get === denied && Object.getOwnPropertyDescriptor(Navigator.prototype, 'clipboard')?.get === denied && Object.getOwnPropertyDescriptor(Document.prototype, 'execCommand')?.value === guardedExec
    }) });
  })()`

const embedGuardProof = `(async()=>{
  if(!window.__hicanvasEmbedClipboardBoundary?.check())throw Error('Browser clipboard guard identity missing; do not call native methods');
  let blocked=0;
  for(const run of [()=>navigator.clipboard,()=>document.execCommand('copy')]){try{run()}catch{blocked++}}
  const frame=document.createElement('iframe'),loaded=new Promise(resolve=>frame.onload=resolve);
  frame.src='about:blank';
  document.body.append(frame);
  await loaded;
  const child=frame.contentWindow;
  if(!child.__hicanvasEmbedClipboardBoundary?.check())throw Error('Child clipboard guard identity missing; do not call native methods');
  let childBlocked=0;
  try{child.document.execCommand('copy')}catch{childBlocked++}
  const violations=window.__embedClipboardViolations.length,childViolations=child.__embedClipboardViolations.length;
  frame.remove();
  return {blocked,violations,childBlocked,childViolations};
})()`

// The guard refuses in the page and in a child frame, each once, and counts it: proof of it on a page of no script of
// the app's, before any of the app's is loaded.
const guardProved = proof => check(proof.blocked === 2 && proof.violations === 2 && proof.childBlocked === 1 && proof.childViolations === 1,
  '浏览器或子框架剪贴板报错桩红例未达到预期')

export async function prepareEmbedsProbe(window) {
  const debug = window.webContents.debugger
  if (!debug.isAttached()) debug.attach('1.3')
  await window.loadURL('data:text/html,<title>isolated embed probe</title>')
  await debug.sendCommand('Page.enable')
  // Cross-origin frames may use separate renderer targets. Pause each target
  // and install the same guard before any page script can run there.
  const frames = [], guardErrors = []
  async function setup(sessionId, targetId) {
    const send = (method, params = {}) => debug.sendCommand(method, params, sessionId)
    await send('Page.enable')
    const registration = await send('Page.addScriptToEvaluateOnNewDocument', { source: embedClipboardGuard, runImmediately: true })
    await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: 'iframe' }, { exclude: true }] })
    if (sessionId) {
      check(registration.identifier, '跨进程子框未登记剪贴板守卫')
      await send('Runtime.runIfWaitingForDebugger'); frames.push({ sessionId, targetId, registered: true, resumed: true })
    }
  }
  debug.on('message', (_event, method, params) => {
    if (method === 'Target.attachedToTarget') void setup(params.sessionId, params.targetInfo.targetId).catch(error => { guardErrors.push(error.message); if (!window.isDestroyed()) window.destroy() })
  })
  await setup()
  await debug.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  await window.loadURL('data:text/html,<title>embed clipboard guard proof</title>')
  const proof = await window.webContents.executeJavaScript(embedGuardProof)
  guardProved(proof)
  return { ...proof, frames, guardErrors }
}

// The same in WebKit (#622): a script of the window's context runs in every frame before the frame's own,
// so there are no frames to hold and resume as in Electron. `window` is webkit-suite.mjs's stand-in.
export async function prepareEmbedsProbeWebKit(window) {
  await window.context.addInitScript(embedClipboardGuard)
  await window.loadURL('data:text/html,<title>embed clipboard guard proof</title>')
  const proof = await window.webContents.executeJavaScript(embedGuardProof)
  guardProved(proof)
  return { ...proof, frames: [], guardErrors: [] }
}

// The embeds check's window, in WebKit (#622, #717). A provider's page asked for by a frame is answered with
// the local fake page under the provider's own address, so nothing goes out; a redirect to the local one, as
// Electron made, Playwright cannot send. There is no main process to lock, as Electron's had (its clipboard):
// what the page could do outside itself is open a window, show a dialog, download or reach the network, and
// each of those is shut and counted as blocked.
export async function prepareEmbedsCheck({ createWindow, manifest }) {
  const blocked = [], simulated = []
  const window = await createWindow('embed-editing'), wc = window.webContents, page = window.playwright
  const origin = new URL(manifest.url).origin
  const sources = new Map(externalSamples.flatMap(sample => {
    const src = resolveEmbedUrl(sample.input)?.src
    return src ? [[new URL(src).href.split('#')[0], sample.id]] : []
  }))
  const fake = await readFile(new URL('./fake-embed.html', import.meta.url), 'utf8')
  await window.context.route(url => sources.has(url.href.split('#')[0]), route => {
    const request = route.request(), service = sources.get(request.url().split('#')[0])
    if (!request.isNavigationRequest() || request.frame() === page.mainFrame()) return route.fallback()
    simulated.push({ service, source: request.url(), local: `${origin}/tools/renderer-preview/fake-embed.html?service=${service}` })
    return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fake })
  })
  const fixtures = createGistFixtures()
  await routeGistFixtures(window.context, fixtures)
  wc.setWindowOpenHandler(({ url }) => { blocked.push(`new window ${url}`); return { action: 'deny' } })
  page.on('dialog', dialog => { blocked.push(`dialog ${dialog.type()}`); dialog.dismiss().catch(() => {}) })
  page.on('download', download => { blocked.push('download'); download.cancel().catch(() => {}) })
  const browserProof = await prepareEmbedsProbeWebKit(window)
  return { window, blocked, simulated, browserProof, fixtures }
}

// Ordinary native pointer/key input plus explicitly untrusted ClipboardEvents.
// No real clipboard, provider page or input HTML is ever loaded.
// `stage` says which of its walks are this share's (native-part.mjs); each opens a board of its own.
export async function embedsSmoke(window, output, probe, { origin, stage, createWindow, runGist }) {
  const address = (query = {}) => `${origin}/?${new URLSearchParams({ gallery: 'embed-editing', ...query, edgeScrolling: '0' })}`
  const wc = window.webContents, evaluate = code => wc.executeJavaScript(code)
  const state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__.getState()')
  const mod = process.platform === 'darwin' ? 'meta' : 'control', watch = 'https://www.youtube.com/watch?v=synthetic83'
  let stages
  const until = async (predicate, label) => {
    const end = Date.now() + 15000
    while (Date.now() < end) {
      const value = await state()
      if (predicate(value)) return value
      await delay(20)
    }
    throw new Error(`${label}超时：${JSON.stringify(await state())}`)
  }
  const flush = () => evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
  async function key(keyCode, modifiers = []) {
    wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
    // The carriage return native form activation takes, rather than calling click().
    if (keyCode === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: '\r', modifiers })
    wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await flush()
  }
  async function click(selector) {
    const point = await evaluate(`(()=>{const node=document.querySelector(${JSON.stringify(selector)})
      if(!node||node.disabled||node.hidden)throw Error('当前控件不可用')
      const r=node.getBoundingClientRect();if(!r.width||!r.height)throw Error('当前控件不可见')
      return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`)
    for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...point, button: 'left', clickCount: 1 })
    await flush()
  }
  async function type(value) {
    // The field's words all chosen, then gone: Home and End scroll in WebKit on a Mac, as in Safari.
    await key('A', [mod]); await key('Backspace')
    check(await evaluate('document.querySelector("[data-embed-action=url]").value===""'), '原生输入未清空旧网址')
    await wc.insertText(value); await flush()
    check(await evaluate(`document.querySelector('[data-embed-action=url]').value===${JSON.stringify(value)}`), '原生输入读回与网址不一致')
  }
  async function record(label) {
    const value = await state()
    stages.push({ label, state: value })
    await writeFile(join(output, 'embeds-native.json'), JSON.stringify({ stages }, null, 2))
    return value
  }
  async function capture(label) { await writeFile(join(output, `${label}.png`), (await wc.capturePage()).toPNG()) }
  const byName = (_key, value) => value && !Array.isArray(value) && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value
  const recordsSignature = records => JSON.stringify([...records].sort((a, b) => a.id.localeCompare(b.id)), byName)
  const sameRecords = (s, other) => !s.submitting && recordsSignature(s.embedRecords) === recordsSignature(other.embedRecords)
  const canvasFocused = () => evaluate('document.activeElement===document.querySelector("#canvas")')
  async function open() {
    stages = []
    await window.loadURL(address())
    await untilDrawn(evaluate)
    return state()
  }

  // The list of services, a new embed, and the same shape made a bookmark and an embed again.
  async function dialogWalk() {
    await open()
    const initial = await record('initial')
    const service = id => click(`[data-embed-action=service-${id}]`)
    const listed = label => until(s => s.embedEditing && !s.embedEditing.serviceId, label)
    await click('[data-embed-action=open]')
    await listed('打开列表')
    check(await evaluate(`document.querySelectorAll('[data-embed-action^=service-]').length===18
      && !document.querySelector('[data-embed-action=service-G16]').disabled`), '服务列表或Gist状态错误')
    await capture('services-wide')
    await resizePage(window, 520, 780); await flush(); await capture('services-narrow')
    check(await evaluate(`(()=>{const r=document.querySelector('dialog[open]').getBoundingClientRect()
      return r.x>=0&&r.right<=innerWidth&&r.y>=0&&r.bottom<=innerHeight})()`), '窄窗对话框越界')
    await resizePage(window, 1280, 800); await flush()
    await service('G06'); await until(s => s.embedEditing?.serviceId === 'G06', '选择Figma')
    await click('[data-embed-action=back]'); await listed('返回列表')
    await click('[data-embed-action=cancel]'); await until(s => !s.embedEditing, '取消')
    await capture('cancelled')
    check((await state()).revision === initial.revision && (await state()).commitCalls === 0, '列表/返回/取消写了文档')
    await key('I', [mod]); await until(s => !!s.embedEditing, 'Mod+I')
    await service('G13'); await until(s => s.embedEditing?.serviceId === 'G13', '选择YouTube')
    for (const url of ['not-a-url', 'javascript:alert(1)', 'https://unknown.example.invalid', 'http://www.youtube.com/watch?v=synthetic83']) {
      await type(url)
      check(!(await state()).embedEditing.valid && await evaluate('document.querySelector("[data-embed-action=submit]").disabled'), '坏地址启用了创建')
    }
    await capture('invalid-url')
    await type(watch)
    await until(s => s.embedEditing?.valid, '有效网址')
    await capture('valid-url')
    await key('Tab', tab)
    check(await evaluate('document.activeElement?.dataset.embedAction==="back"'), 'Tab没有到返回按钮')
    await key('Enter'); await listed('原生Enter返回')
    check((await state()).commitCalls === 0, '返回按钮Enter误提交')
    await service('G13'); await type(watch)
    await key('Tab', tab); await key('Tab', tab); await key('Tab', tab)
    check(await evaluate('document.activeElement?.dataset.embedAction==="cancel"'), 'Tab没有到取消按钮')
    await key('Enter'); await until(s => !s.embedEditing, '原生Enter取消')
    check((await state()).commitCalls === 0 && (await state()).revision === initial.revision, '取消按钮Enter误提交')
    await key('I', [mod]); await service('G13'); await type(watch)
    await click('[data-embed-action=submit]')
    const created = await until(s => !s.embedEditing && s.commitCalls === 1 && !s.submitting, '创建')
    const embed = created.selectedShapes[0]
    check(embed.type === 'embed' && embed.w === 800 && embed.h === 450 && embed.x === 240 && embed.y === 175, '默认尺寸或视口中心落点不符')
    check(await canvasFocused(), '关闭对话框没有归还画布焦点')
    await capture('created-embed'); await record('created')
    const signature = JSON.stringify(created.embedRecords)
    await key('Z', [mod]); await until(s => !s.submitting && s.embedRecords.length === 0, '原生撤销')
    await key('Z', [mod, 'shift']); await until(s => !s.submitting && JSON.stringify(s.embedRecords) === signature, '原生重做')
    await click(`[data-embed-content="${embed.id}"]`)
    await until(s => s.selectedIds.length === 1 && s.selectedIds[0] === embed.id, '重新选择重做后的嵌入')
    // A same-ID record type change must unmount the old React content view.
    // External embeds allocate no generated-content instance; generated sources
    // are rejected by the semantic conversion command before this view changes.
    const frames = `document.querySelectorAll('[data-embed-content="${embed.id}"]').length`
    const noOldFrame = () => evaluate(`!window.__oldConvertedEmbedFrame.isConnected && ${frames}===0`)
    const oneNewFrame = () => evaluate(`!window.__oldConvertedEmbedFrame.isConnected && ${frames}===1`)
    await evaluate(`window.__oldConvertedEmbedFrame=document.querySelector('[data-embed-content="${embed.id}"]')`)
    check(await evaluate('!!window.__oldConvertedEmbedFrame?.isConnected'), '转换前实际iframe未挂载')
    await click('[data-embed-action=convert-bookmark]')
    const turned = kind => s => !s.submitting && s.selectedShapes[0]?.id === embed.id && s.selectedShapes[0]?.type === kind
    const bookmarked = await until(turned('bookmark'), '同ID转书签')
    check(bookmarked.commitCalls === 2 && bookmarked.selectedShapes[0].w === 300 && bookmarked.selectedShapes[0].h === 46, '转换并非一条命令或书签尺寸错误')
    check(await noOldFrame(), '同ID转换残留旧iframe')
    check(await canvasFocused(), '转换后没有归还画布焦点')
    await record('converted-bookmark'); await capture('converted-bookmark')
    await key('Z', [mod]); await until(s => sameRecords(s, created), '转换一步撤销完整记录')
    check(await oneNewFrame(), '撤销没有重新挂载嵌入视图')
    await key('Z', [mod, 'shift']); await until(s => sameRecords(s, bookmarked), '转换一步重做完整记录')
    check(await noOldFrame(), '重做转换残留iframe')
    await click('[data-embed-action=convert-embed]')
    const back = await until(turned('embed'), '同ID转嵌入')
    check(back.commitCalls === 3 && back.selectedShapes[0].x === embed.x && back.selectedShapes[0].y === embed.y, '反向转换未保持中心或事务次数错误')
    check(await oneNewFrame(), '反向转换没有挂载唯一的新iframe')
    await record('converted-embed')
    return { stages }
  }

  async function paste(formats, { type: expectedType, size, notice = false, rejected = false } = {}) {
    const before = await state()
    const sent = await evaluate(`(()=>{const data=new DataTransfer()
      for(const [type,text] of Object.entries(${JSON.stringify(formats)}))data.setData(type,text)
      const host=document.querySelector('#canvas');host.focus()
      const event=new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true});host.dispatchEvent(event)
      return{trusted:event.isTrusted,prevented:event.defaultPrevented}})()`)
    check(!sent.trusted && sent.prevented, '没有经过既有合成剪贴板事件')
    const after = await until(s => !s.clipboardBusy && !s.submitting && s.privateClipboard.reads === before.privateClipboard.reads + 1, '合成粘贴')
    if (rejected) {
      const kept = after.revision === before.revision && after.commitCalls === before.commitCalls
      check(kept && JSON.stringify(after.embedRecords) === JSON.stringify(before.embedRecords) && after.lastError, '坏iframe改变了记录/版本或漏报错误')
    } else {
      const [shape] = after.selectedShapes
      check(after.commitCalls === before.commitCalls + 1 && shape.type === expectedType && !after.lastError, '粘贴类型或单次事务不符')
      if (size) check(JSON.stringify([shape.w, shape.h]) === JSON.stringify(size), '输入宽高覆盖服务默认尺寸')
      check(Boolean(after.lastNotice) === notice, '书签回退提示不符')
    }
    const untouched = await evaluate('window.__hicanvasExternalExecuted===0 && window.__embedClipboardViolations.length===0')
    check(untouched, '输入HTML执行了代码或碰了系统剪贴板')
    if (!rejected && expectedType === 'bookmark') {
      await key('Z', [mod]); await until(s => sameRecords(s, before), '书签与资源一次撤销')
      await key('Z', [mod, 'shift']); await until(s => sameRecords(s, after), '书签与资源一次重做')
    }
    return record(`paste-${stages.length}`)
  }
  // Addresses and frames pasted: an embed of a known service, a bookmark of any other, nothing of a bad one.
  async function pasteWalk() {
    await open()
    const escaping = '&lt;script&gt;window.parent.__hicanvasExternalExecuted++&lt;/script&gt;'
    const executing = `sandbox="allow-top-navigation" allow="camera" onload="window.__hicanvasExternalExecuted++" srcdoc="${escaping}"`
    await paste({ 'text/html': `<iframe src="https://www.youtube.com/embed/synthetic83" width="900" height="300" ${executing}></iframe>` },
      { type: 'embed', size: [800, 450] })
    check(await evaluate(`(()=>{const f=[...document.querySelectorAll("iframe")].at(-1),words=f.getAttribute("sandbox");
      return !f.hasAttribute("srcdoc")&&!f.hasAttribute("onload")&&words.includes("allow-popups-to-escape-sandbox")
        &&words.includes("allow-presentation")===f.sandbox.supports("allow-presentation")&&!words.includes("allow-top-navigation")})()`),
      '输入权限或srcdoc进入实际iframe')
    const bookmark = { type: 'bookmark', size: [300, 46] }
    for (const url of ['https://unknown.example.invalid/page', 'http://www.youtube.com/watch?v=synthetic83']) {
      await paste({ 'text/html': `<iframe src="${url}"></iframe>` }, { ...bookmark, notice: true })
    }
    const known = '<iframe src="https://youtu.be/synthetic83"></iframe>'
    for (const html of [
      '<iframe src="javascript:alert(1)"></iframe>', '<iframe src="/relative"></iframe>', '<iframe srcdoc="bad"></iframe>',
      `${known}<iframe src="https://youtu.be/other"></iframe>`, `<script>window.__hicanvasExternalExecuted++</script>${known}`,
    ]) await paste({ 'text/html': html }, { rejected: true })
    for (const url of ['https://www.tldraw.com/r/synthetic83', 'https://ordinary.example.invalid/page']) await paste({ 'text/plain': url }, bookmark)
    await paste({ 'text/plain': 'https://gist.github.com/synthetic/0123456789abcdef0123456789abcdef' }, { type: 'embed', size: [720, 500] })
    const figma = externalSamples.find(sample => sample.id === 'G06' && sample.kind === 'base')
    await paste({ 'text/plain': figma.input }, { type: 'embed', size: [720, 500] })
    const fake = '/tools/renderer-preview/fake-embed.html?service=G06'
    await until(() => probe.simulated.some(item => item.service === 'G06' && item.local.endsWith(fake)), '编码后的Figma指向本地假页')
    await paste({ 'text/plain': 'Some prose https://ordinary.example.invalid/page tail' }, { type: 'text' })
    await record('complete'); await capture('paste-result')
    return { stages }
  }

  const walks = {}
  if (stage('嵌入里的输入和互动')) walks.interaction = await embedsInteractionSmoke(window, output, address({ embedCase: 'interaction' }))
  if (stage('Gist 的隔离')) walks.gist = await runGist(address, output, createWindow, prepareEmbedsProbeWebKit)
  if (stage('服务列表、新建、和书签互转')) walks.dialog = await dialogWalk()
  if (stage('书签的标题和网址')) walks.bookmarks = await bookmarkMetadataSmoke(window, output, address({ embedCase: 'bookmarks' }))
  if (stage('粘贴网址和内嵌框')) walks.pastes = await pasteWalk()
  return {
    walks, browserProof: probe.browserProof, simulated: probe.simulated,
    syntheticClipboardEvents: true, systemClipboardCalls: 0, inputHtmlExecutions: 0,
  }
}
