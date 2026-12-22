import assert from 'node:assert/strict'
import { shellBoard } from './shell-board.mjs'
import { base64 } from './video-one-keyframe-mp4.js'

// #757: a quick click on the video's own timeline lands where it was clicked, paused and playing, in
// the Swift shell itself: only there does the rough jump the controls make on the press stop at a
// keyframe (Playwright's WebKit jumps exactly, on Linux and on a Mac). Its own board, with one film
// of twelve seconds whose only keyframe is at the start: a click left to the rough jump ends there.
const rounds = 32, seconds = 12, places = [.3, .7, .45, .9]
// The film is shown 640 by 360. WebKit's timeline on the Mac runs from 152 to 540 across it, 29 up.
const size = { w: 640, h: 360 }, bar = { from: 152, over: 388, up: 29 }
const video = `document.querySelector('[data-shape-id="shape:film"] video')`
const pause = ms => new Promise(done => setTimeout(done, ms))

export async function videoSeek(port) {
  const it = await shellBoard({ name: 'shell-video-seek', port, title: '合成进度条检查' })
  try {
    await it.open()
    await addFilm(it)
    const inPage = body => it.shell.evaluate(body)
    await it.until(() => inPage(`return ${video}?.readyState ?? -1`), ready => ready >= 1, '读到视频信息')
    const [left, top, width, height] = await inPage(`const r = ${video}.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]`)
    const on = (x, y) => [left + x * width / size.w, top + y * height / size.h]
    const middle = on(size.w / 2, size.h / 2)
    // Into the video (a double click), then its big button, which brings the bar. On a busy Mac the two
    // clicks can arrive too far apart to count as one double click: again then, while still outside.
    for (let tries = 0; tries < 3 && !await inPage(`return ${video}.controls`); tries++) {
      await it.shell.click(...middle, { count: 2 })
      await pause(1000)
    }
    await it.until(() => inPage(`return ${video}.controls`), Boolean, '双击进视频')
    // Nothing of the board's own may lie on the timeline: the tool bar does, on a low window.
    const points = places.map(place => on(bar.from + place * bar.over, size.h - bar.up))
    assert.ok(await inPage(`return ${JSON.stringify(points)}.every(([x, y]) => document.elementFromPoint(x, y) === ${video})`), '进度条被别的东西盖住了')
    await pause(500)
    await it.shell.click(...middle)
    await it.until(() => inPage(`return !${video}.paused`), Boolean, '大播放键开始播放')
    // What the video is told and does, in order: a miss is reported with its round's list.
    // In capture and after the page's own listener, so it reads where that one has sent the video.
    await inPage(`const v = ${video}; window.__heard = []
      const hear = event => window.__heard.push([event.type, +v.currentTime.toFixed(3), v.seeking, Math.round(event.offsetX ?? 0)])
      for (const type of ['pointerdown', 'pointerup', 'seeking', 'seeked']) v.addEventListener(type, hear, true)`)
    const look = () => inPage(`const v = ${video}, r = v.getBoundingClientRect()
      return { heard: window.__heard, seeking: v.seeking, time: v.currentTime, paused: v.paused, controls: v.controls,
        box: [r.left, r.top, r.width, r.height], window: [innerWidth, innerHeight] }`)
    // Where the video was told it had got to, from `since` on; none until then, or while still seeking.
    const landings = (heard, since) => {
      const from = heard.findIndex(([type]) => type === since)
      return from < 0 ? [] : heard.slice(from).filter(([type]) => type === 'seeked').map(([, time]) => time)
    }
    const landing = (since, what) => it.until(look, seen => !seen.seeking && landings(seen.heard, since).length > 0, what, 15000)
    const missed = { paused: [], playing: [] }
    for (const [state, off] of Object.entries(missed)) {
      for (let round = 0; round < rounds; round++) {
        const place = places[round % places.length], target = place * seconds
        const [x, y] = on(bar.from + place * bar.over, size.h - bar.up)
        await inPage(`window.__heard = []; const v = ${video}; v.pause(); v.currentTime = 1`)
        await landing('seeking', '回到起点')
        if (state === 'playing') await inPage(`await ${video}.play()`)
        // The pointer comes in first: playing, the bar is hidden until it moves.
        await it.shell.mouse('move', x - 2, y)
        await pause(250)
        await it.shell.mouse('move', x, y)
        await inPage(`window.__heard = []`)
        // One after the other with nothing between, as quick as the shell takes them. Sent together, the
        // page loses the press altogether: the button reads as already up by the time WebKit looks.
        await it.shell.mouse('down', x, y)
        await it.shell.mouse('up', x, y)
        const { heard } = await landing('pointerdown', `点到 ${target} 秒后跳完`)
        // Any of the landings: playing, it moves on from there.
        if (!landings(heard, 'pointerdown').some(time => Math.abs(time - target) < .3)) off.push({ target, heard })
      }
    }
    assert.deepEqual(missed, { paused: [], playing: [] }, '快点进度条没落在点的地方')
    assert.equal(await it.shell.quit(), 0)
    return { rounds, missed }
  } finally {
    await it.finish()
  }
}

async function addFilm(it) {
  const saved = await it.api(`/api/canvas/reference${it.board}`, 'POST', { dataUrl: `data:video/mp4;base64,${base64}` })
  assert.ok(saved.assetUrl, `片子没传上：${JSON.stringify(saved)}`)
  const { revision } = await it.api(`/api/canvas${it.board}`)
  const props = { src: saved.assetUrl, name: 'film.mp4', ...size, mimeType: 'video/mp4', isAnimated: true }
  const asset = { id: 'asset:film', typeName: 'asset', type: 'video', meta: {}, props }
  const shape = { type: 'create_shape', id: 'shape:film', shapeType: 'video', x: 100, y: 120,
    props: { ...size, assetId: asset.id, time: 0, playing: false, autoplay: false } }
  const done = await it.api(`/api/canvas/operations${it.board}`, 'POST', { expectedRevision: revision, operations: [{ type: 'put', record: asset }, shape] })
  assert.ok(done.revision, `视频没画上：${JSON.stringify(done)}`)
}
