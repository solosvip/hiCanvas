import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const check = (condition, message) => { if (!condition) throw new Error(message) }

// A board video's element as the page has it: where, how far loaded, playing or not.
export const videoState = (wc, id) => wc.executeJavaScript(`(() => { const v = document.querySelector('[data-shape-id="${id}"] video'); if (!v) return null; `
  + 'const b = v.getBoundingClientRect(); return { time:v.currentTime, paused:v.paused, preload:v.preload, duration:v.duration, controls:v.controls, '
  + 'seeking:v.seeking, ready:v.readyState, src:v.currentSrc.slice(0,100), box:{x:b.x,y:b.y,w:b.width,h:b.height}, fit:getComputedStyle(v).objectFit, '
  + 'buffered:Array.from({length:v.buffered.length},(_,i)=>[v.buffered.start(i),v.buffered.end(i)]) } })()')

// How many pixels near the corner of a video have a colour of the synthetic grid, and whether they are enough.
async function colours(wc, { x, y }) {
  const bitmap = (await wc.capturePage({ x: Math.round(x + 8), y: Math.round(y + 8), width: 24, height: 24 })).toBitmap()
  let coloured = 0
  for (let i = 0; i < bitmap.length; i += 4) if (Math.max(...bitmap.subarray(i, i + 3)) - Math.min(...bitmap.subarray(i, i + 3)) > 60) coloured++
  return { coloured, shown: coloured > bitmap.length / 16 }
}

// Each of the videos `ids`, paused, shows a frame of the synthetic colour grid: decoded and drawn,
// not a blank, a black box or the background (#186). WebKit draws one only when asked (#661), and it
// comes to the screen a moment after the video says it has it (#944).
export async function pausedFrames(wc, ids, label) {
  const end = Date.now() + 20000
  while (!(await Promise.all(ids.map(id => videoState(wc, id)))).every(v => v?.ready >= 2 && !v.seeking)) {
    if (Date.now() > end) throw new Error(`${label}：暂停的视频没有解出画面 ${JSON.stringify(await Promise.all(ids.map(id => videoState(wc, id))))}`)
    await delay(30)
  }
  const frames = []
  for (const id of ids) {
    const v = await videoState(wc, id)
    check(v.paused, `${label}：视频自己播起来了（#186 存档的 playing/autoplay 不起播）`)
    let seen = await colours(wc, v.box)
    for (const soon = Date.now() + 2000; !seen.shown && Date.now() < soon; seen = await colours(wc, v.box)) await delay(50)
    check(seen.shown, `${label}：${id} 暂停时没画出合成彩色格，是黑块、空白或背景（${seen.coloured} 个有色像素）`)
    frames.push({ id, ...v, colouredPixels: seen.coloured })
  }
  return frames
}

// A file put on the board as one dropped or pasted there, from the check's own synthetic bytes: never
// the system clipboard.
export async function putFile(wc, path, mime, kind = 'drop') {
  const bytes = (await readFile(path)).toString('base64'), extension = mime === 'video/webm' ? 'webm' : mime === 'video/quicktime' ? 'mov' : 'mp4'
  const event = kind === 'drop' ? "new DragEvent('drop',{bubbles:true,cancelable:true,clientX:700,clientY:600,dataTransfer:dt})"
    : "new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt})"
  await wc.executeJavaScript(`(() => {const bytes=Uint8Array.from(atob(${JSON.stringify(bytes)}),c=>c.charCodeAt(0)), `
    + `f=new File([bytes],'synthetic.${extension}',{type:${JSON.stringify(mime)}}), dt=new DataTransfer();dt.items.add(f);`
    + `const host=document.querySelector('#canvas');host.focus();host.dispatchEvent(${event});})()`)
}

// The first frames in the engine the app ships in (#661): the board's saved videos (MP4 at 1.25 s,
// WebM at 0.5 s, MP4 at the start, as data URLs), then an MP4 dropped, a WebM pasted and a
// QuickTime file dropped, each saved by the board's service and read back from it at its start.
export async function videoFramesSmoke(window, output, files) {
  const wc = window.webContents, state = () => wc.executeJavaScript('window.__HICANVAS_RENDERER_PREVIEW__.getState()')
  const saved = await pausedFrames(wc, ['shape:video-0', 'shape:video-1', 'shape:video-4'], '打开画板')
  const imported = []
  for (const [path, mime, kind] of [[files.mp4, 'video/mp4', 'drop'], [files.webm, 'video/webm', 'paste'], [files.mov, 'video/quicktime', 'drop']]) {
    const shapes = async () => (await state()).videoRecords.filter(r => r.typeName === 'shape'), existing = (await shapes()).map(r => r.id)
    await putFile(wc, path, mime, kind)
    const end = Date.now() + 20000
    let created = null
    while (!(created = (await shapes()).find(r => !existing.includes(r.id)))) {
      if (Date.now() > end) throw new Error(`${mime} ${kind} 没有放上画板`)
      await delay(30)
    }
    const asset = (await state()).videoRecords.find(r => r.id === created.props.assetId)
    check(asset?.props.src.startsWith('/c/') && created.props.time === 0, `${mime} 没有存成画板服务上的文件、从头开始`)
    imported.push(...await pausedFrames(wc, [created.id], `${mime} ${kind}`))
  }
  const report = { saved, imported }
  await writeFile(join(output, 'video-frames.json'), JSON.stringify(report, null, 2))
  await writeFile(join(output, 'video-frames.png'), (await wc.capturePage()).toPNG())
  return { saved: saved.map(row => [row.id, row.colouredPixels]), imported: imported.map(row => [row.id, row.colouredPixels]) }
}
