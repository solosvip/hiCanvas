import { writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pausedFrames, putFile } from './video-frames-smoke.mjs'
import { startSlowForwarder } from './slow-forward.mjs'
import { chooserOpenedBy } from './file-chooser.mjs'

const check = (condition, message) => { if (!condition) throw new Error(message) }
// Where a video's own controls are, on its box `b` (#622), in WebKit on the Mac, at the 320 points
// wide the check's videos are: one big button in the middle until the video has played, then a bar 29
// above the bottom, play at 33 and the timeline from 98 in to 103 short of the right. The bar,
// timeline and all, comes only once the video has played. From 480 px wide it also has the two
// 15-second buttons (#700): play sits 29 px further right and the timeline starts 58 px further right;
// it ends 103 px from the right edge either way.
const controls = {
  play: (b, played) => played ? [b.x + (b.w >= 480 ? 62 : 33), b.y + b.h - 29] : [b.x + b.w / 2, b.y + b.h / 2],
  seek: (b, fraction) => { const from = b.w >= 480 ? 156 : 98; return [b.x + from + (b.w - 103 - from) * fraction, b.y + b.h - 29] },
}
export async function prepareVideoProbe(window) {
  const debug = window.webContents.debugger
  if (!debug.isAttached()) debug.attach('1.3')
  await window.loadURL('data:text/html,<title>isolated video probe</title>')
  await debug.sendCommand('Page.enable')
  await debug.sendCommand('Page.setInterceptFileChooserDialog', { enabled: true })
  await debug.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const denied = () => { throw new Error('System clipboard blocked by video probe') }; for (const name of ['read','readText','write','writeText']) Object.defineProperty(navigator.clipboard, name, { value: denied }); const exec = document.execCommand.bind(document); document.execCommand = (name, ...args) => name.toLowerCase() === 'paste' ? denied() : exec(name, ...args); })()` })
}
export async function videoSmoke(window, output, files = null) {
  const wc = window.webContents, evaluate = code => wc.executeJavaScript(code), debug = wc.debugger
  const state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__.getState()')
  const until = async (predicate, label = '视频操作') => { const end = Date.now() + 20000; while (Date.now() < end) { const value = await predicate(); if (value) return value; await delay(30) } throw new Error(`${label}超时`) }
  const click = async (x, y, count = 1) => { wc.sendInputEvent({ type: 'mouseMove', x, y }); for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x, y, button: 'left', clickCount: count }); await delay(80) }
  // A video's own controls take a double-click, which the board counts itself: two presses within 400 ms (click-count.js).
  // On GitHub's slower Macs a click that ended another video's turn came in late (#622): the second press missed it,
  // or it made a pair with a press meant as the first of the next two, and the one after landed on the video's own
  // controls and changed what they show. So: choose the video, wait till the board has it, then press twice, and
  // again after a pause if that did not take. Which video counts is told by `chosen`; the one let in is returned.
  const enter = async (x, y, chosen) => {
    await click(x, y)
    await until(async () => { const ids = (await state()).selectedIds; return ids.length === 1 && chosen(ids[0]) }, '选中视频')
    for (let attempt = 0; attempt < 3; attempt++) {
      await delay(450)
      await click(x, y)
      await click(x, y, 2)
      const end = Date.now() + 2000
      while (Date.now() < end) {
        const id = (await state()).interactingVideoId
        if (chosen(id)) return id
        await delay(30)
      }
    }
    throw new Error('双击进视频超时')
  }
  const subject = 'shape:video-0'
  const videoState = (id = subject) => evaluate(`(() => {
    const v = document.querySelector('[data-shape-id="${id}"] video')
    if (!v) return null
    const b = v.getBoundingClientRect()
    return {
      time: v.currentTime, paused: v.paused, preload: v.preload, duration: v.duration, controls: v.controls, seeking: v.seeking,
      ready: v.readyState, src: v.currentSrc.slice(0, 100), box: { x: b.x, y: b.y, w: b.width, h: b.height },
      played: v.played.length > 0, fit: getComputedStyle(v).objectFit,
      buffered: Array.from({ length: v.buffered.length }, (_, i) => [v.buffered.start(i), v.buffered.end(i)]),
    }
  })()`)
  // Plays or pauses it with its own control.
  const toggle = async (id = subject) => {
    const { box, played } = await videoState(id), [x, y] = controls.play(box, played)
    await click(Math.round(x), Math.round(y))
  }
  // Brings up the bar of one that has not played yet, by playing it and pausing it again. Paused
  // within a tenth of a second of starting, WebKit never ends the next seek: it plays a while first.
  const bar = async id => {
    if ((await videoState(id)).played) return
    await toggle(id)
    await until(async () => { const video = await videoState(id); return !video.paused && video.time > .3 }, '起播出控制条')
    await toggle(id)
    await until(async () => (await videoState(id)).paused, '暂停出控制条')
  }
  const stages = [], record = async label => { const s = await state(); stages.push({ label, state: { revision: s.revision, selectedIds: s.selectedIds, interactingVideoId: s.interactingVideoId, videoPlayback: s.videoPlayback, shapes: s.videoRecords?.filter(r => r.typeName === 'shape') }, video: await videoState() }); await writeFile(join(output, 'video-native.json'), JSON.stringify({ stages }, null, 2)); return s }
  const validIds = ['shape:video-0', 'shape:video-1', 'shape:video-4']
  const opened = await Promise.all(validIds.map(videoState))
  await writeFile(join(output, 'video-initial-ready.json'), JSON.stringify({ opened, preloadTrial: 'metadata' }, null, 2))
  const initialFrames = await pausedFrames(wc, validIds, '#186 三个暂停视频')
  await writeFile(join(output, 'video-initial-ready.json'), JSON.stringify({ opened, initialFrames, preloadTrial: 'metadata' }, null, 2))
  await writeFile(join(output, 'video-initial-frames.png'), (await wc.capturePage()).toPNG())
  const before = await record('initial'), original = before.videoRecords.find(r => r.id === subject)
  check((await videoState()).fit === 'cover' && (await videoState()).box.w === 320, 'F19 视频外框或 cover 不符')
  check(await evaluate("document.querySelectorAll('[data-video-state=missing]').length === 2"), '缺资源/外链占位未显示')
  await evaluate(`window.__videoNode = document.querySelector('[data-shape-id="${subject}"] video'); window.__unrelatedMutations=0; window.__unrelatedObserver=new MutationObserver(list=>window.__unrelatedMutations+=list.length); window.__unrelatedObserver.observe(document.querySelector('[data-shape-id="shape:video-unrelated"]'),{attributes:true,childList:true,subtree:true,characterData:true}); void 0`)
  await enter(200, 150, id => id === subject)
  check((await videoState()).controls, '双击未打开原生控件')
  const box = (await videoState()).box
  await toggle()
  await until(async () => !(await videoState()).paused && (await videoState()).time > .05, '原生播放')
  await record('playing')
  // Starting B pauses A in the editing session and preserves A's actual frame,
  // including the fraction after its most recent timeupdate notification.
  const second = 'shape:video-1', other = (await videoState(second)).box
  await enter(Math.round(other.x + 100), Math.round(other.y + 50), id => id === second)
  const beforeSwitch = (await videoState()).time
  await toggle(second)
  await until(async () => (await videoState()).paused && !(await videoState(second)).paused, '#186 B起播后A暂停')
  const stopped = await videoState()
  const forward = (stopped.time - beforeSwitch + stopped.duration) % stopped.duration
  check(forward <= .5 || stopped.duration - forward <= .05, '#186 仲裁暂停时回拨了视频进度')
  await delay(180)
  check(Math.abs((await videoState()).time - stopped.time) < .01, '#186 暂停视频的进度继续走动')
  await record('one-owner-after-switch')
  await enter(Math.round(box.x + 100), Math.round(box.y + 50), id => id === subject)
  await toggle()
  await until(async () => !(await videoState()).paused && (await videoState(second)).paused, '#186 A恢复后B暂停')
  await toggle()
  await until(async () => (await videoState()).paused, '原生暂停')
  async function seek(fraction, id = subject) {
    await bar(id)
    const [x, y] = controls.seek((await videoState(id)).box, fraction)
    await click(Math.round(x), Math.round(y))
    const target = (await videoState(id)).duration * fraction
    // Playwright's WebKit often never ends a seek of a file the board's service sends, its own
    // controls' or the page's alike (#622): the time is where it was sent, the seek still going.
    // What the check needs is the click on the timeline reaching it.
    const landed = v => Math.abs(v.time - target) < Math.max(.15, v.duration * .01)
    try { await until(async () => landed(await videoState(id)), '原生进度跳转') } catch (error) {
      const { box, src, buffered, ...video } = await videoState(id)
      throw new Error(`${error.message}（跳到 ${fraction}）：${JSON.stringify(video)}`)
    }
    return videoState(id)
  }
  await seek(.8); await record('seeked')
  await click(1100, 650)
  check((await state()).interactingVideoId === null && !(await videoState()).controls, '点外面未退出视频互动')
  check((await state()).revision === before.revision, '播放操作写入画板版本')
  check(JSON.stringify((await state()).videoRecords.find(r => r.id === subject)) === JSON.stringify(original), '播放操作修改视频记录')
  await evaluate('window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:5,y:5,z:1.05});void 0'); await delay(80)
  check(await evaluate(`window.__videoNode === document.querySelector('[data-shape-id="${subject}"] video') && window.__unrelatedMutations === 0`), '相机或视频进度重新加载视频/重绘无关形状')
  await evaluate('window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:0,y:0,z:1});void 0'); await delay(80)
  if (files) {
    await click(200, 150)
    const altBox = await evaluate("(() => {const b=document.querySelector('[data-video-action=alt-text]').getBoundingClientRect();return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}})()")
    await click(altBox.x,altBox.y); await wc.insertText('合成彩色格视频')
    const saveBox = await evaluate("(() => {const b=document.querySelector('[data-video-action=save-alt-text]').getBoundingClientRect();return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}})()")
    await click(saveBox.x,saveBox.y)
    await until(async () => (await state()).videoRecords.find(r=>r.id===subject)?.props.altText === '合成彩色格视频', 'TL-F21替代文字')
    check(await evaluate(`document.querySelector('[data-shape-id="${subject}"] video').getAttribute('aria-label') === '合成彩色格视频'`), '替代文字没有提供无障碍名称')
    await record('alt-text')
    // The page shuts 替换 while the text just saved is still on its way to the board, and a press on it then is
    // lost: the board shows the new text before it has saved it (#840).
    await until(() => evaluate("!document.querySelector('[data-video-action=replace]').disabled"), '替代文字存好，「替换视频」可点')
    const replaceButton = () => evaluate(`(() => { const b = document.querySelector('[data-video-action=replace]'), r = b.getBoundingClientRect()
      const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2), hit = document.elementFromPoint(x, y)
      return { x, y, shut: b.disabled, saving: window.__HICANVAS_RENDERER_PREVIEW__.getState().submitting,
        under: hit === b ? '这个按钮' : hit?.outerHTML.slice(0, 80) } })()`)
    const button = await replaceButton()
    const chooser = await chooserOpenedBy(debug, () => click(button.x, button.y), { what: '点「替换视频」',
      seen: async () => `点之前 ${JSON.stringify(button)}，现在 ${JSON.stringify(await replaceButton())}` })
    await debug.sendCommand('DOM.setFileInputFiles', { files: [files.portrait], backendNodeId: chooser })
    await until(async () => (await state()).selectedShapes[0]?.w === 160, 'F20 替换')
    const replaced = await record('replaced'), next = replaced.videoRecords.find(r => r.id === subject)
    check(next.x === original.x && next.y === original.y && next.id === original.id && next.props.h === 320 && next.props.assetId !== original.props.assetId && next.props.time === 0, 'F20 替换位置/尺寸/资源身份不符')
    const asset = replaced.videoRecords.find(r => r.id === next.props.assetId)
    check(asset.props.src.startsWith('/c/') && !asset.props.src.startsWith('data:'), '新视频未以相对路径保存')
    // File events use only supplied synthetic bytes; no system clipboard APIs.
    const inject = (filePath, mime, kind = 'drop') => putFile(wc, filePath, mime, kind)
    for (const [path, mime, kind] of [[files.mp4,'video/mp4','drop'], [files.webm,'video/webm','paste'], [files.mov,'video/quicktime','drop']]) {
      const existing = (await state()).videoRecords.filter(r => r.typeName === 'shape').map(r => r.id), count = existing.length
      await inject(path, mime, kind)
      await until(async () => (await state()).videoRecords.filter(r => r.typeName === 'shape').length === count + 1, `F07 ${mime} ${kind}`)
      const created = (await state()).videoRecords.find(r => r.typeName === 'shape' && !existing.includes(r.id))
      check(created?.props.playing === false && created.props.autoplay === false, '#186 新导入的视频仍保存为自动播放')
      await until(async () => { const v = await videoState(created.id); return v?.paused && v.ready >= 2 }, '#186 新导入视频未暂停解帧')
    }
    const count = (await state()).videoRecords.filter(r => r.typeName === 'shape').length
    await inject(files.bad, 'video/mp4')
    await until(() => evaluate("document.querySelector('#status').textContent.includes('损坏')"), '损坏视频错误提示')
    check((await state()).videoRecords.filter(r => r.typeName === 'shape').length === count, '坏视频留下形状')
    await evaluate(`window.__videoRealFetch=window.fetch; window.__videoUploadFailureUsed=0; window.fetch=(url,options)=>new URL(url,location.href).pathname==='/api/canvas/reference' && JSON.parse(options.body).dataUrl && JSON.parse(options.body).purpose!=='file-import-prepare' ? (window.__videoUploadFailureUsed++,Promise.resolve(new Response(JSON.stringify({error:'合成上传失败'}),{status:503,headers:{'content-type':'application/json'}}))) : window.__videoRealFetch(url,options);void 0`)
    try {
      await inject(files.mp4, 'video/mp4')
      await until(() => evaluate("window.__videoUploadFailureUsed===1 && document.querySelector('#status').textContent.includes('合成上传失败')"), '上传失败反馈')
      check((await state()).videoRecords.filter(r=>r.typeName==='shape').length===count, '上传失败留下形状')
    } finally { await evaluate('window.fetch=window.__videoRealFetch;delete window.__videoRealFetch;void 0') }
    await record('file-imports')
    await inject(files.mp4, 'video/mp4')
    await until(async () => (await state()).videoRecords.filter(r => r.typeName === 'shape').length === count + 1, '小视频跳转夹具')
    const smallState = await state(), candidates = smallState.videoRecords.filter(r => r.typeName === 'shape' && r.type === 'video' && !['shape:video-0','shape:video-1','shape:video-2','shape:video-3'].includes(r.id))
    const small = candidates.find(r => { const asset = smallState.videoRecords.find(a => a.id === r.props.assetId); return asset?.props.mimeType === 'video/mp4' && asset.props.src.startsWith('/c/') && r.props.w === 320 })
    await evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:${100-small.x},y:${100-small.y},z:1});void 0`); await delay(80)
    // Imported copies lie on one another: whichever is on top is the one to use.
    // Imported copies lie on one another: whichever is on top is the one to use.
    const activeSmall = await enter(200, 150, id => candidates.some(r => r.id === id))
    if (!(await videoState(activeSmall)).paused) await toggle(activeSmall)
    const smallMiddle = await seek(.5, activeSmall), smallEnd = await seek(.9, activeSmall)
    if ((await videoState(activeSmall)).paused) await toggle(activeSmall)
    await until(async () => !(await videoState(activeSmall)).paused)
    const smallPlayingSeek = await seek(.6, activeSmall)
    stages.push({ label: 'small-relative-seeks', middle:smallMiddle, end:smallEnd, playingSeek:smallPlayingSeek })
    await click(1100,650)
    if (files.large) {
      // Seeking has to work while the 30+ MB file is not all buffered. The upload keeps the normal
      // local speed; the page is then loaded again with this file fetched at 2 MB/s (#700).
      await evaluate('window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:0,y:0,z:1});void 0'); await delay(80)
      await inject(files.large, 'video/mp4')
      await until(async () => (await state()).videoRecords.filter(r => r.typeName === 'shape').length === count + 2, '大视频插入')
      const s = await state(), large = s.videoRecords.find(r => r.typeName === 'shape' && r.type === 'video' && r.props.w === 640 && r.props.h === 360)
      check(large.props.w === 640 && large.props.h === 360, '大视频自然尺寸不符')
      const largeId = large.id
      await evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:${100-large.x},y:${100-large.y},z:1});void 0`); await delay(80)
      // The persisted source is unchanged, and the new media element starts with an empty buffer.
      const source = () => evaluate(`document.querySelector('[data-shape-id="${largeId}"] video')?.currentSrc`)
      await until(source, '大视频地址')
      const address = new URL(await source()), slow = await startSlowForwarder(address.origin, 2 * 1024 * 1024)
      let forwarded = 0
      // Both stay until the page is closed: a video sent there goes on asking it for more.
      window.context.once('close', () => slow.close())
      const forward = route => { forwarded++; return route.continue({ url: slow.url + address.pathname + address.search }) }
      await window.playwright.route(url => url.href === address.href, forward)
      // WebKit asks again at the new address, which the suite's guard would stop as another origin.
      await window.playwright.route(url => url.origin === slow.url, route => route.continue())
      await window.playwright.reload(); await until(async () => (await state())?.ready, '大视频重载')
      await evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:${100-large.x},y:${100-large.y},z:1});void 0`); await delay(80)
      await enter(300, 200, id => id === largeId)
      if (!(await videoState(largeId)).paused) await toggle(largeId)
      const loaded = await videoState(largeId)
      check(forwarded > 0, '大视频没有经过限速转发，跳转样本无效')
      check(loaded.duration >= 60 && loaded.buffered.every(([, end]) => end < loaded.duration - 1), '大视频已全部缓冲，跳转样本无效')
      stages.push({ label: 'large-before-seeking', loaded }); await writeFile(join(output, 'video-native.json'), JSON.stringify({ stages }, null, 2))
      const middle = await seek(.5, largeId), end = await seek(.9, largeId)
      if ((await videoState(largeId)).paused) await toggle(largeId)
      await until(async () => !(await videoState(largeId)).paused)
      const playingSeek = await seek(.6, largeId)
      stages.push({ label:'large-relative-seeks', fileSize:(await readFile(files.large)).length, forwarded, loaded, middle, end, playingSeek })
    }
  }
  await writeFile(join(output, 'video-native.json'), JSON.stringify({ stages }, null, 2))
  await writeFile(join(output, 'video-native.png'), (await wc.capturePage()).toPNG())
  return { stages: stages.map(stage => ({ label: stage.label, video: stage.video })), uploads: Boolean(files) }
}
