import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { syntheticPng } from '../perf/fixture.mjs'
import { shellBoard } from './shell-board.mjs'
import { base64 } from './video-one-keyframe-mp4.js'

// #813: the right press on a web page, a film, a bookmark and a video, in the Swift shell itself: only
// there (and not in Playwright's WebKit as the other checks drive it) does the person's right press
// reach the page inside a frame that takes no pointer. And what else a frame on the board is pressed
// with, which stays as it was: chosen, dragged, gone into, the wheel and a pinch over it, a file let
// go on it, the pen and the eraser drawn across it. Its own board; nothing outside this Mac is asked.

// What the made-up pages say to the window that shows them: that they loaded, and what reaches them.
const page = (title, ground) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<style>body{margin:0;height:2000px;font:22px/2 sans-serif;background:${ground};color:#222}p{margin:24px}
h1{animation:move 3s linear forwards}@keyframes move{to{transform:translateX(20px)}}</style></head>
<body><h1 style="margin:24px">${title}</h1><p>Synthetic words that a right press would choose.</p><script>
for (const type of ['pointerdown', 'contextmenu', 'wheel']) addEventListener(type, () => top.postMessage({ probe: '${title} ' + type }, '*'), true)
addEventListener('load', () => top.postMessage({ probe: '${title} ready' }, '*'))
</script></body></html>`
// Where each lies on the board, which is where it is in the window while nothing has moved it.
const places = { web: [60, 230, 360, 200], film: [460, 230, 320, 180], card: [820, 230, 300, 320], video: [60, 500, 320, 180] }
const ids = { card: 'shape:card', video: 'shape:video' }
const blank = [700, 130]

export async function overFrames(port) {
  const it = await shellBoard({ name: 'shell-over-frames', port, title: '合成框上按键检查' })
  const { until } = it, report = {}
  try {
    const shell = await it.open()
    const settle = () => shell.evaluate(`await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))`)
    await shell.evaluate(`window.probe = []; addEventListener('message', event => { if (event.data?.probe) probe.push(event.data.probe) })
      window.moves = 0; addEventListener('pointermove', () => moves++, true)`)
    const heard = () => shell.evaluate('return probe')
    const count = async what => (await heard()).filter(line => line === what).length
    // What is chosen, as the board saves it for the AI (every quarter second).
    const chosen = async () => ((await it.api(`/api/selection${it.board}`)).selection?.selectedShapes ?? []).map(shape => shape.id).join()
    const shapes = async () => Object.values(await it.store()).filter(record => record.typeName === 'shape')
    const press = (key, code, modifiers = []) => shell.press(key, code, modifiers)
    const undo = async (wanted, what) => { await press('z', 6, ['command']); await until(async () => wanted(await shapes()), Boolean, what) }

    // The web page and the film by the board's own HTML route, the bookmark and the video by its records.
    for (const [name, title, ground, shapeMeta] of [['web', 'web', '#f6efe2'], ['film', 'film', '#e2eef6', { cowartFilm: true, cowartFilmDuration: 3 }]]) {
      const [x, y, w, h] = places[name], { revision } = await it.api(`/api/canvas${it.board}`)
      const made = await it.api(`/api/canvas/html${it.board}`, 'POST', { expectedRevision: revision, htmlContent: page(title, ground),
        fileName: `${name}.html`, x, y, displayWidth: w, displayHeight: h, avoidOverlap: false, ...shapeMeta && { shapeMeta } })
      assert.ok(made.revision, `${name} 没画上：${JSON.stringify(made)}`)
    }
    const saved = await it.api(`/api/canvas/reference${it.board}`, 'POST', { dataUrl: `data:video/mp4;base64,${base64}` })
    assert.ok(saved.assetUrl, `片子没传上：${JSON.stringify(saved)}`)
    const [vx, vy, vw, vh] = places.video
    const asset = { id: 'asset:video', typeName: 'asset', type: 'video', meta: {},
      props: { src: saved.assetUrl, name: 'video.mp4', w: vw, h: vh, mimeType: 'video/mp4', isAnimated: true } }
    // A bookmark is written by its whole record; its address answers nothing, so it has no picture or title.
    const [cx, cy, cw, ch] = places.card, { revision, snapshot } = await it.api(`/api/canvas${it.board}`)
    const parentId = Object.values(snapshot.store).find(record => record.typeName === 'page').id
    const added = await it.api(`/api/canvas/operations${it.board}`, 'POST', { expectedRevision: revision, operations: [
      { type: 'put', record: asset },
      { type: 'create_shape', id: ids.video, shapeType: 'video', x: vx, y: vy,
        props: { w: vw, h: vh, assetId: asset.id, time: 0, playing: false, autoplay: false } },
      { type: 'put', record: { id: ids.card, typeName: 'shape', type: 'bookmark', x: cx, y: cy, rotation: 0, index: 'aZ', parentId,
        isLocked: false, opacity: 1, meta: {}, props: { w: cw, h: ch, url: 'https://hicanvas.invalid/card', assetId: null } } },
    ] })
    assert.ok(added.revision, `书签和视频没画上：${JSON.stringify(added)}`)
    await until(heard, lines => ['web ready', 'film ready'].every(line => lines.includes(line)), '网页框和影片框里的页读完')
    await until(() => shell.evaluate(`return Boolean(document.querySelector('video') && document.querySelector('[data-shape-id="shape:card"]'))`),
      Boolean, '书签和视频画出来')
    const web = (await shapes()).find(shape => shape.type === 'embed' && !shape.meta.cowartFilm).id
    const film = (await shapes()).find(shape => shape.type === 'embed' && shape.meta.cowartFilm).id
    const frame = `document.querySelector('[data-embed-content="${web}"]')`
    const middle = name => [places[name][0] + places[name][2] / 2, places[name][1] + places[name][3] / 2]
    const boxOf = id => until(() => it.drawn(id), Boolean, `${id} 画出来`)
    const away = async () => {
      await shell.click(...blank)
      await until(chosen, ids => !ids, '点空白取消选中')
    }

    // Over it with nothing held: the board hears the pointer, as over anywhere else.
    const before = await shell.evaluate('return moves')
    await shell.mouse('move', ...middle('web'))
    await until(() => shell.evaluate('return moves'), n => n > before, '指针停在网页框上，画板收到移动')

    // One click chooses it; the page inside gets nothing.
    await shell.click(...middle('web'))
    await until(chosen, ids => ids === web, '单击选中网页框')
    await away()

    // Dragged by its middle it moves with the pointer, and ⌘Z puts it back.
    const [mx, my] = middle('web'), place = async () => (await it.saved(web)).join()
    await shell.drag([[mx, my], [mx + 20, my + 10], [mx + 40, my + 20]])
    await until(place, at => at === [places.web[0] + 40, places.web[1] + 20].join(), '拖动网页框')
    await press('z', 6, ['command'])
    await until(place, at => at === places.web.slice(0, 2).join(), '⌘Z 放回网页框')
    await away()

    // The wheel over it moves the board, not the page inside.
    const squareAt = async () => (await boxOf('shape:b')).map(Math.round)
    const start = await squareAt()
    await shell.wheel(...middle('web'), 0, 60)
    await until(squareAt, now => now[1] === start[1] - 60, '网页框上滚轮移动画板')
    await shell.wheel(...middle('web'), 0, -60)
    await until(squareAt, now => now[1] === start[1], '滚回原处')

    // A file let go on it is put on the board, centred there.
    const picture = join(it.output, 'on-frame.png')
    writeFileSync(picture, syntheticPng(5, 40, 30))
    const known = new Set((await shapes()).map(shape => shape.id))
    await shell.drop(...middle('web'), [picture])
    const [dropped] = await until(async () => (await shapes()).filter(shape => !known.has(shape.id)), found => found.length === 1, '图片拖到网页框上')
    // The picture is 40 by 30, drawn at its own size.
    const [left, top, width] = await boxOf(dropped.id)
    assert.ok(Math.hypot(left + width / 2 - mx, top + width * 3 / 8 - my) <= 2, `拖到网页框上的图没有落在松手处：${[left, top, width]}`)
    await undo(all => all.length === known.size, '⌘Z 撤掉拖进的图')
    await away()

    // The pen drawn from above it down across it leaves a stroke; the eraser drawn the same way takes it.
    const across = [[mx, places.web[1] - 30], [mx, places.web[1] + 40], [mx, my], [mx, my + 60]]
    const total = (await shapes()).length
    await press('d', 2)
    await shell.drag(across)
    await until(shapes, all => all.some(shape => shape.type === 'draw'), '画笔从网页框上划过')
    await undo(all => all.length === total, '⌘Z 撤掉这一笔')
    await press('e', 14)
    await shell.drag(across)
    await until(shapes, all => !all.some(shape => shape.id === web), '橡皮从网页框上划过')
    await undo(all => all.some(shape => shape.id === web), '⌘Z 拿回网页框')
    await press('v', 9)
    await until(() => count('web ready'), n => n >= 2, '拿回来的网页框读完')
    await away()
    assert.deepEqual(await heard().then(lines => lines.filter(line => !line.endsWith('ready'))), [],
      '没进操作状态，框里的页就收到了按键或滚轮')

    // A double click goes into it: a press and the wheel inside reach the page, and the board stays.
    // On a busy Mac the two clicks can arrive too far apart to count as one double click (#733): again then.
    const gone = () => shell.evaluate(`return ${frame}.style.pointerEvents === 'auto'`)
    for (let tries = 0; tries < 3 && !await gone(); tries++) {
      await away()
      await shell.click(...middle('web'), { count: 2 })
      await until(gone, Boolean, '双击进入网页框', 3000).catch(() => {})
    }
    await until(gone, Boolean, '双击进入网页框')
    const still = await squareAt()
    await shell.click(...middle('web'))
    await until(() => count('web pointerdown'), n => n > 0, '操作状态里点得到页里的东西')
    await shell.wheel(...middle('web'), 0, 60)
    await until(() => count('web wheel'), n => n > 0, '操作状态里页里能滚')
    await settle()
    assert.deepEqual(await squareAt(), still, '操作状态里滚轮把画板也移了')
    await shell.click(...blank)
    await until(() => shell.evaluate(`return ${frame}.style.pointerEvents`), value => value === 'none', '点空白退出操作状态')
    // The same spot again at once would be a double click, which writes a text on the empty board (#831).
    await new Promise(done => setTimeout(done, 500))
    await away()

    // The right press on each: the board's menu, with the thing under it chosen, and nothing of it for the page inside.
    const menu = () => shell.evaluate(`return [...document.querySelectorAll('[role=menu] [role=menuitem]')].map(row => row.textContent).length`)
    report.menus = {}
    for (const [name, id] of [['web', web], ['film', film], ['card', ids.card], ['video', ids.video]]) {
      await shell.mouse('move', ...middle(name))
      await shell.mouse('down', ...middle(name), { modifiers: ['control'] })
      await shell.mouse('up', ...middle(name), { modifiers: ['control'] })
      // Told at once: a press the page inside took may leave a menu of the system's up, which swallows the next click.
      const opened = await until(menu, rows => rows > 0, `右键 ${name} 出菜单`, 4000).then(() => true, () => false)
      const reached = await heard().then(lines => lines.filter(line => line.endsWith('contextmenu')), () => ['读不到'])
      assert.ok(opened, `右键 ${name} 没出画板的菜单（框里收到了：${reached.join('、') || '无'}）`)
      assert.deepEqual(reached, [], `右键 ${name}，框里的页也收到了`)
      await until(chosen, now => now === id, `右键 ${name} 选中它`)
      await press('Escape', 53)
      await until(menu, rows => !rows, `按 Esc 关掉 ${name} 的菜单`)
      await away()
      report.menus[name] = true
    }

    // A pinch over it zooms the board, never the page.
    const wide = (await boxOf('shape:b'))[2]
    await shell.evaluate(`window.pinchSteps = 0; addEventListener('gesturechange', () => { pinchSteps++ }, true)`)
    await shell.magnify(...middle('web'), 0, 'begin')
    for (let step = 1; step <= 3; step++) {
      await shell.magnify(...middle('web'), 0.1, 'change')
      await until(() => shell.evaluate('return pinchSteps'), n => n === step, '画板收到网页框上的这一步捏合')
    }
    await shell.magnify(...middle('web'), 0, 'end')
    report.pinch = (await until(() => boxOf('shape:b'), box => box[2] > wide * 1.1, '网页框上捏合放大画板'))[2] / wide
    assert.equal((await it.canvasWindow()).zoom, 1, '捏合动了整页的大小')

    await it.noteScripts()
    assert.deepEqual(shell.events.filter(event => event.event !== 'ready'), [], '外壳报了错')
    assert.equal(await shell.quit(), 0)
  } finally {
    await it.finish()
  }
  return report
}
