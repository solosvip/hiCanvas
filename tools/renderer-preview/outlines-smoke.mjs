import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// Legacy, isolated, native input, its own overlay canvas read back 2026-11-30:
// every number below is one of its pixels (alpha of 255), not one of ours.
const LINE = 191, LINE_AND_BOX = 239, CORNER = 139, BLUE = [49, 130, 237]
const VIEW = { width: 1280, height: 800 }
// rect (120,120) 160×100, ell (340,120) 160×100, star (560,120) 160×100.
const RECT = [200, 170], ELL = [420, 170], STAR = [640, 170], BOARD = [60, 700]

export async function outlinesSmoke(target, output) {
  const contents = target.webContents, evaluate = code => contents.executeJavaScript(code), results = { states: 0, pixels: 0, zooms: [], shots: [] }
  const flush = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__?.getState()')
  const check = (value, message) => { if (!value) throw new Error(message) }
  const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), `${message}：应为 ${JSON.stringify(expected)}，实为 ${JSON.stringify(actual)}`)
  const near = (actual, expected, message, tolerance = 1) => { results.pixels += actual.length; check(actual.length === expected.length && actual.every((value, i) => Math.abs(value - expected[i]) <= tolerance), `${message}：应为 ${expected}，实为 ${actual}`) }
  const metrics = scale => contents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { ...VIEW, deviceScaleFactor: scale, mobile: false })
  const mouse = (type, x, y, extra) => contents.debugger.sendCommand('Input.dispatchMouseEvent', { type, x, y, ...(type !== 'mouseMoved' && { button: 'left', clickCount: 1 }), ...extra })
  const move = async (x, y, extra) => { await mouse('mouseMoved', x, y, extra); await flush() }
  const down = async (x, y, extra) => { await mouse('mousePressed', x, y, { buttons: 1, ...extra }); await flush() }
  const up = async (x, y, extra) => { await mouse('mouseReleased', x, y, extra); await flush() }
  const click = async (x, y, extra) => { await move(x, y, extra); await down(x, y, extra); await up(x, y, extra) }
  const drag = async points => { for (const [x, y] of points) await move(x, y, { button: 'left', buttons: 1 }) }
  const key = async (type, keyCode, modifiers = []) => { contents.sendInputEvent({ type, keyCode, modifiers }); await delay(20); await flush() }
  const press = async (keyCode, modifiers) => { await key('keyDown', keyCode, modifiers); await key('keyUp', keyCode, modifiers) }
  const wheel = async (x, y, dx, dy, modifiers = 0) => { await mouse('mouseWheel', x, y, { deltaX: dx, deltaY: dy, button: 'none', clickCount: 0, modifiers }); await delay(60); await flush() }
  const camera = async (x, y, z) => { await evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:${x},y:${y},z:${z}});void 0`); await flush() }
  // What is on the canvas of the outlines, apart from everything under it. Read
  // from a copy: a canvas that is read itself is rasterised differently from then
  // on (a corner 163 instead of 202), and nobody sees that one.
  const READ = `const canvas=document.querySelector('[data-canvas-outlines]'),shown=getComputedStyle(canvas).visibility==='visible',copy=shown?Object.assign(document.createElement('canvas'),{width:canvas.width,height:canvas.height}).getContext('2d',{willReadFrequently:true}):null,image=copy?(copy.drawImage(canvas,0,0),copy.getImageData(0,0,canvas.width,canvas.height)):null,at=(x,y)=>image?image.data[(y*image.width+x)*4+3]:0`
  const alphas = points => evaluate(`(()=>{${READ};return ${JSON.stringify(points)}.map(([x,y])=>at(x,y))})()`)
  const ink = (x0 = 0, y0 = 0, x1 = VIEW.width, y1 = VIEW.height) => evaluate(`(()=>{${READ};let sum=0;if(image)for(let y=${y0};y<${y1};y++)for(let x=${x0};x<${x1};x++)sum+=at(x,y);return sum/255})()`)
  const across = async (x, y, dx, dy, n = 4) => (await alphas(Array.from({ length: n }, (_, i) => [x + dx * (i - n / 2), y + dy * (i - n / 2)])))
  const dom = () => evaluate(`({box:document.querySelectorAll('[data-overlay-kind=selection]').length,handles:document.querySelectorAll('[data-selection-handle]').length,points:document.querySelectorAll('[data-connection-handle]').length})`)
  // The four sides of a box on whole pixels: two rows of the same strength each.
  async function box([x, y, w, h], strength, message, { sides = 'tblr', at = .5 } = {}) {
    const row = [0, strength, strength, 0], px = Math.round(x + w * at), py = Math.round(y + h * at)
    for (const side of sides) near(await ({ t: () => across(px, y, 0, 1), b: () => across(px, y + h, 0, 1), l: () => across(x, py, 1, 0), r: () => across(x + w, py, 1, 0) })[side](), row, `${message} ${side}`)
  }
  async function blank(message) {
    results.states++
    near([await ink()], [0], `${message}：不该有线`, 0); equal((await dom()).box, 0, `${message}：不该有选择框`); equal((await dom()).handles, 0, `${message}：不该有手柄`)
  }
  async function shows(message, expected) { results.states++; equal(await dom(), expected, message) }
  const reset = async () => { await press('Escape'); await press('Escape'); await move(...BOARD); await evaluate("window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:0,y:0,z:1},{clearSelection:true});void 0"); await flush() }
  async function load(name, theme = 'light') {
    const url = new URL(contents.getURL()); url.search = `?gallery=outlines&outlinesCase=${name}&theme=${theme}&edgeScrolling=0&reduceMotion=1`
    await target.loadURL(url.href)
    for (const end = Date.now() + 15000; ;) { const value = await state(); if (value?.error) throw new Error(value.error); if (value?.ready) break; check(Date.now() < end, `${name} 未就绪`); await delay(20) }
    await evaluate("document.head.append(Object.assign(document.createElement('style'),{textContent:'body > :not(#canvas):not([data-outlines-keep]){visibility:hidden}'}));document.querySelector('#canvas').focus();void 0"); await reset()
  }
  async function shot(name) { await delay(60); const { data } = await contents.debugger.sendCommand('Page.captureScreenshot', { format: 'png' }); await writeFile(join(output, `${name}.png`), Buffer.from(data, 'base64')); results.shots.push(name); return (await import('electron')).nativeImage.createFromBuffer(Buffer.from(data, 'base64')) }
  // A screenshot's pixel, whatever scale the screen is on.
  const seen = (image, x, y) => { const { width } = image.getSize(), i = (Math.floor(y * width / VIEW.width) * width + Math.floor(x * width / VIEW.width)) * 4, bitmap = image.toBitmap(); return [bitmap[i + 2], bitmap[i + 1], bitmap[i]] }
  contents.debugger.attach('1.3')
  const painting = setInterval(() => contents.invalidate(), 30)
  try {
    await contents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }); await metrics(1)
    await contents.debugger.sendCommand('Performance.enable')
    const metric = async () => Object.fromEntries((await contents.debugger.sendCommand('Performance.getMetrics')).metrics.map(m => [m.name, m.value]))
    for (const theme of ['light', 'dark']) {
      await load('board', theme); await blank(`${theme} 什么都没选`)
      // The first line there ever was may come up while the board moves.
      const still = (await metric()).LayoutCount; await move(...RECT); results.layouts = (await metric()).LayoutCount - still; check(results.layouts === 0, `${theme} 第一次画线引起 ${results.layouts} 次排版`); equal((await state()).hoveredId, 'shape:rect', `${theme} 悬停`)
      await box([120, 120, 160, 100], LINE, `${theme} 悬停方框`)
      near(await alphas([[119, 119], [280, 119], [119, 220], [280, 220]]), Array(4).fill(CORNER), `${theme} 圆角`)
      near([await ink()], [(2 * (160 + 100)) * 1.5 - 0.1], `${theme} 悬停的总墨量`, 2)
      await shows(`${theme} 悬停没有选择框`, { box: 0, handles: 0, points: 0 })
      equal((await evaluate(`(()=>{${READ};const i=(119*image.width+200)*4;return [...image.data.slice(i,i+3)]})()`)).map((value, i) => Math.abs(value - BLUE[i]) <= 1), [true, true, true], `${theme} 蓝`)
      await move(...BOARD); await blank(`${theme} 移开`)
      await click(...RECT); await box([120, 120, 160, 100], LINE_AND_BOX, `${theme} 单选`); await shows(`${theme} 单选`, { box: 1, handles: 4, points: 0 })
      await move(...ELL); near([(await across(420, 120, 0, 1, 8)).reduce((a, b) => a + b)], [1.5 * 255], `${theme} 悬停另一个`, 4); await box([120, 120, 160, 100], LINE_AND_BOX, `${theme} 单选不变`)
      // Above the object, its border and its fill; under the handles.
      const picture = await shot(`outlines-${theme}`)
      for (const row of [119, 120]) { const [red, , blue] = seen(picture, 200, row); check(blue - red > 120, `${theme} 线压在对象上面 ${row}：${[red, blue]}`) }
      const [red, , blue] = seen(picture, 120, 120); check(Math.abs(blue - red) < 24, `${theme} 手柄压在线上面：${[red, blue]}`); results.pixels += 3
      await move(...BOARD); await press('a', ['meta']); check((await ink(335, 115, 505, 225)) > 300, `${theme} 全选后别的对象也有线`); await reset(); await click(...RECT); await move(...ELL)
      // Two: a line round each and a box round both, over the lines where they meet.
      await click(...ELL, { modifiers: 8 }); await move(...BOARD)
      await box([120, 120, 160, 100], LINE_AND_BOX, `${theme} 多选里的方框`, { sides: 'tbl' }); await box([120, 120, 160, 100], LINE, `${theme} 多选里的方框内侧`, { sides: 'r' })
      await box([120, 120, 380, 100], LINE, `${theme} 总框`, { sides: 'tb', at: .5 }); await shows(`${theme} 多选`, { box: 1, handles: 4, points: 0 })
      const two = await ink()
      await move(...RECT); near([await ink()], [two], `${theme} 悬停已选的不变`, 0)
      await move(...STAR); check(await ink(555, 110, 725, 230) > 300, `${theme} 悬停第三个`)
    }

    // States, in the order of the legacy table (selection-chrome.js).
    await load('board')
    await click(...RECT); const one = await ink()
    await down(...RECT); near([await ink()], [one], '按住对象', 0); await shows('按住对象', { box: 1, handles: 4, points: 0 })
    await drag([[203, 172], [230, 190]]); await blank('移动中'); equal((await state()).selectedIds, ['shape:rect'], '移动中选择还在')
    await up(230, 190); await box([150, 140, 160, 100], LINE_AND_BOX, '放下后'); equal((await state()).hoveredId, 'shape:rect', '放下后悬停的是手下的对象')
    await press('z', ['meta']); await delay(100); await box([120, 120, 160, 100], LINE_AND_BOX, '撤销后'); await move(...BOARD)
    await move(280, 220); await down(280, 220); near([await ink()], [one], '按住手柄', 0); await shows('按住手柄', { box: 1, handles: 0, points: 0 })
    await drag([[290, 230], [300, 240]]); await blank('缩放中'); await press('Escape'); await up(300, 240)
    await move(287, 227); await down(287, 227); await drag([[290, 240], [270, 280]]); await blank('旋转中'); await press('Escape'); await up(270, 280)
    await reset(); await move(60, 60); await down(60, 60); await drag([[70, 70], [150, 150]])
    equal((await state()).mode, 'marquee', '框选中'); equal((await state()).selectedIds, ['shape:rect'], '框到的对象'); near([await ink()], [one], '框选中仍有线和框', 0); await shows('框选中', { box: 1, handles: 0, points: 0 })
    await up(150, 150); await shows('框选后', { box: 1, handles: 4, points: 0 })

    // Whatever moves, what is under the resting pointer is what is hovered.
    await reset(); await move(...RECT); await wheel(...RECT, 0, 120); near([await ink()], [0], '画布滚走', 0); await wheel(...RECT, 0, -120); await box([120, 120, 160, 100], LINE, '画布滚回')
    await move(...RECT); await key('keyDown', 'Space'); await down(...RECT); await drag([[210, 180], [230, 200]]); await box([150, 150, 160, 100], LINE, '空格拖画布时跟着走'); await up(230, 200); await key('keyUp', 'Space')
    await camera(0, 0, 1); await move(...RECT); await key('keyDown', 'z'); await blank('按住 Z'); await key('keyUp', 'z'); await box([120, 120, 160, 100], LINE, '松开 Z')
    for (const [name, letter] of [['手形', 'h'], ['画笔', 'd']]) { await reset(); await click(...RECT); await press(letter); if ((await state()).toolId === 'select') continue; await blank(name); await move(...ELL); await blank(`${name}悬停`); equal((await state()).selectedIds, ['shape:rect'], `${name}选择还在`); await press('v'); check(await ink() > 900, `${name}回来`) }
    // Over some interface on the board nothing is hovered; the pointer is not on it.
    await reset(); await move(...RECT); check(await ink() > 0, '离开前')
    await evaluate("(()=>{const cover=document.createElement('div');cover.dataset.outlinesKeep='';cover.style.cssText='position:fixed;left:180px;top:150px;width:60px;height:40px;z-index:9999';document.body.append(cover)})()"); await move(205, 172); await blank('指针在界面上'); await evaluate("document.querySelector('[data-outlines-keep]').remove();void 0"); await move(206, 173); check(await ink() > 0, '回到画板')
    await mouse('mouseMoved', 1400, 900); await flush(); await reset(); await move(200, 570); await blank('锁定的对象');
    await contents.debugger.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true }); await contents.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ELL[0], y: ELL[1] }] }); await flush()
    equal((await state()).hoveredId, null, '手指不悬停'); await contents.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await contents.debugger.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: false }); await delay(50)

    // One arrow or line: its outline and its points, no box. Several: the box too.
    await reset(); await click(129, 290); equal((await state()).selectedIds, ['shape:arrow'], '选中箭头'); await move(...BOARD); results.states++
    equal((await dom()).points, 3, '箭头控制点'); equal((await dom()).handles, 0, '箭头没有四角手柄')
    const arrow = await ink(); near(await alphas([[200, 279], [200, 280]]), [0, 0], '箭头没有选择框'); check(arrow > 300 && arrow < 520, `箭头轮廓墨量 ${arrow}`)
    await click(420, 550, { modifiers: 8 }); await move(...BOARD); await shows('两条连线', { box: 1, handles: 4, points: 0 }); check(await ink() > arrow + 900, '两条连线有总框')
    await reset(); await click(420, 550); equal((await state()).selectedIds, ['shape:line'], '选中线条'); await move(...BOARD); near([await ink()], [Math.hypot(160, 60) * 1.5 + 1.5], '线条只有中线', 4)
    await move(340, 520); await down(340, 520); equal((await dom()).points, 3, '按住端点'); await drag([[345, 525], [360, 540]]); near([await ink()], [0], '拖端点', 0); equal((await dom()).points, 0, '拖端点不画控制点'); await press('Escape'); await up(360, 540)

    // Typing: the outline of what is being typed into. A text object has none.
    await reset(); await click(...RECT); await press('Enter'); for (const end = Date.now() + 3000; !(await state()).textEditing; await delay(20)) check(Date.now() < end, '没有进入文字编辑')
    await move(...BOARD); await box([120, 120, 160, 100], LINE, '编辑文字'); await shows('编辑文字', { box: 0, handles: 0, points: 0 }); await move(...STAR); check(await ink(555, 110, 725, 230) > 300, '编辑文字时悬停别的'); await press('Escape'); await delay(80)
    await reset(); await click(650, 510); equal((await state()).selectedIds, ['shape:text'], '选中文字'); await press('Enter'); for (const end = Date.now() + 3000; !(await state()).textEditing; await delay(20)) check(Date.now() < end, '没有编辑文字对象')
    await move(...BOARD); await blank('编辑文字对象'); await press('Escape'); await delay(80)
    await reset(); await click(129, 290); await press('Enter'); for (const end = Date.now() + 3000; !(await state()).textEditing; await delay(20)) check(Date.now() < end, '没有编辑箭头文字')
    await move(...BOARD); const label = await ink(); check(label > 150 && label < 320, `编辑箭头只画文字框，墨量 ${label}`); near(await alphas([[125, 292]]), [0], '编辑箭头时没有箭身', 0); await press('Escape'); await delay(80)

    // Cropping has its own frame, as thin as the others, and nothing else.
    await reset(); await click(700, 360); await press('Enter'); for (const end = Date.now() + 3000; !(await state()).croppingId; await delay(20)) check(Date.now() < end, '没有进入裁剪')
    await move(...BOARD); near([await ink()], [0], '裁剪时没有轮廓', 0); await shot('outlines-crop')
    equal(await evaluate("[...document.querySelectorAll('[data-overlay-kind=crop] [data-overlay-stroke]')].map(e=>{const r=e.getBoundingClientRect();return Math.min(r.width,r.height)})"), [1.5, 1.5, 1.5, 1.5], '裁剪框线宽'); await press('Escape'); await delay(50)

    // A turned object, and lines between pixels.
    await reset(); await move(905, 230); equal((await state()).hoveredId, 'shape:tilt', '转过的对象'); near([await ink(700, 100, 1120, 400)], [2 * (160 + 100) * 1.5], '转过的轮廓', 4)
    await camera(.5, .5, 1); await move(201, 171); near(await across(200, 120, 0, 1, 6), [0, 0, 64, 255, 64, 0], '半个像素处不取整', 2)
    for (const z of [.05, .1, .25, .5, 1, 2, 4, 8]) {
      await camera(400 / z - 120, 300 / z - 120, z); await move(Math.round(400 + 60 * z), Math.round(300 + 50 * z)); equal((await state()).hoveredId, 'shape:rect', `缩放 ${z} 悬停`)
      const x = Math.min(1200, Math.round(400 + 80 * z)), line = await across(x, 300, 0, 1, 8); near([line[3], line[4]], [LINE, LINE], `缩放 ${z} 线宽`); results.zooms.push([z, line.slice(2, 6)])
    }

    // Two screen pixels per unit: three pixels of line, of which two are whole.
    await metrics(2); await load('board'); await move(...RECT); const canvas = "(()=>{const c=document.querySelector('[data-canvas-outlines]');return [c.width,c.height,c.clientWidth,c.clientHeight]})()"; near(await alphas([[400, 237], [400, 238], [400, 239], [400, 240], [400, 241], [400, 242]]), [0, 128, 255, 255, 128, 0], '两倍屏', 1); equal(await evaluate("(()=>{const c=document.querySelector('[data-canvas-outlines]');return [c.width,c.height,c.style.width]})()"), [2560, 1600, '1280px'], '两倍屏画布'); await shot('outlines-dpr2'); await metrics(1); await flush()
    for (const [scale, width, height] of [[1, 1280, 800], [2, 2560, 1600]]) { await metrics(scale); await delay(80); await move(...RECT); equal(await evaluate(canvas), [width, height, 1280, 800], `换到 ${scale} 倍屏`) }
    await evaluate("document.querySelector('#canvas').style.cssText='width:901px;height:500px';void 0"); await delay(80); await flush(); equal(await evaluate(canvas), [1802, 1000, 901, 500], '画板变小'); check(await evaluate(`(()=>{${READ};return at(400,239)})()`) > 0, '改了大小仍画着'); await metrics(1)

    // Objects that touch share one line, hovered or selected.
    await load('edges'); await press('a', ['meta']); await move(...BOARD); near(await across(260, 150, 1, 0), [0, LINE, LINE, 0], '共用的边只画一遍'); await reset(); await click(180, 150); await move(340, 150); near(await across(260, 160, 1, 0), [0, LINE_AND_BOX, LINE_AND_BOX, 0], '悬停相邻的对象，共用的边不加重')

    // Groups: dashes instead of a box, and one box round several.
    await load('groups'); await move(180, 150); equal((await state()).hoveredId, 'shape:g', '悬停编组')
    const dashes = async row => { const line = await alphas(Array.from({ length: 372 }, (_, i) => [104 + i, row])); return [line.filter((value, i) => value > 96 && !(line[i - 1] > 96)).length, line.reduce((a, b) => a + b) / 47] }
    // 380 px: 47 dashes, one every 8.085 px; legacy has 909–913 of ink to a dash.
    for (const label of ['悬停编组', '选中编组']) { const [count, amount] = await dashes(99); check(count === 46 || count === 47, `${label}每边虚线 ${count} 段`); check(Math.abs(amount * 380 / 372 - 911) < 12, `${label}每段墨量 ${amount}`); const corners = await alphas([[99, 99], [480, 99], [99, 200], [480, 200]]); results.pixels += 4; check(corners.every(value => value >= 60), `${label}的四个角都连着：${corners}`); if (label === '悬停编组') { await click(180, 150); await move(...BOARD); await shows('单选编组', { box: 1, handles: 4, points: 0 }) } }
    near(await alphas([[260, 150]]), [0], '编组里的对象没有各自的线', 0)
    await click(180, 450, { modifiers: 8 }); await move(...BOARD); near(await across(100, 320, 1, 0), [0, LINE, LINE, 0], '编组和别的对象有总框'); await shot('outlines-groups')

    // A bound arrow follows its target in the same step as the arrow itself.
    await load('bound'); await press('a', ['meta']); await press('Right'); await press('Right'); await move(...BOARD); await delay(150)
    const pixels = () => evaluate(`(()=>{${READ};let hash=0;for(let i=3;i<image.data.length;i+=4)hash=(Math.imul(hash,31)+image.data[i])|0;return hash})()`)
    const moved = await pixels(); await press('Escape'); await press('a', ['meta']); equal(await pixels(), moved, '挪动后箭头的轮廓是新的'); await press('Escape'); await reset()
    await move(340, 214); equal((await state()).hoveredId, 'shape:link', '悬停箭头'); const before = await pixels(); await click(580, 310); await press('Down', ['shift']); await delay(150); for (const y of [214, 217, 220, 223]) { await move(340, y); if ((await state()).hoveredId === 'shape:link') break }
    equal((await state()).hoveredId, 'shape:link', '目标移动后仍能悬停箭头'); check(await pixels() !== before, '箭头轮廓没有跟着目标走')
    // Only the arrow is selected and only its target moves.
    await reset(); await click(580, 310); await press('Right', ['shift']); await delay(80); await click(340, 214); for (const y of [214, 217, 220, 223, 226]) { if ((await state()).selectedIds[0] === 'shape:link') break; await click(340, y) }
    equal((await state()).selectedIds, ['shape:link'], '选中箭头'); await move(...BOARD); const held = await pixels(); await press('z', ['meta']); await delay(150); equal((await state()).selectedIds, ['shape:link'], '撤销后仍选中箭头')
    const followed = await pixels(); check(followed !== held, '撤销目标的移动，箭头轮廓没有跟着走'); await reset()
    // The only connection, back under a resting pointer: drawn and followed at once.
    await move(340, 214); await click(340, 214); equal((await state()).selectedIds, ['shape:link'], '再选中箭头'); const drawn = await ink(); await press('Backspace'); await delay(80); near([await ink()], [0], '删掉箭头', 0)
    await press('z', ['meta']); await delay(150); equal((await state()).hoveredId, 'shape:link', '撤销删除后悬停的是它'); check(Math.abs(await ink() - drawn) < 2, '撤销删除后箭头有轮廓')

    // Moving the board: in the same frame, without a layout, without reading the board.
    await load('board'); await click(...RECT); await click(...ELL, { modifiers: 8 }); await move(...STAR)
    const trailing = await evaluate(`(async()=>{const worst=[],canvas=document.querySelector('[data-canvas-outlines]'),copy=Object.assign(document.createElement('canvas'),{width:1,height:4}).getContext('2d',{willReadFrequently:true});for(let i=0;i<20;i++){const x=-i*3,y=i*2;window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x,y,z:1});await new Promise(requestAnimationFrame);const t=new DOMMatrix(getComputedStyle(document.querySelector('[data-renderer-world]')).transform),row=(copy.clearRect(0,0,1,4),copy.drawImage(canvas,200+x,118+y,1,4,0,0,1,4),copy.getImageData(0,0,1,4).data);worst.push([t.e-x,t.f-y,row[3],row[7],row[11],row[15]])}return worst})()`)
    for (const row of trailing) near(row, [0, 0, 0, LINE_AND_BOX, LINE_AND_BOX, 0], '线和画面同一帧', 2)
    const started = await metric(), reads = (await state()).snapshotReads
    await evaluate(`(async()=>{for(let i=0;i<60;i++){window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:i,y:-i,z:1+i/60});await new Promise(requestAnimationFrame)}})()`)
    results.layouts = (await metric()).LayoutCount - started.LayoutCount; check(results.layouts <= 3, `移动画布引起 ${results.layouts} 次排版`); equal((await state()).snapshotReads, reads, '移动画布不读完整画板')
    // Put away for good when the board is.
    return results
  } finally { clearInterval(painting); await contents.debugger.sendCommand('Emulation.clearDeviceMetricsOverride').catch(() => {}); contents.debugger.detach() }
}
