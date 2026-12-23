import { setTimeout as delay } from 'node:timers/promises'

const check = (condition, message) => { if (!condition) throw new Error(message) }

// Zooming with the wheel and panning with the middle button over a still board lays nothing of it out
// again, with a shape selected or not. WebKit records one pass for a change of a transform and for the
// pointer's events, a few milliseconds each on the 5000 board, and how many it records varies with
// timing (#718). So: none while the board rests, no shape is written to, and a pass costs on average
// less than a third of laying the board out again (measured in the same window, so a busy machine
// slows both). The two are timed one after the other, though, and a machine busy in the first and not
// in the second makes a pass look dear (#824): over the line, both are measured again. A board that
// is laid out again costs about as much as laying it out every time.
const watchShapes = `(() => {
  const written = []
  const observer = new MutationObserver(records => records.forEach(record => {
    const element = record.target.nodeType === 1 ? record.target : record.target.parentElement
    const shape = element?.closest('[data-shape-id]')
    if (shape) written.push([shape.dataset.shapeId, element.tagName, record.type, record.attributeName])
  }))
  observer.observe(document.body, { subtree: true, attributes: true, childList: true, characterData: true })
  window.__hicanvasShapeWrites = () => { observer.disconnect(); delete window.__hicanvasShapeWrites; return written.slice(0, 8) }
})()`

// The board's world taken out and put back: everything in it is laid out again.
const layOutBoard = `new Promise(done => {
  const world = document.querySelector('[data-renderer-world]'), display = world.style.display
  world.style.display = 'none'; document.body.offsetHeight
  world.style.display = display; document.body.offsetHeight
  requestAnimationFrame(() => setTimeout(done, 0))
})`

// Waits until the board rests: `layouts` says how many times it has been laid out so far. On a busy
// machine what came before may still be finishing after 300 ms (#810); then a whole second without a
// layout is asked for. A board that goes on laying itself out never has one, and fails.
export async function boardAtRest(layouts, { limit = 5000, wait = delay, now = Date.now } = {}) {
  const from = now()
  for (let count = await layouts(), rest = 300; ; rest = 1000) {
    await wait(rest)
    const next = await layouts()
    if (next === count) return
    check(now() - from < limit, `画板静止时仍在排版：等了 ${now() - from} 毫秒，没有一秒是安静的`)
    count = next
  }
}

// What `go` measured, once a pass is cheap beside laying the board out; fails if it is in none of `goes`.
export async function cheapPass(go, goes = 3) {
  const seen = []
  while (seen.length < goes) {
    const times = await go()
    if (times.boardLayoutMs > 0 && times.passMs < times.boardLayoutMs / 3) return times
    seen.push(`单次 ${times.passMs.toFixed(1)} 毫秒，整板重排 ${times.boardLayoutMs.toFixed(1)} 毫秒`)
  }
  check(false, `相机平移缩放把画板重排了，量了 ${goes} 轮都是：${seen.join('；')}`)
}

// Holds what `steps` does to the camera to the rule above, doing it again if it must; says what it saw. `window.webContents` has
// its debugger attached and Performance enabled.
export async function holdCameraLayouts(window, steps) {
  const contents = window.webContents, evaluate = code => contents.executeJavaScript(code)
  const read = async () => (await contents.debugger.sendCommand('Performance.getMetrics')).metrics
  const metrics = async () => Object.fromEntries((await read()).map(({ name, value }) => [name, value]))
  return cheapPass(async () => {
    await boardAtRest(async () => (await metrics()).LayoutCount)
    await evaluate(watchShapes)
    const before = await metrics()
    await steps()
    const after = await metrics(), layouts = after.LayoutCount - before.LayoutCount
    const written = await evaluate('window.__hicanvasShapeWrites()')
    check(written.length === 0, `相机平移缩放改写了画板元素：${JSON.stringify(written)}`)
    const start = await metrics()
    await evaluate(layOutBoard)
    const boardLayoutMs = ((await metrics()).LayoutDuration - start.LayoutDuration) * 1000
    const passMs = (after.LayoutDuration - before.LayoutDuration) * 1000 / Math.max(1, layouts)
    return { cameraLayouts: layouts, passMs, boardLayoutMs }
  })
}

export async function cameraLayoutProbe(window, selected = false) {
  const contents = window.webContents
  const evaluate = code => contents.executeJavaScript(code)
  const frames = () => evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  const camera = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__.getCamera()')
  await evaluate('window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:100,y:100,z:1});void 0')
  await delay(300) // The outline of labels follows once the zoom has rested.
  const x = selected ? 140 : 50, y = selected ? 140 : 50
  for (const type of ['mouseDown', 'mouseUp']) contents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 })
  const end = Date.now() + 30000
  while ((await evaluate('window.__HICANVAS_RENDERER_PREVIEW__.getState().selectedIds.length')) !== Number(selected)) {
    check(Date.now() < end, '布局回归检查没有按预期选中')
    await delay(20)
  }
  contents.debugger.attach('1.3')
  try {
    await contents.debugger.sendCommand('Performance.enable')
    await frames()
    const seen = await holdCameraLayouts(window, async () => {
      let zoom = (await camera()).z
      for (const deltaY of [-3, 3, -3, 3]) {
        contents.sendInputEvent({ type: 'mouseWheel', x: 640, y: 400, deltaX: 0, deltaY, modifiers: ['control'], canScroll: true })
        await frames()
        const next = (await camera()).z
        check(next !== zoom, '布局回归检查的真实滚轮没有改变缩放')
        zoom = next
      }
      const pan = await camera()
      contents.sendInputEvent({ type: 'mouseMove', x: 640, y: 400 })
      contents.sendInputEvent({ type: 'mouseDown', x: 640, y: 400, button: 'middle', clickCount: 1 })
      contents.sendInputEvent({ type: 'mouseMove', x: 680, y: 430, button: 'middle', modifiers: ['middleButtonDown'] })
      contents.sendInputEvent({ type: 'mouseUp', x: 680, y: 430, button: 'middle', clickCount: 1 })
      await frames()
      const moved = await camera()
      check(moved.x !== pan.x && moved.y !== pan.y, '布局回归检查的真实中键没有改变平移')
    })
    return { selected, ...seen }
  } finally { contents.debugger.detach() }
}
