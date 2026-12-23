import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const check = (value, message) => { if (!value) throw new Error(message) }
// Native input only; the observation API reads state and resets the camera. Each stage from a board of its own (#883).
export async function selectionSemanticsSmoke(target, output, stage) {
  const evaluate = code => target.webContents.executeJavaScript(code)
  const state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__.getState()')
  const rows = [], remember = async name => { const value = await state(); rows.push({ name, ...value }); return value }
  async function selected(ids) {
    for (let i = 0; i < 100; i++) {
      const s = await state()
      if (JSON.stringify([...s.selectedIds].sort()) === JSON.stringify([...ids].sort())) return s
      await delay(20)
    }
    throw new Error(`选择未到达 ${ids.join(',')}：${JSON.stringify(await state())}`)
  }
  let held = false
  const mouse = async (type, x, y, modifiers = [], clickCount = 1) => {
    if (type === 'mouseDown') held = true
    if (type === 'mouseUp') held = false
    target.webContents.sendInputEvent({ type, x, y, button: 'left', clickCount, modifiers: [...modifiers, ...(held && type === 'mouseMove' ? ['leftButtonDown'] : [])] }); await delay(40)
  }
  const click = async (x, y, modifiers = [], count = 1) => { await mouse('mouseMove', x, y, modifiers, count); await mouse('mouseDown', x, y, modifiers, count); await mouse('mouseUp', x, y, modifiers, count) }
  const key = async (keyCode, modifiers = [], type) => {
    for (const event of type ? [type] : ['keyDown', 'keyUp']) { target.webContents.sendInputEvent({ type: event, keyCode, modifiers }); await delay(30) }
  }
  const action = async name => { const p = await evaluate(`(() => { const r=document.querySelector('[data-action="${name}"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2} })()`); await click(Math.round(p.x), Math.round(p.y)) }
  const camera = async value => { await evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.resetCamera(${JSON.stringify(value)});void 0`); await delay(50) }
  const brush = async (a, b, mods = []) => { await mouse('mouseDown', ...a, mods); await mouse('mouseMove', ...b, mods); await mouse('mouseUp', ...b, mods) }
  const load = async () => {
    const url = new URL(target.webContents.getURL())
    url.search = '?gallery=selection-semantics'
    await target.loadURL(url.href)
    for (const end = Date.now() + 15000; ; await delay(20)) {
      const value = await evaluate('window.__HICANVAS_RENDERER_PREVIEW__?.getState()')
      if (value?.error) throw new Error(value.error)
      if (value?.ready) break
      check(Date.now() < end, '选择规则的画板没有就绪')
    }
    held = false
    await camera({ x: 0, y: 0, z: 1 }); await click(120, 120)
    return selected(['shape:a'])
  }
  // A press held until it counts as a drag. The frames a busy machine is late with count for less than they took (#909).
  const heldLong = async () => {
    for (const end = Date.now() + 5000; ; await delay(20)) {
      const now = await state()
      if (now.mode === 'dragging') return now
      check(Date.now() < end, `按住半秒没开始拖：${now.mode}`)
    }
  }
  // Selecting alone, or a drag given up, neither saves anything nor reads the whole board.
  const untouched = async initial => {
    const { revision, snapshotReads } = await state()
    check(revision === initial.revision && snapshotReads === initial.snapshotReads, '纯选择或取消拖动保存了事务／查询整份快照')
  }
  const strokes = []
  try {
    if (stage('框选、反选和涂抹')) {
      const initial = await load()
      await click(320, 120, ['shift'])
      await brush([50, 50], [200, 200], ['shift'])
      await selected(['shape:a', 'shape:b'])
      await click(120, 120, ['shift'])
      await selected(['shape:b'])
      await key('Escape')
      await selected([])
      await mouse('mouseDown', 50, 50)
      await mouse('mouseMove', 120, 120)
      await selected(['shape:a'])
      await key('Control', ['control'], 'keyDown')
      await selected([])
      await key('Control', [], 'keyUp')
      await selected(['shape:a'])
      await mouse('mouseUp', 120, 120)
      await remember('intersection-control-inversion')
      await action('wrap-mode')
      await brush([50, 50], [120, 120])
      await selected([])
      await action('wrap-mode')
      await mouse('mouseDown', 50, 130, ['alt'])
      await mouse('mouseMove', 450, 130, ['alt'])
      await selected(['shape:a', 'shape:b'])
      const trail = await remember('scribble-held')
      check(trail.overlays.some(item => item.kind === 'scribble'), '涂抹轨迹没有交给渲染层')
      await writeFile(join(output, 'scribble-selection.png'), (await target.webContents.capturePage()).toPNG())
      await delay(180)
      const faded = await state(), descriptor = faded.overlays.find(item => item.kind === 'scribble')
      check(descriptor?.points.length === 1 && !faded.needsFrame, '涂抹尾迹没有收成静止圆点并停止帧调度')
      await mouse('mouseUp', 450, 130, ['alt'])
      await key('Escape')
      await selected([])
      await untouched(initial)
    }
    if (stage('编组和键盘')) {
      const initial = await load()
      await click(620, 320)
      await selected(['shape:outer'])
      await key('Return')
      let group = await selected(['shape:e', 'shape:f', 'shape:inner'])
      check(group.focusedGroupId === 'shape:outer', 'Enter 没进入组')
      await key('a', ['meta'])
      await selected(['shape:e', 'shape:f', 'shape:inner'])
      await key('Tab')
      await selected(['shape:f'])
      await key('Tab', ['shift'])
      await selected(['shape:e'])
      await key('Up', ['meta', 'shift'])
      await selected(['shape:outer'])
      await key('Down', ['meta', 'shift'])
      await selected(['shape:e'])
      await key('Escape')
      await selected(['shape:outer'])
      await key('Escape')
      await selected([])
      await click(620, 320)
      await delay(430)
      await click(620, 320)
      group = await selected(['shape:e'])
      check(group.focusedGroupId === 'shape:outer', '再点一下未进入所点子形状')
      await key('Escape')
      await key('Escape')
      await click(120, 120)
      await key('Right', ['meta'])
      await selected(['shape:c'])
      await key('Up', ['meta'])
      await selected(['shape:a'])
      await key('Tab')
      await selected(['shape:d'])
      await key('Escape')
      await selected([])
      await remember('groups-and-keyboard')
      await untouched(initial)
    }
    // #293 legacy N13-N15: from inside a group a box finds what is outside it too and
    // leaves the group; let go, a member found counts as its group. Command enclosing
    // one member from outside selects the whole group.
    if (stage('从组里框到组外')) {
      const initial = await load()
      await click(620, 320)
      await delay(430)
      await click(620, 320)
      await selected(['shape:e'])
      await mouse('mouseDown', 560, 290)
      await mouse('mouseMove', 550, 280)
      await mouse('mouseMove', 250, 240)
      let reach = await selected(['shape:c'])
      check(reach.focusedGroupId === 'page:page', '组里框到组外的没有离开组')
      await mouse('mouseUp', 250, 240)
      await selected(['shape:c'])
      await click(620, 320)
      await delay(430)
      await click(620, 320)
      await selected(['shape:e'])
      await mouse('mouseDown', 650, 380)
      await mouse('mouseMove', 640, 370)
      await mouse('mouseMove', 250, 240)
      await selected(['shape:c', 'shape:e'])
      await mouse('mouseUp', 250, 240)
      reach = await selected(['shape:c', 'shape:outer'])
      check(reach.focusedGroupId === 'page:page', '松手时组员没有换成整个组')
      await key('Escape')
      await selected([])
      await mouse('mouseDown', 590, 290, ['meta'])
      await mouse('mouseMove', 600, 300, ['meta'])
      await mouse('mouseMove', 690, 370, ['meta'])
      await selected(['shape:outer'])
      await mouse('mouseUp', 690, 370, ['meta'])
      await key('Escape')
      await selected([])
      await remember('group-reach')
      await mouse('mouseDown', 620, 320)
      await mouse('mouseMove', 640, 340)
      await mouse('mouseMove', 620, 320)
      await mouse('mouseUp', 620, 320)
      await click(620, 320)
      const afterDrag = await selected(['shape:e'])
      check(!afterDrag.textEditing && afterDrag.focusedGroupId === 'shape:outer', '拖动往返后的一次原生点击被误认成双击')
      await key('Escape')
      await key('Escape')
      await selected([])
      await untouched(initial)
    }
    if (stage('跳到内容、锁轴、取消拖动')) {
      const initial = await load()
      await camera({ x: -10000, y: -10000, z: 1 })
      await evaluate("document.querySelector('#canvas').focus();void 0")
      // Option with it: a Mac's WebKit tabs to buttons only so, unless the computer is set to (#622; whether
      // the shell lets Tab alone reach them is in #623). Elsewhere Tab with Option moves on as Tab does.
      await key('Tab', ['alt'])
      check(await evaluate("document.activeElement?.dataset.action === 'first-content'"), 'Tab 未到达跳到画布内容按钮')
      const debuggerApi = target.webContents.debugger
      debuggerApi.attach('1.3')
      try {
        await debuggerApi.sendCommand(
          'Input.dispatchKeyEvent',
          { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r' },
        )
        await debuggerApi.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
      } finally {
        debuggerApi.detach()
      }
      const first = await selected(['shape:a'])
      check(first.camera.x === 156 && first.camera.y === 156 && first.camera.z === 1, '跳到内容没有保持比例并移入视口')
      await camera({ x: 0, y: 0, z: 1 })
      await mouse('mouseDown', 130, 130)
      await mouse('mouseMove', 160, 150)
      await key('Shift', ['shift'], 'keyDown')
      check((await state()).selectedShapes[0].y === 100, '原生 Shift 没有即时锁轴')
      await key('Shift', [], 'keyUp')
      check((await state()).selectedShapes[0].y === 120, '释放 Shift 没恢复自由拖动')
      await key('Escape')
      await mouse('mouseUp', 160, 150)
      await remember('cancel-axis-drag')
      await untouched(initial)
    }
    // #299 legacy N23-N25: held still for half a second the press is a drag, with real
    // frames; let go there, nothing is saved; moved then, it moves from the press.
    if (stage('按住半秒就是拖')) {
      const initial = await load()
      await delay(450)
      await mouse('mouseMove', 130, 130)
      await mouse('mouseDown', 130, 130)
      await delay(210)
      check((await state()).mode === 'pointing', '按住不到半秒就开始拖了')
      const longPress = await heldLong()
      check(longPress.selectedIds.join() === 'shape:a' && !longPress.needsFrame, `按住半秒拖的不对：${longPress.selectedIds}`)
      await mouse('mouseUp', 130, 130)
      check((await state()).revision === initial.revision, '按住不动松手保存了')
      await delay(450)
      await mouse('mouseDown', 130, 130)
      await heldLong()
      await mouse('mouseMove', 170, 150)
      await mouse('mouseUp', 170, 150)
      const [was, now] = [initial.selectedShapes[0], (await state()).selectedShapes[0]]
      check(now.x === was.x + 40 && now.y === was.y + 20, `按住半秒再挪没有跟着挪：${now.x},${now.y}`)
      await key('z', ['meta'])
      await delay(100)
      check((await state()).selectedShapes[0].x === was.x, '撤销一次没回去')
    }
    for (const z of [.5, 1, 2]) {
      if (!stage(`涂抹的粗细，缩放 ${z}`)) continue
      await load()
      await camera({ x: 0, y: -2000, z })
      await mouse('mouseDown', 300, 300, ['alt']); await mouse('mouseMove', 500, 300, ['alt']); await delay(180)
      const paint = await evaluate("getComputedStyle(document.querySelector('[data-overlay-kind=scribble] path')).stroke.match(/[0-9.]+/g).map(Number)")
      await delay(30)
      const image = await target.webContents.capturePage(), size = image.getSize(), pixels = image.toBitmap(), viewport = await evaluate('innerWidth')
      await writeFile(join(output, `scribble-stroke-${z}.png`), image.toPNG())
      const ratio = size.width / viewport, x = Math.round(500 * ratio), y = Math.round(300 * ratio)
      const values = Array.from({ length: 61 }, (_, i) => { const at = ((y + i - 30) * size.width + x) * 4; return pixels[at] - pixels[at + 2] })
      const background = (values[0] + values.at(-1)) / 2, contrast = (paint[2] - paint[0] - background) * (paint[3] ?? 1)
      check(Math.max(...values) - background > 20, `缩放${z}未画出涂抹末端圆点`)
      const width = values.reduce((sum, value) => sum + Math.max(0, (value - background) / contrast), 0) / ratio
      check(Math.abs(width - 12) < .8, `缩放${z}的涂抹实际直径为${width}px`)
      strokes.push({ zoom: z, screenWidth: width, paint }); await mouse('mouseUp', 500, 300, ['alt'])
    }
    await writeFile(join(output, 'scribble-stroke.json'), JSON.stringify(strokes, null, 2))
    await writeFile(join(output, 'selection-semantics.json'), JSON.stringify(rows, null, 2))
    return { cases: rows.map(({ name }) => name), screenStroke: strokes }
  } catch (error) { await writeFile(join(output, 'selection-semantics-failure.json'), JSON.stringify({ message: error.message, rows, state: await state() }, null, 2)); throw error }
}
