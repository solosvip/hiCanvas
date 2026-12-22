import { setTimeout as delay } from 'node:timers/promises'

const check = (condition, message) => { if (!condition) throw new Error(message) }

// Zooming with the wheel and panning with the middle button over a still board lays nothing out again,
// with a shape selected or not. Both engines' windows: WebKit's counts come from its timeline (#622).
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
    const read = async () => (await contents.debugger.sendCommand('Performance.getMetrics')).metrics
    const metrics = async () => Object.fromEntries((await read()).map(({ name, value }) => [name, value]))
    await frames()
    const before = await metrics()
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
    const after = await metrics(), layouts = after.LayoutCount - before.LayoutCount
    if (layouts && window.playwright) {
      const { timelineDuring } = await import('../webkit-inspect.mjs')
      const seen = []
      const one = async (name, work) => {
        const records = await timelineDuring(window.playwright, work)
        const kept = records.filter(record => /Layout/.test(record.type))
        seen.push([name, kept.map(record => [record.type, record.data?.root, record.stackTrace])])
      }
      await one('idle', async () => { await frames(); await delay(300) })
      for (const deltaY of [-3, 3]) {
        await one(`wheel ${deltaY}`, async () => {
          contents.sendInputEvent({ type: 'mouseWheel', x: 640, y: 400, deltaX: 0, deltaY, modifiers: ['control'], canScroll: true })
          await frames(); await delay(400)
        })
      }
      await one('pan', async () => {
        contents.sendInputEvent({ type: 'mouseDown', x: 640, y: 400, button: 'middle', clickCount: 1 })
        contents.sendInputEvent({ type: 'mouseMove', x: 680, y: 430, button: 'middle', modifiers: ['middleButtonDown'] })
        contents.sendInputEvent({ type: 'mouseUp', x: 680, y: 430, button: 'middle', clickCount: 1 })
        await frames()
      })
      console.error('LAYOUTS', layouts, JSON.stringify(seen).slice(0, 6000))
    }
    check(layouts === 0, `相机平移缩放触发了 ${layouts} 次布局；静态内容不应逐帧重排`)
    return { selected, cameraLayouts: layouts }
  } finally { contents.debugger.detach() }
}
