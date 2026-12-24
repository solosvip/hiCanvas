import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// Native input on the board of outlines, and its canvas of lines and handles read
// back. Every number the checks compare with is a pixel of the legacy overlay
// canvas (colour and alpha of 255), not one of ours, but where the system's drawing
// in WebKit on a Mac, where they run (#622), draws otherwise: those are its pixels,
// read 2026-12-16 (the user took its drawing that day, #623). SHARED is one of them:
// lines that lie on each other in one path add up there, so the edge two touching
// objects share is full where one line is LINE.
// The cloud's Linux machines draw this canvas with the processor (#918), and a few pixels come out otherwise: round and
// slanting edges are a little softer or harder, and lines that lie on each other in one path add nothing there. Where that
// changes a reading, here() gives Linux's own, and outlines-on-linux.json the pixels of a row, under its name: read
// 2026-12-23, only those outside the row's tolerance. After a merge the same checks run on a Mac too.
const linux = process.platform === 'linux'
export const here = (onMac, onLinux) => linux ? onLinux : onMac
export const LINE = 191, LINE_AND_BOX = 239, SHARED = here(255, LINE)
const ownRows = linux ? JSON.parse(readFileSync(new URL('./outlines-on-linux.json', import.meta.url), 'utf8')) : {}

// 'offset:red,green,blue,alpha', a run of alike ones as 'first-last': pixel → colour.
export function rowPixels(words = '', into = new Map()) {
  for (const run of words.split(' ').filter(Boolean)) {
    const [where, value] = run.split(':'), [first, last = first] = where.split('-').map(Number)
    for (let i = first; i <= last; i++) into.set(i, value.split(',').map(Number))
  }
  return into
}
export const VIEW = { width: 1280, height: 800 }, BOARD = [60, 700]

// The first corner of what is selected, off the canvas it is painted on: the colour
// inside, how much of the pixel left of it is the line's blue (none if that is any
// other colour), and how far the line reaches outwards.
export async function selectionCorner(evaluate) {
  const corner = await evaluate(`(()=>{const {overlays,camera}=window.__HICANVAS_RENDERER_PREVIEW__.getState(),{bounds}=overlays.find(item=>item.kind==='selection'),canvas=document.querySelector('[data-canvas-outlines]'),ratio=devicePixelRatio,copy=Object.assign(document.createElement('canvas'),{width:16*ratio,height:1}).getContext('2d'),x=Math.round((bounds.x+camera.x)*camera.z*ratio),y=Math.round((bounds.y+camera.y)*camera.z*ratio);copy.drawImage(canvas,8*ratio-x,-y);const at=dx=>[...copy.getImageData((8+dx)*ratio,0,1,1).data];return{visible:getComputedStyle(canvas).visibility,fill:at(0).slice(0,3),line:at(-4).slice(0,3),reach:[-5,-6].map(dx=>at(dx)[3]),box:{x:(bounds.x+camera.x)*camera.z,y:(bounds.y+camera.y)*camera.z,w:bounds.w*camera.z,h:bounds.h*camera.z}}})()`)
  const { fill, line } = corner, blue = [49, 130, 237], share = (line[0] - fill[0]) / (blue[0] - fill[0])
  return { ...corner, share: line.every((value, i) => Math.abs(value - (fill[i] + (blue[i] - fill[i]) * share)) <= 3) ? share : 0 }
}

export function createOutlinesProbe(target, output) {
  const contents = target.webContents, evaluate = code => contents.executeJavaScript(code), results = { states: 0, pixels: 0, shots: [] }
  const flush = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__?.getState()')
  const check = (value, message) => { if (!value) throw new Error(message) }
  const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), `${message}：应为 ${JSON.stringify(expected)}，实为 ${JSON.stringify(actual)}`)
  const near = (actual, expected, message, tolerance = 1) => { results.pixels += actual.length; check(actual.length === expected.length && actual.every((value, i) => Math.abs(value - expected[i]) <= tolerance), `${message}：应为 ${expected}，实为 ${actual}`) }
  const metrics = (scale = 1) => contents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { ...VIEW, deviceScaleFactor: scale, mobile: false })
  const mouse = (type, x, y, extra) => contents.debugger.sendCommand('Input.dispatchMouseEvent', { type, x, y, ...(type !== 'mouseMoved' && { button: 'left', clickCount: 1 }), ...extra })
  const move = async (x, y, extra) => { await mouse('mouseMoved', x, y, extra); await flush() }
  const down = async (x, y, extra) => { await mouse('mousePressed', x, y, { buttons: 1, ...extra }); await flush() }
  const up = async (x, y, extra) => { await mouse('mouseReleased', x, y, extra); await flush() }
  const click = async (x, y, extra) => { await move(x, y, extra); await down(x, y, extra); await up(x, y, extra) }
  const double = async (x, y) => { await contents.doubleClick(x, y); await flush() }
  const drag = async points => { for (const [x, y] of points) await move(x, y, { button: 'left', buttons: 1 }) }
  const key = async (type, keyCode, modifiers = []) => { contents.sendInputEvent({ type, keyCode, modifiers }); await delay(20); await flush() }
  const press = async (keyCode, modifiers) => { await key('keyDown', keyCode, modifiers); await key('keyUp', keyCode, modifiers) }
  const wheel = async (x, y, dx, dy, modifiers = 0) => { await mouse('mouseWheel', x, y, { deltaX: dx, deltaY: dy, button: 'none', clickCount: 0, modifiers }); await delay(60); await flush() }
  const camera = async (x, y, z) => { await evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:${x},y:${y},z:${z}});void 0`); await flush() }
  // What is on the canvas of the outlines, apart from everything under it. Read
  // from a copy: a canvas that is read itself is rasterised differently from then
  // on (a corner 163 instead of 202), and nobody sees that one.
  const READ = `const canvas=document.querySelector('[data-canvas-outlines]'),shown=getComputedStyle(canvas).visibility==='visible',copy=shown?Object.assign(document.createElement('canvas'),{width:canvas.width,height:canvas.height}).getContext('2d',{willReadFrequently:true}):null,image=copy?(copy.drawImage(canvas,0,0),copy.getImageData(0,0,canvas.width,canvas.height)):null,at=(x,y)=>image?image.data[(y*image.width+x)*4+3]:0`
  // Of a few pixels, only the part they lie in is copied: whole, at four pixels to the CSS pixel, it is 65 MB each time.
  const alphas = points => evaluate(`(() => {
    const points = ${JSON.stringify(points)}, canvas = document.querySelector('[data-canvas-outlines]')
    if (getComputedStyle(canvas).visibility !== 'visible') return points.map(() => 0)
    const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)], left = Math.min(...xs), top = Math.min(...ys)
    const width = Math.max(...xs) - left + 1, height = Math.max(...ys) - top + 1
    const copy = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true })
    copy.drawImage(canvas, -left, -top)
    const { data } = copy.getImageData(0, 0, width, height)
    return points.map(([x, y]) => data[((y - top) * width + x - left) * 4 + 3])
  })()`)
  const ink = (x0 = 0, y0 = 0, x1 = VIEW.width, y1 = VIEW.height) => evaluate(`(()=>{${READ};let sum=0;if(image)for(let y=${y0};y<${y1};y++)for(let x=${x0};x<${x1};x++)sum+=at(x,y);return sum/255})()`)
  // Colours too: 'offset:red,green,blue,alpha', a run of alike ones as 'first-last',
  // empty ones left out. The readings were taken in the same words.
  const colors = (x, y, dx, dy, n) => evaluate(`(()=>{const canvas=document.querySelector('[data-canvas-outlines]'),out=[];if(getComputedStyle(canvas).visibility!=='visible')return Array(${n}).fill([0,0,0,0]);const w=${dx * (n - 1) + 1},h=${dy * (n - 1) + 1},copy=Object.assign(document.createElement('canvas'),{width:w,height:h}).getContext('2d',{willReadFrequently:true});copy.drawImage(canvas,${-x},${-y});const data=copy.getImageData(0,0,w,h).data;for(let i=0;i<${n};i++)out.push([...data.slice((${dy}*i*w+${dx}*i)*4,(${dy}*i*w+${dx}*i)*4+4)]);return out})()`)
  // The same for strength alone, as '0*22 38 41*3': at more pixels to the CSS pixel.
  async function strengths(x, y, dx, dy, expected, message, tolerance = 3) {
    const wanted = expected.split(' ').flatMap(run => { const [value, count = 1] = run.split('*').map(Number); return Array(count).fill(value) }), actual = (await colors(x, y, dx, dy, wanted.length)).map(value => value[3])
    results.pixels += wanted.length
    const wrong = actual.findIndex((value, i) => Math.abs(value - wanted[i]) > tolerance)
    check(wrong < 0, `${message} 第 ${wrong} 个像素：应为 ${wanted[wrong]}，实为 ${actual[wrong]}（${actual}）`)
  }
  // Reading a canvas once has it painted without the GPU from then on, so most of
  // the legacy's round edges have a softness of their own: those pixels are 'soft'.
  async function row(x, y, dx, dy, expected, message, { tolerance = 2, soft = [] } = {}) {
    const wanted = rowPixels(ownRows[message], rowPixels(expected))
    const length = Math.max(...wanted.keys()) + 1, actual = await colors(x, y, dx, dy, length)
    results.pixels += length
    actual.forEach((value, i) => {
      const want = wanted.get(i) || [0, 0, 0, 0], within = soft.includes(i) ? 26 : tolerance, off = want[3] ? [0, 1, 2].some(c => Math.abs(value[c] - want[c]) > within * 255 / Math.max(want[3], 32)) : false
      check(!off && Math.abs(value[3] - want[3]) <= within, `${message} 第 ${i} 个像素：应为 ${want}，实为 ${value}`)
    })
  }
  const across = async (x, y, dx, dy, n = 4) => (await alphas(Array.from({ length: n }, (_, i) => [x + dx * (i - n / 2), y + dy * (i - n / 2)])))
  // The handles are on that canvas too: what it was told to draw.
  const drawn = async () => {
    const { overlays } = await state(), selection = overlays.filter(item => item.kind === 'selection'), points = overlays.filter(item => ['connection', 'note'].includes(item.kind)), seen = handles => handles.filter(handle => !handle.hidden).length
    return { box: selection.length, handles: seen(selection.flatMap(item => item.handles.filter(handle => handle.corner && handle.kind === 'resize'))), points: seen(points.flatMap(item => item.handles)) }
  }
  // The four sides of a box on whole pixels: two rows of the same strength each.
  async function box([x, y, w, h], strength, message, { sides = 'tblr', at = .5 } = {}) {
    const row = [0, strength, strength, 0], px = Math.round(x + w * at), py = Math.round(y + h * at)
    for (const side of sides) near(await ({ t: () => across(px, y, 0, 1), b: () => across(px, y + h, 0, 1), l: () => across(x, py, 1, 0), r: () => across(x + w, py, 1, 0) })[side](), row, `${message} ${side}`)
  }
  async function blank(message) {
    results.states++
    near([await ink()], [0], `${message}：不该有线`, 0); equal((await drawn()).box, 0, `${message}：不该有选择框`); equal((await drawn()).handles, 0, `${message}：不该有手柄`)
  }
  async function shows(message, expected) { results.states++; equal(await drawn(), expected, message) }
  const reset = async () => { await press('Escape'); await press('Escape'); await move(...BOARD); await evaluate("window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:0,y:0,z:1},{clearSelection:true});void 0"); await flush() }
  async function load(name, theme = 'light') {
    const url = new URL(contents.getURL()); url.search = `?gallery=outlines&outlinesCase=${name}&theme=${theme}&edgeScrolling=0&reduceMotion=1`
    await target.loadURL(url.href)
    for (const end = Date.now() + 15000; ;) { const value = await state(); if (value?.error) throw new Error(value.error); if (value?.ready) break; check(Date.now() < end, `${name} 未就绪`); await delay(20) }
    await evaluate("document.head.append(Object.assign(document.createElement('style'),{textContent:'body > :not(#canvas):not([data-outlines-keep]){visibility:hidden}'}));document.querySelector('#canvas').focus();void 0"); await reset()
  }
  async function shot(name) {
    await delay(60)
    const image = await contents.capturePage()
    await writeFile(join(output, `${name}.png`), image.toPNG()); results.shots.push(name)
    return image
  }
  // A screenshot's pixel, whatever scale the screen is on.
  const seen = (image, x, y) => { const { width } = image.getSize(), i = (Math.floor(y * width / VIEW.width) * width + Math.floor(x * width / VIEW.width)) * 4, bitmap = image.toBitmap(); return [bitmap[i + 2], bitmap[i + 1], bitmap[i]] }
  const touch = async (type, points) => { await contents.debugger.sendCommand('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) }); await flush() }
  // A finger that only touches; what it does next is not a second tap.
  const tap = async (x, y) => { await touch('touchStart', [[x, y]]); await touch('touchEnd', []); await delay(320); await flush() }
  async function attached(work) {
    contents.debugger.attach('1.3')
    try {
      await contents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }); await metrics(1)
      await contents.debugger.sendCommand('Performance.enable')
      return await work()
    } finally {
      await contents.debugger.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => {})
      await contents.debugger.sendCommand('Emulation.clearDeviceMetricsOverride').catch(() => {}); contents.debugger.detach()
    }
  }
  const fingers = enabled => contents.debugger.sendCommand('Emulation.setTouchEmulationEnabled', { enabled })
  return {
    contents, evaluate, results, READ, flush, state, check, equal, near, metrics, mouse, move, down, up, click, double, drag, key, press, wheel, camera,
    alphas, ink, row, strengths, across, drawn, box, blank, shows, reset, load, shot, seen, touch, tap, fingers, attached,
  }
}
