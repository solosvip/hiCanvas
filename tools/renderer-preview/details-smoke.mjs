import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pngPixels } from '../png-pixels.mjs'
import { detailsPicture, detailsReadings } from './details-fixture.js'
import { outlineRest } from '../../renderer/text-outline.js'
import { selectionCorner } from './outlines-probe.mjs'
import { themeBoard, themeFrame, themeReadings } from './theme-readings.js'

const rgb = hex => [0, 2, 4].map(i => Number.parseInt(hex.replace('#', '').slice(i, i + 2), 16))
const apart = (a, b) => Math.max(...a.map((value, i) => Math.abs(value - b[i])))
const VIEW = { width: 1280, height: 800 }
// Measured first, then held (#274).
// Measured 2026-12-04 (#274): titles match the page to the pixel, but for a right-to-left name
// cut short one column at the cut (up to 108) — the last kept letter's joining stroke runs past
// its width; the page draws it whole, the export's clip cuts it. Notes and the unknown embed ≤16.
const EXPORT_ONLY_LIMITS = { max: 112, over: 3 }
// Measured in WebKit 2026-12-22 (#709), both themes: what is left where its SVG text cannot be
// its page's to the pixel. Of formatted text 87 pixels: on the page the outline of a round
// letter takes the edge off the line under it. Of a right-to-left label 15.
const TEXT_LIMITS = { max: 110, over: 60 }
const TEXT_REGION_LIMITS = { '格式': { max: 215, over: 110 }, '从右往左': { max: 130, over: 25 } }
// A Hebrew run in a mixed line lands a pixel aside, turned letters are smoothed otherwise,
// and a right-to-left name is cut by ranges that end on whole pixels.
const REGION_LIMITS = { '多种文字': { max: 230, over: 4000 }, '转过': { max: 210, over: 900 }, '从右往左': { max: 255, over: 100 } }
// On the cloud's Linux machines (#893): a line with letters of several faces sits one device pixel lower on the page
// than in its export, a right-to-left run lands aside, and what is turned or enlarged is smoothed otherwise. Read
// 2026-12-23 in two runs, alike to the pixel. After a merge the check runs on a Mac too, held to the limits above.
const LINUX_LIMITS = process.platform !== 'linux' ? {} : {
  '格式': { max: 250, over: 7000 }, '手写与等宽': { max: 240, over: 5200 }, '从右往左': { max: 255, over: 260 }, '混排': { max: 255, over: 330 },
  '箭头': { max: 140, over: 95 }, '带格式的箭头标签': { max: 110, over: 115 }, '斜': { max: 50, over: 460 },
  '小图与转过的图': { max: 80, over: 175 }, '第二排': { max: 80, over: 270 }, '认不出的网址': { max: 100, over: 120 },
  '嵌入': { max: 100, over: 120 }, '影片': { max: 100, over: 120 }, '放大的': { max: 112, over: 12 }, '转过的': { max: 112, over: 95 },
  '全部': { max: 120, over: 4200 },
}
// Its box shadows are a few levels darker than the old engine's readings.
const SHADOW_TOLERANCE = 7

// While a zoom goes on the labels are left alone, and they follow once it has rested, though the board is moved on. In
// the page: 20 zooms a frame apart, then moves until the labels have followed; when each zoom and each change was.
const zoomAndRest = `(async () => {
  const preview = window.__HICANVAS_RENDERER_PREVIEW__, frame = () => new Promise(requestAnimationFrame)
  const rule = [...document.querySelectorAll('style')].find(style => style.textContent.startsWith('[data-text-outline='))
  const unit = () => rule.textContent.match(/--canvas-text-outline: ([^;]+);/)[1]
  const until = async done => { const from = performance.now(); while (!done() && performance.now() - from < 3000) await frame() }
  const before = unit()
  preview.resetCamera({ x: 0, y: 0, z: 3 })
  await until(() => unit() !== before)
  await new Promise(done => setTimeout(done, ${outlineRest * 2}))
  const zooms = [], changes = []
  const observer = new MutationObserver(() => changes.push(performance.now()))
  observer.observe(rule, { childList: true, characterData: true, subtree: true })
  for (let i = 0; i < 20; i++) {
    zooms.push(performance.now())
    preview.resetCamera({ x: 0, y: 0, z: 3 + i / 10 })
    await frame()
  }
  let x = 0
  await until(() => { preview.resetCamera({ x: x++, y: 0, z: 4.9 }); return unit() === '${2 / 4.9}px' })
  observer.disconnect()
  return { zooms, changes, unit: unit() }
})()`
// Judged by those times, as a busy machine can leave so long between two frames that the zoom has in truth rested (#321,
// #883): the longest run of zooms closer together than a rest, and the least any change came after the zoom before it.
export function zoomRests({ zooms, changes }, rest = outlineRest) {
  let run = 0, from = zooms[0]
  zooms.forEach((at, i) => {
    if (i && at - zooms[i - 1] >= rest) from = at
    run = Math.max(run, at - from)
  })
  const waits = changes.map(at => at - Math.max(...zooms.filter(zoom => zoom <= at)))
  return { run: Math.round(run), waited: Math.round(Math.min(...waits)), last: Math.round(waits.at(-1)) }
}

// Pixels of the window, of real exports and of the legacy board, side by side. Each stage from a board of its own (#883).
export async function detailsSmoke(target, output, stage) {
  const contents = target.webContents, evaluate = code => contents.executeJavaScript(code), shots = [], results = { lines: 0, outlines: 0, readings: 0, compared: [], manyMs: 0 }
  const flush = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__?.getState()')
  const check = (value, message) => { if (!value) throw new Error(message) }
  const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), `${message}：应为 ${JSON.stringify(expected)}，实为 ${JSON.stringify(actual)}`)
  const near = (actual, hex, message, tolerance = 1) => { results.readings++; check(apart(actual, rgb(hex)) <= tolerance, `${message}：应为 ${rgb(hex)}，实为 ${actual}`) }
  const metrics = scale => contents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { ...VIEW, deviceScaleFactor: scale, mobile: false })
  // The compositor's screenshot holds the pixels themselves, at any density; read from its PNG
  // (png-pixels.mjs), so the check needs nothing of Electron's to read them (#622).
  async function capture(name, scale = 2) {
    await flush(); await delay(150)
    const { data } = await contents.debugger.sendCommand('Page.captureScreenshot', { format: 'png' }), png = Buffer.from(data, 'base64')
    const { width, height, data: pixels } = pngPixels(png)
    equal([width, height], [VIEW.width * scale, VIEW.height * scale], '截图大小')
    if (name) { shots.push(name); await writeFile(join(output, `${name}.png`), png) }
    return { width, height, scale, at: (x, y) => { const i = (y * width + x) * 4; return [pixels[i], pixels[i + 1], pixels[i + 2]] } }
  }
  async function load(name, theme) {
    const url = new URL(contents.getURL()); url.search = `?gallery=details&detailsCase=${name}&theme=${theme}&edgeScrolling=0&reduceMotion=1`
    await target.loadURL(url.href)
    for (const end = Date.now() + 15000; ;) { const value = await state(); if (value?.error) throw new Error(value.error); if (value?.ready) break; check(Date.now() < end, `${name} 未就绪`); await delay(20) }
    await evaluate("document.head.append(Object.assign(document.createElement('style'),{textContent:'body > :not(#canvas):not([data-details-export]){visibility:hidden}'}));document.querySelector('#canvas').focus();void 0")
    await delay(300)
  }
  let zoomed = 1
  const camera = async (x, y, z) => {
    zoomed = z
    await evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:${x},y:${y},z:${z}});void 0`); await flush()
  }
  // A picture of the board laid over the page, so that both go through one capture.
  async function exported(name, theme, format, scale, shown = 2) {
    const done = await evaluate(`(async()=>{
      const [{renderCanvasExport},{createDetailsFixture}]=await Promise.all([import('/renderer/index.js'),import('/tools/renderer-preview/details-fixture.js')]),{snapshot}=createDetailsFixture(${JSON.stringify(name)})
      const ids=Object.values(snapshot.store).filter(r=>r.typeName==='shape'&&r.parentId.startsWith('page:')).map(r=>r.id)
      const start=performance.now()
      const out=await renderCanvasExport(snapshot,{theme:${JSON.stringify(theme)},background:'board',format:${JSON.stringify(format)},scale:${scale},ids,bounds:{x:0,y:0,w:${VIEW.width},h:${VIEW.height}},document,host:document.querySelector('#canvas')}),ms=performance.now()-start
      document.querySelector('[data-details-export]')?.remove()
      const image=new Image();image.dataset.detailsExport='';image.src=URL.createObjectURL(new Blob([out.bytes],{type:out.mime}));image.style.cssText='position:fixed;left:0;top:0;width:${VIEW.width}px;height:${VIEW.height}px;z-index:9999';await image.decode();document.body.append(image)
      return {ms,width:out.width,height:out.height,text:${JSON.stringify(format)}==='svg'?new TextDecoder().decode(out.bytes):''}})()`)
    if (format === 'png') equal([done.width, done.height], [VIEW.width * scale, VIEW.height * scale], '导出大小')
    await metrics(shown); const image = await capture(`details-${name}-${theme}-${format}${scale}`, shown); await metrics(2)
    return { ...done, image }
  }
  function compare(label, a, b, regions, limits, own = {}) {
    for (const [name, x0, y0, x1, y1] of regions) {
      const { max, over = 0, floor = 16 } = LINUX_LIMITS[name] || own[name] || limits
      let worst = 0, count = 0, where
      for (let y = y0 * a.scale; y < y1 * a.scale; y++) for (let x = x0 * a.scale; x < x1 * a.scale; x++) { const d = apart(a.at(x, y), b.at(x, y)); if (d > worst) { worst = d; where = [x / a.scale, y / a.scale] } if (d > floor) count++ }
      results.compared.push([`${label} ${name}`, worst, count])
      check(worst <= max && count <= over, `${label} ${name}：差得最多 ${worst}（${where}），超过 ${floor} 的有 ${count} 个像素`)
    }
  }
  contents.debugger.attach('1.3')
  try {
    await contents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }); await metrics(2)
    for (const theme of ['light', 'dark']) {
      const board = rgb(themeBoard[theme]), reading = detailsReadings[theme]

      // A frame's line: outside its edge, one screen pixel at any zoom, also when selected.
      const fill = rgb(themeFrame[theme].fill), stroke = rgb(themeFrame[theme].stroke)
      if (stage(`${theme} 画框边线`)) {
        await load('frames', theme)
        for (const z of [.05, .1, .25, .5, 1, 1.5, 2, 4, 8]) {
          await camera(400 / z - 200, 300 / z - 160, z)
          const image = await capture(z === 1 ? `details-frames-${theme}` : null)
          const y = Math.round(600 + Math.min(10, 80 * z) * 2)
          const x = Math.round(800 + Math.min(10, 110 * z) * 2)
          for (const [side, at] of [['左', d => image.at(800 + d, y)], ['上', d => image.at(x, 600 + d)]]) {
            const label = `${theme} 缩放 ${z} 画框${side}边线`
            equal([-4, -3, -2, -1, 0, 1].map(at), [board, board, stroke, stroke, fill, fill], label)
            results.lines++
          }
          if (z > 2) continue
          const right = 800 + Math.round(440 * z), bottom = 600 + Math.round(320 * z)
          for (const [side, at] of [
            ['右', d => image.at(right + d, 600 + Math.round(260 * z))],
            ['下', d => image.at(800 + Math.round(220 * z), bottom + d)],
          ]) {
            if (440 * z % 1 === 0 && 320 * z % 1 === 0) {
              equal([-2, -1, 0, 1, 2, 3].map(at), [fill, fill, stroke, stroke, board, board], `${theme} 缩放 ${z} 画框${side}边线`)
            }
          }
          // What lies inside is cut at the edge and covers the line nowhere.
          if (z === 1) {
            equal(
              [-1, 0, 1, 2].map(d => image.at(right + d, 600 + 180)),
              [rgb(themeReadings(theme).find(row => row.color === 'red').ink), stroke, stroke, board],
              `${theme} 画框裁切`,
            )
          }
          // A turned one: as much line along every straight path across its lower edge.
          if (z === 1) {
            const [sin, cos] = [Math.sin(Math.PI / 6), Math.cos(Math.PI / 6)]
            let amount = 0
            for (let u = 40; u < 180; u += 2) {
              for (let d = -4; d < 6; d += .1) {
                const value = image.at(...[820 + u * cos - (160 + d) * sin, 340 + u * sin + (160 + d) * cos].map(v => Math.floor(v * 2)))
                const under = d < .5 ? fill : board
                amount += apart(value, under) / apart(stroke, under) * .1 / 70
              }
            }
            check(Math.abs(amount - 1) < .12, `${theme} 转过的画框边线有 ${amount} 像素`)
          }
        }
      }
      if (stage(`${theme} 导出的画框`)) {
        await load('frames', theme)
        await camera(0, 0, 1)
        const page = await capture()
        for (const [format, scale] of [['svg', 1], ['png', 2]]) {
          compare(
            `${theme} 画框 ${format}`,
            page,
            (await exported('frames', theme, format, scale)).image,
            [['直', 198, 158, 422, 322], ['斜', 500, 205, 850, 490]],
            { max: 48, over: 40 },
          )
        }
        for (const scale of [1, 3]) {
          const { image } = await exported('frames', theme, 'png', scale, scale)
          equal(
            [-scale - 1, -scale, -1, 0].map(d => image.at(200 * scale + d, 300 * scale)),
            [board, stroke, stroke, fill],
            `${theme} 导出 ${scale} 倍画框边线`,
          )
        }
      }

      // The outline of letters: one unit, two screen pixels past a zoom of 2, none when small.
      const inks = { light: { geo: '#dce1f8', letter: '#1d1d1d' }, dark: { geo: '#262d40', letter: '#f2f2f2' } }[theme]
      // Along a line through the straight stem of an "l": what lies beside it.
      const stem = (image, y, x0, x1, ink = inks.letter) => {
        const row = Array.from({ length: x1 - x0 }, (_, i) => image.at(x0 + i, y)), dark = row.map((value, i) => apart(value, rgb(ink)) < 24 ? i : -1).filter(i => i >= 0)
        // At a zoom of .3 the stem is 2.2 device pixels wide: WebKit may leave one of full ink.
        check(dark.length > 0, `${theme} 没有找到字：${y}，缩放 ${zoomed}`)
        const run = (from, step) => { let count = 0; for (let i = from + step; i >= 0 && i < row.length; i += step) { if (apart(row[i], board) <= 3) count++; else if (count) break; else if (Math.abs(i - from) > 2) break } return count }
        return [run(dark[0], -1), run(dark.at(-1), 1)]
      }
      if (stage(`${theme} 文字描边`)) {
        await load('text', theme)
        for (const z of [.3, .34, .36, .5, 1, 1.5, 2, 3, 4, 8]) {
          await camera(400 / z - 250, 300 / z - 180, z)
          await delay(outlineRest)
          const image = await capture(z === 1 ? `details-text-${theme}` : null)
          const seen = stem(image, 600 + Math.round(-2 * z), 800 - Math.round(60 * z), 800 + Math.round(60 * z))
          const expected = z < .35 ? 0 : 2 * Math.min(z, 2)
          check(seen.every(count => Math.abs(count - expected) <= (z < .35 ? 0 : 1)), `${theme} 缩放 ${z} 描边 ${seen}，应为 ${expected}`)
          results.outlines++
        }
      }
      // A round without a run of zooms longer than a rest says nothing, and is read again.
      if (stage(`${theme} 缩放停下才改描边`)) {
        await load('text', theme)
        let follow, rounds = 0
        for (; rounds < 5 && !(follow?.run > outlineRest * 1.5); rounds++) {
          const seen = await evaluate(zoomAndRest)
          follow = { ...zoomRests(seen), unit: seen.unit }
        }
        const { run, waited, last, unit } = follow
        check(run > outlineRest * 1.5, `${theme} 五轮里没有一轮是连着缩放的：${JSON.stringify(follow)}`)
        check(waited >= outlineRest - 5 && last < 1000 && unit === `${2 / 4.9}px`, `${theme} 缩放停下才改描边：${JSON.stringify(follow)}`)
        Object.assign(results, { rested: last, restRounds: (results.restRounds || 0) + rounds })
      }
      if (stage(`${theme} 导出的文字`)) {
        await load('text', theme)
        await camera(0, 0, 1)
        await delay(outlineRest)
        const text = await capture()
        const regions = [
          ['几何', 98, 98, 402, 262], ['正文', 455, 95, 545, 190], ['放大的正文', 555, 95, 660, 200],
          ['箭头', 95, 310, 405, 350], ['格式', 722, 62, 1078, 378], ['从右往左', 722, 422, 1078, 618],
          ['手写与等宽', 102, 422, 398, 618], ['带格式的箭头标签', 95, 680, 1005, 740],
        ]
        for (const [format, scale] of [['svg', 1], ['png', 2]]) {
          const { image } = await exported('text', theme, format, scale)
          compare(`${theme} 文字 ${format}`, text, image, regions, TEXT_LIMITS, TEXT_REGION_LIMITS)
        }
        const plain = await exported('text', theme, 'svg', 1)
        check(!/text-shadow:(?! *none)/.test(plain.text), '导出不靠文字投影')
        // Whatever the size of the picture, its outline is one unit wide.
        for (const scale of [3]) {
          const { image } = await exported('text', theme, 'png', scale, scale)
          const seen = stem(image, 178 * scale, 190 * scale, 310 * scale)
          check(seen.every(count => Math.abs(count - scale) <= 1) && seen.every(Boolean), `${theme} 导出 ${scale} 倍描边 ${seen}`)
          results.outlines++
        }
      }
      // Notes have none, and text being edited has the same as text at rest.
      if (stage(`${theme} 编辑中的描边`)) {
        await load('text', theme)
        equal(
          await evaluate("[...document.querySelectorAll('[data-shape-id=\"shape:note\"] *')].every(n=>getComputedStyle(n).textShadow==='none')"),
          true,
          `${theme} 便签没有描边`,
        )
        const rest = await evaluate("getComputedStyle(document.querySelector('[data-shape-id=\"shape:geo\"] [data-shape-text]')).textShadow")
        for (const z of [.3, 1, 4]) {
          await camera(400 / z - 250, 300 / z - 180, z)
          await contents.doubleClick(400, 300)
          await flush()
          for (const end = Date.now() + 5000; !(await state()).textEditing; await delay(20)) {
            check(Date.now() < end, '没有进入编辑')
          }
          await flush()
          await delay(100 + outlineRest)
          const [edited, shape] = await evaluate(`['[data-canvas-text-editor] .tiptap p', '[data-shape-id="shape:text"] [data-shape-text]']
            .map(selector => getComputedStyle(document.querySelector(selector)).textShadow)`)
          equal(edited, shape, `${theme} 缩放 ${z} 编辑中的描边`)
          check(
            z === 1 ? edited === rest && rest.split('rgb').length === 7 : z < 1 ? edited === 'none' : edited.includes('0.5px'),
            `${theme} 缩放 ${z} 描边 ${edited}`,
          )
          for (const type of ['keyDown', 'keyUp']) contents.sendInputEvent({ type, keyCode: 'Escape' })
          for (const end = Date.now() + 5000; (await state()).textEditing; await delay(20)) {
            check(Date.now() < end, `缩放 ${z} 没有退出编辑`)
          }
        }
      }

      // Cards, flat places first, then the shadow around them half a unit at a time.
      if (stage(`${theme} 书签`)) {
        await load('cards', theme)
        const cards = await capture(`details-cards-${theme}`)
        const at = (x, y) => cards.at(Math.round(x * 2), Math.round(y * 2))
        for (const [name, x, y, color] of [
          ['图', 200, 120, detailsPicture], ['边', 60, 250, reading.card.border], ['文字区', 352, 366, reading.card.copy],
          ['灰区', 900, 150, reading.card.blank], ['灰区下', 745, 372, reading.card.copy],
        ]) near(at(x, y), color, `${theme} 书签${name}`)
        // One line between the gray area and the words, none above words alone.
        const column = (x, from, to) => Array.from({ length: (to - from) * 2 }, (_, i) => cards.at(x * 2, from * 2 + i))
        check(column(900, 200, 375).some(value => apart(value, rgb(reading.card.blankDivider)) <= 4), `${theme} 书签分隔线`)
        await metrics(4)
        const large = await capture(null, 4)
        const profile = (text, read, label) => text.split(' ').forEach((hex, i) => {
          const pair = [read(2 * i), read(2 * i + 1)]
          const middle = pair[0].map((value, channel) => Math.round((value + pair[1][channel]) / 2))
          near(middle, hex, `${theme} ${label}投影 ${i / 2}`, SHADOW_TOLERANCE)
        })
        profile(reading.shadow.below, d => large.at(2200, 161 * 4 + d), '书签下')
        profile(reading.shadow.above, d => large.at(2200, 239 - d), '书签上')
        profile(reading.shadow.left, d => large.at(1599 - d, 440), '书签左')
        // A turned card: its shadow still falls straight down on the screen.
        profile(reading.shadow.below.split(' ').slice(0, 10).join(' '), d => large.at(1170 * 4, 590 * 4 + d), '转过的书签下')
        await metrics(2)
      }
      if (stage(`${theme} 导出的书签`)) {
        await load('cards', theme)
        const cards = await capture()
        const cardRegions = [
          ['带图', 50, 50, 370, 395], ['没图', 390, 50, 710, 175], ['没资料', 730, 50, 1050, 395],
          ['只有地址', 390, 210, 710, 285], ['只有图', 50, 420, 370, 760], ['多种文字', 390, 420, 710, 760],
          ['一行', 730, 420, 1050, 490], ['窄', 730, 510, 870, 735], ['矮', 890, 510, 1030, 605],
          ['转过', 1080, 420, 1260, 605],
        ]
        for (const [format, scale] of [['svg', 1], ['png', 2]]) {
          const { image } = await exported('cards', theme, format, scale)
          compare(`${theme} 书签 ${format}`, cards, image, cardRegions, { max: 120, over: 260 }, REGION_LIMITS)
        }
      }

      // What stands for a missing picture or video, and the shadow of embedded pages.
      // The embedded page paints in a frame of its own, on a busy machine after the board (#321).
      const embedded = [340, 490], film = [660, 510], pixel = (image, [x, y]) => image.at(Math.round(x * 2), Math.round(y * 2))
      const painted = async () => { const image = await capture(null); return [embedded, film].every(at => apart(pixel(image, at), rgb(detailsPicture)) <= 1) }
      const loadMedia = async () => {
        await load('media', theme)
        for (const end = Date.now() + 5000; Date.now() < end && !await painted();) await delay(50)
        // The play bar under a film is the interface's, not the board's drawing: an export has none, as the old
        // one's (#510). Out of sight here; how it looks is the film-bar check's.
        await evaluate("document.querySelectorAll('[data-film-bar]').forEach(bar => { bar.style.visibility = 'hidden' });void 0")
      }
      if (stage(`${theme} 占位和投影`)) {
        await loadMedia()
        const media = await capture(`details-media-${theme}`), seen = (x, y) => pixel(media, [x, y])
        for (const [name, x, y, w, height] of [
          ['图', 60, 60, 220, 160], ['小图', 320, 60, 10, 10], ['影片', 260, 260, 160, 120], ['小影片', 460, 260, 10, 10],
          ['翻过的图', 720, 260, 160, 120],
        ]) {
          near(seen(x + 1, y + 1), reading.placeholder.surface, `${theme} ${name}占位底`)
          for (const [side, px, py] of [
            ['左', x, y + height / 2], ['右', x + w - .5, y + height / 2], ['上', x + w / 2, y],
            ['下', x + w / 2, y + height - .5],
          ]) near(seen(px, py), reading.placeholder.border, `${theme} ${name}占位${side}边`)
          near(seen(x - .5, y + height / 2), themeBoard[theme], `${theme} ${name}占位外`)
          // The icon: 15 units (or what fits) across, in the very middle.
          const size = Math.min(15, w - 2, height - 2), box = [Infinity, Infinity, -Infinity, -Infinity]
          for (let py = (y + 1.5) * 2; py < (y + height - 1.5) * 2; py++) {
            for (let px = (x + 1.5) * 2; px < (x + w - 1.5) * 2; px++) {
              if (apart(media.at(px, py), rgb(reading.placeholder.surface)) > 24) {
                box[0] = Math.min(box[0], px)
                box[1] = Math.min(box[1], py)
                box[2] = Math.max(box[2], px + 1)
                box[3] = Math.max(box[3], py + 1)
              }
            }
          }
          const middle = [(box[0] + box[2]) / 4 - x, (box[1] + box[3]) / 4 - y], across = (box[2] - box[0]) / 2
          check(Math.abs(middle[0] - w / 2) <= .5 && Math.abs(middle[1] - height / 2) <= .5, `${theme} ${name}图标不在正中：${middle}`)
          check(Math.abs(across - size * 13 / 15) <= 1, `${theme} ${name}图标宽 ${across}`)
        }
        // A crop belongs to the picture: what stands for it fills the box.
        near(seen(62, 262), reading.placeholder.surface, `${theme} 圆形裁切的占位角上`)
        await metrics(4)
        const fine = await capture(null, 4)
        const mean = (a, b) => a.map((value, channel) => Math.round((value + b[channel]) / 2))
        reading.shadow.below.split(' ').forEach((hex, i) => {
          const half = [0, 1].map(d => fine.at(120 * 4, 520 * 4 + 2 * i + d))
          near(mean(...half), hex, `${theme} 没法嵌入的投影 ${i / 2}`, SHADOW_TOLERANCE)
          // A page of the board's own casts none (#512).
          near(mean(...[0, 1].map(d => fine.at(340 * 4, 540 * 4 + 2 * i + d))), themeBoard[theme], `${theme} 嵌入网页下没有投影 ${i / 2}`)
        })
        // A film's own, beside it and above it, as the old one's (#512): the half unit k units out, from two.
        reading.film.left.split(' ').forEach((hex, i) => {
          const x = 560 * 4 - 4 * (i + 2) - 2
          near(mean(fine.at(x, 510 * 4), fine.at(x + 1, 510 * 4)), hex, `${theme} 影片左边投影 ${i + 2}`, 2)
        })
        reading.film.above.split(' ').forEach((hex, i) => {
          const y = 440 * 4 - 4 * (i + 2) - 2
          near(mean(fine.at(660 * 4, y), fine.at(660 * 4, y + 1)), hex, `${theme} 影片上边投影 ${i + 2}`, 2)
        })
        await metrics(2)
        near(seen(...embedded), detailsPicture, `${theme} 嵌入网页的内容`)
        near(seen(...film), detailsPicture, `${theme} 影片的内容`)
      }
      // An address nothing takes is a card on the page and in the export (#274).
      if (stage(`${theme} 导出的占位`)) {
        await loadMedia()
        const media = await capture()
        const mediaRegions = [
          ['图', 50, 50, 340, 230],
          ['小图与转过的图', 350, 50, 700, 240],
          ['第二排', 50, 250, 900, 390],
          ['嵌入', 240, 430, 440, 560],
          ['认不出的网址', 50, 430, 190, 530],
          ['影片', 520, 400, 800, 630],
        ]
        for (const [format, scale] of [['svg', 1], ['png', 2]]) {
          compare(
            `${theme} 占位 ${format}`,
            media,
            (await exported('media', theme, format, scale)).image,
            mediaRegions,
            { max: 80, over: 120 },
          )
        }
      }

      // Frame names and the paper's shadow, in an export as on the page (#274).
      const exportOnly = {
        titles: [['长名字', 50, 66, 170, 104], ['空格', 250, 66, 500, 104], ['两行', 550, 66, 800, 104], ['从右往左', 850, 66, 1000, 104],
          ['混排', 50, 266, 160, 304], ['很窄', 250, 266, 320, 304], ['没名字', 550, 266, 640, 304]],
        notes: [['便签', 50, 50, 270, 280], ['转过的', 380, 40, 680, 340], ['放大的', 745, 30, 1075, 370]],
      }
      for (const [name, regions] of Object.entries(exportOnly)) {
        if (!stage(`${theme} 导出的 ${name}`)) continue
        await load(name, theme)
        const page = await capture(`details-${name}-${theme}`)
        for (const [format, scale] of [['svg', 1], ['png', 2]]) {
          compare(`${theme} ${name} ${format}`, page, (await exported(name, theme, format, scale)).image, regions, EXPORT_ONLY_LIMITS, REGION_LIMITS)
        }
      }

      // The selection's own blue, the same in both themes.
      if (!stage(`${theme} 手柄`)) continue
      await load('frames', theme)
      for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) contents.sendInputEvent({ type, x: 310, y: 160, button: 'left', clickCount: 1 })
      for (const end = Date.now() + 5000; (await state()).selectedIds.join() !== 'shape:f'; await delay(20)) check(Date.now() < end, '没有选中画框')
      { const corner = await selectionCorner(evaluate); check(corner.share > .7, `${theme} 手柄蓝：${JSON.stringify(corner)}`) }
    }
    // A board full of cards with pictures is exported in one go.
    if (stage('四十张书签')) {
      await load('many', 'light')
      const many = await capture('details-many'), done = await exported('many', 'light', 'png', 2)
      results.manyMs = Math.round(done.ms)
      check(done.ms < 10000, `四十张书签导出用了 ${Math.round(done.ms)} 毫秒`)
      compare('四十张书签', many, done.image, [['全部', 10, 10, 1270, 790]], { max: 120, over: 2500 })
      near([0, 1, 2].map(i => many.at(60 * 2, 60 * 2)[i]), detailsPicture, '书签图片')
    }
    return { ...results, shots }
  } finally { await contents.debugger.sendCommand('Emulation.clearDeviceMetricsOverride').catch(() => {}); contents.debugger.detach() }
}
