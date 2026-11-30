import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { prepareEmbedsProbe } from './embeds-smoke.mjs'

const check = (value, message) => { if (!value) throw Error(message) }
const stable = records => JSON.stringify([...records].sort((a, b) => a.id.localeCompare(b.id)))

export async function prepareBookmarkMediaProbe({ createWindow, clipboard }) {
  const calls = [], guards = new Map()
  for (const name of Object.getOwnPropertyNames(clipboard)) if (typeof clipboard[name] === 'function') {
    const denied = () => { calls.push(name); throw Error(`System clipboard blocked: ${name}`) }
    Object.defineProperty(clipboard, name, { value: denied }); guards.set(name, denied)
  }
  check(guards.has('readText') && guards.has('writeText') && [...guards].every(([name, denied]) => clipboard[name] === denied), '主进程剪贴板接口未锁住，拒绝调用原生方法')
  try { clipboard.readText() } catch { /* Verify the installed stub, never native. */ }
  check(calls.length === 1, '主进程剪贴板红例失败')
  const mainProof = calls.splice(0), window = createWindow('bookmark-media')
  const browserProof = await prepareEmbedsProbe(window)
  return { window, calls, mainProof, browserProof }
}

// Native inputs drive the real controls. The service substitutes only outbound
// DNS/sockets; browser decoding and board uploads use production implementations.
export async function bookmarkMediaSmoke(window, output, prepared) {
  const wc = window.webContents, evaluate = code => wc.executeJavaScript(code), stages = []
  const state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__.getState()')
  const flush = () => evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
  const mod = process.platform === 'darwin' ? 'meta' : 'control'
  const shape = (s, name) => s.embedRecords.find(r => r.id === `shape:bookmark-media-${name}`)
  const asset = (s, name) => s.embedRecords.find(r => r.id === shape(s, name)?.props.assetId)
  const size = (s, name, height) => shape(s, name)?.props.w === 300 && shape(s, name)?.props.h === height
  const local = src => /^\/c\/[a-zA-Z0-9_-]+\/assets\/[^/]+-media-import-/.test(src || '')
  async function until(predicate, label) {
    const end = Date.now() + 12000
    while (Date.now() < end) { const s = await state(); check(!s.error, s.error); if (await predicate(s)) return s; await delay(20) }
    throw Error(`${label}超时：${JSON.stringify(await state())}`)
  }
  async function record(label) {
    const s = await state(); stages.push({ label, state: s })
    await writeFile(join(output, 'bookmark-media-native.json'), JSON.stringify({ stages }, null, 2))
    return s
  }
  async function click(selector, border = false) {
    const p = await evaluate(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});if(!n||n.disabled||n.hidden)throw Error('书签控件不可用');const r=n.getBoundingClientRect();if(!r.width||!r.height)throw Error('控件不可见');return{x:Math.round(r.x+(${border}?2:r.width/2)),y:Math.round(r.y+r.height/2)}})()`)
    for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...p, button: 'left', clickCount: 1 })
    await flush()
  }
  const select = name => click(`[data-shape-id="shape:bookmark-media-${name}"]`, true)
  const action = name => click(`[data-bookmark-action="${name}"]`)
  async function key(keyCode, modifiers = []) {
    wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await flush()
  }
  async function refresh(name) {
    await select(name)
    const before = await state(); await action('refresh')
    return until(s => !s.bookmarkJobs.length && s.revision !== before.revision, `刷新${name}`)
  }
  async function variant(name, value) {
    check(await evaluate(`fetch('/__bookmark_media_variant',{method:'POST',headers:{'content-type':'application/json','x-hicanvas-client':'1'},body:JSON.stringify(${JSON.stringify({ name, variant: value })})}).then(r=>r.ok)`), '固定候选变更失败')
  }
  const status = () => evaluate("fetch('/__bookmark_media_status',{headers:{'x-hicanvas-client':'1'}}).then(r=>r.json())")
  const imageStatus = src => evaluate(`fetch(${JSON.stringify(src)}).then(r=>r.status)`)
  window.setContentSize(1280, 900); await flush()
  const initial = await until(s => s.ready && s.embedRecords?.length, '媒体夹具')
  check(prepared.mainProof.length === 1 && prepared.browserProof.blocked === 2 && prepared.browserProof.childBlocked === 1, '剪贴板边界未先完成红例')
  check((await status()).calls.length === 0, '加载既有画板不应自动抓取')
  check(size(initial, 'both', 46), '双图夹具应从默认尺寸开始')
  await record('initial-no-fetch')

  const both = await refresh('both'), a = asset(both, 'both')
  check(local(a.props.image) && local(a.props.favicon), '两格未保存为本画板资源')
  check(size(both, 'both', 320), '默认卡未随预览图长高')
  await until(async () => evaluate('(()=>{const n=document.querySelector("[data-bookmark=\\"shape:bookmark-media-both\\"]");const imgs=[...n.querySelectorAll("img")];return imgs.length===2&&imgs.every(i=>i.complete&&i.naturalWidth>0)})()'), '真实像素解码')
  await writeFile(join(output, 'bookmark-media-decoded.png'), (await wc.capturePage()).toPNG())
  await record('two-local-images-decode')
  const calls = (await status()).calls.length
  await key('Z', [mod]); await until(s => stable(s.embedRecords) === stable(initial.embedRecords), '补齐一次撤销')
  check(await imageStatus(a.props.image) === 200 && await imageStatus(a.props.favicon) === 200, '撤销删除了历史图片')
  await key('Z', [mod, 'shift']); await until(s => stable(s.embedRecords) === stable(both.embedRecords), '补齐一次重做')
  check((await status()).calls.length === calls, '历史重发了取图')
  await record('undo-redo-preserves-files')

  for (const [name, image, icon] of [['image-only', true, false], ['icon-only', false, true], ['ico', true, true], ['disguised', false, true], ['broken', false, true], ['svg', true, true]]) {
    const start = name === 'ico' ? (await status()).calls.length : 0
    const s = await refresh(name), props = asset(s, name).props
    check(size(s, name, 160), '手动尺寸被刷新改写')
    check(Boolean(props.image) === image && Boolean(props.favicon) === icon, `${name}未逐格处理`)
    if (image) check(local(props.image) && await imageStatus(props.image) === 200, `${name}图片不可读`)
    if (icon) check(local(props.favicon) && await imageStatus(props.favicon) === 200, `${name}图标不可读`)
    if (name === 'ico') check(JSON.stringify((await status()).calls.slice(start).map(row => row.path)) === JSON.stringify(['/ico', '/images/preview.png', '/images/favicon.ico', '/images/apple.png']), 'ICO未按顺序回退到apple-touch-icon')
    if (name === 'svg') check(await evaluate(`fetch(${JSON.stringify(props.image)}).then(r=>r.text()).then(text=>!/<script|alert\\(/.test(text))`), 'SVG未净化')
    await record(`independent-${name}`)
  }

  await variant('both', 'disguised')
  const failed = await refresh('both')
  check(asset(failed, 'both').props.image === a.props.image && local(asset(failed, 'both').props.favicon), '失败格抹掉旧图或妨碍另一格保存')
  await record('refresh-failed-slot-preserves-old')
  await variant('both', 'none')
  const absent = await refresh('both')
  check(asset(absent, 'both').props.image === '' && asset(absent, 'both').props.favicon === '', '确认无候选未清空')
  check(size(absent, 'both', 320), '清图不应自动缩回卡片')
  check(await imageStatus(a.props.image) === 200, '清空当前引用误删历史图片')
  await record('confirmed-absence-clears-reference')

  await select('slow'); const beforeCancel = await state(); await action('refresh')
  await until(async s => {
    const audit = await status()
    return s.bookmarkJobs.some(job => job.phase === 'fetching') && audit.calls.some(row => row.path === '/images/slow.png' && !row.closed)
  }, '待取消慢图连接')
  await action('cancel-read'); await until(s => !s.bookmarkJobs.length, '取消准备')
  const cancelled = await state()
  check(cancelled.revision === beforeCancel.revision && stable(cancelled.embedRecords) === stable(beforeCancel.embedRecords), '取消额外写清图事务')
  await until(async () => (await status()).activeSockets === 0, '取消关闭取图连接')
  await record('cancel-no-document-write')

  await select('image-only'); const beforeUrl = await state(); await action('open')
  await click('[data-bookmark-action=url]'); await key('Home'); await key('End', ['shift']); await key('Backspace')
  await wc.insertText('https://bookmark-media.example.net/icon-only'); await flush(); await action('submit')
  const changed = await until(s => !s.bookmarkEditing && !s.bookmarkJobs.length && s.revision !== beforeUrl.revision, '网址和媒体一次保存')
  check(asset(changed, 'image-only').props.image === '' && local(asset(changed, 'image-only').props.favicon), '改网址继承旧站图片')
  await key('Z', [mod]); await until(s => stable(s.embedRecords) === stable(beforeUrl.embedRecords), '改网址一次撤销')
  await record('url-change-and-single-undo')

  const beforePaste = await state()
  const sent = await evaluate(`(()=>{const d=new DataTransfer();d.setData('text/plain','https://bookmark-media.example.net/next');const h=document.querySelector('#canvas');h.focus();const e=new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true});h.dispatchEvent(e);return{trusted:e.isTrusted,prevented:e.defaultPrevented}})()`)
  check(!sent.trusted && sent.prevented, '自动补齐没有走明确的合成粘贴事件')
  const pasted = await until(s => !s.clipboardBusy && !s.submitting && !s.bookmarkJobs.length && s.embedRecords.filter(r => r.typeName === 'shape').length === initial.embedRecords.filter(r => r.typeName === 'shape').length + 1 && (() => {
    const target = s.embedRecords.find(r => r.id === s.selectedIds[0]), resource = s.embedRecords.find(r => r.id === target?.props.assetId)
    return local(resource?.props.image) && local(resource?.props.favicon)
  })(), '新网址自动补齐媒体')
  const pastedId = pasted.selectedIds[0]
  check(pasted.embedRecords.find(r => r.id === pastedId)?.props.h === 320, '自动补齐未随预览图长高')
  await record('synthetic-paste-auto-media')
  await key('Z', [mod]); await until(s => {
    const target = s.embedRecords.find(r => r.id === pastedId), resource = s.embedRecords.find(r => r.id === target?.props.assetId)
    return target?.props.w === 300 && target.props.h === 46 && resource?.props.image === '' && resource?.props.favicon === ''
  }, '第一次撤销只退补齐')
  await key('Z', [mod]); await until(s => stable(s.embedRecords) === stable(beforePaste.embedRecords), '第二次撤销退创建')
  await record('synthetic-paste-two-undo-boundaries')

  const audit = await status()
  check(prepared.calls.length === 0 && prepared.browserProof.guardErrors.length === 0 && await evaluate('window.__embedClipboardViolations.length===0'), '专项碰了系统剪贴板或守卫失效')
  check(audit.externalConnections === 0 && audit.activeSockets === 0, '有未关闭或实际外连')
  check(audit.calls.every(row => row.host === 'bookmark-media.example.net' && row.method === 'GET' && row.closed), '目标/方法不在合成清单或连接未关闭')
  await record('complete')
  return { stages, audit, mainProof: prepared.mainProof, browserProof: prepared.browserProof, systemClipboardCalls: prepared.calls.length,
    syntheticClipboardEvents: true, syntheticTargetsOnly: true, liveWebsitesTested: false, nativePixelDecoding: true }
}
