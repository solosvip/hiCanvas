import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// The same places legacy was read at on 2026-11-30 (D28, H01-H11), through real
// mouse, pen and touch events and the shell: no rule is called directly. Each stage from a board of its own (#883).
const VIEW = { width: 1280, height: 800 }, BLANK = [60, 60]

export async function pickSmoke(target, output, stage) {
  const contents = target.webContents, evaluate = code => contents.executeJavaScript(code), send = (...args) => contents.debugger.sendCommand(...args)
  const rows = [], state = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__?.getState()')
  const flush = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const short = id => id ? id.replace('shape:', '') : null, selected = async () => (await state()).selectedIds.map(short)
  const equal = (actual, expected, message) => { rows.push({ message, actual }); if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${message}：应为 ${JSON.stringify(expected)}，实为 ${JSON.stringify(actual)}`) }
  // A pen hovering is made in the page (#622): Playwright's WebKit has no pen.
  const pen = (x, y) => evaluate(`document.elementFromPoint(${x}, ${y}).dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'pen',
    isPrimary: true, button: -1, buttons: 0, clientX: ${x}, clientY: ${y}, bubbles: true, cancelable: true, composed: true }));void 0`)
  const mouse = (type, [x, y], { pointerType, ...extra } = {}) => pointerType === 'pen' && type === 'mouseMoved' ? pen(x, y)
    : send('Input.dispatchMouseEvent', { type, x, y, ...(type !== 'mouseMoved' && { button: 'left', clickCount: 1 }), ...extra })
  const move = async (point, extra) => { await mouse('mouseMoved', point, extra); await flush() }
  const down = async (point, extra) => { await mouse('mousePressed', point, { buttons: 1, ...extra }); await flush() }
  const up = async (point, extra) => { await mouse('mouseReleased', point, extra); await flush() }
  // Two clicks in one place are a double click within 400 ms.
  const apart = () => delay(430)
  const press = async (key, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) { contents.sendInputEvent({ type, keyCode: key, modifiers }); await delay(20) } await flush() }
  const clear = async () => { for (let i = 0; i < 4 && ((await state()).selectedIds.length || (await state()).focusedGroupId !== 'page:page'); i++) await press('Escape'); equal(await selected(), [], '清空选择') }
  const click = async (point, extra) => { await apart(); await move(point, extra); await down(point, extra); await up(point, extra); return selected() }
  const double = async point => { await apart(); await move(point); await contents.doubleClick(...point, { clickCount: 2 }); await flush(); return state() }
  const hover = async (point, extra) => { await move(point, extra); return short((await state()).hoveredId) }
  const drag = async ([x, y], dx = 40, dy = 30, extra) => {
    await apart(); await move([x, y], extra); await down([x, y], extra); const at = await selected()
    for (const part of [.4, 1]) await move([x + dx * part, y + dy * part], { button: 'left', buttons: 1, ...extra })
    const { mode } = await state(); await press('Escape'); await up([x + dx, y + dy], extra); return [at, mode]
  }
  const camera = async (x, y, z) => { await evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.resetCamera({x:${x},y:${y},z:${z}});void 0`); await flush() }
  const shot = async name => { await delay(60); const { data } = await send('Page.captureScreenshot', { format: 'png' }); await writeFile(join(output, `${name}.png`), Buffer.from(data, 'base64')) }
  async function load() {
    const url = new URL(contents.getURL()); url.search = '?gallery=pick&edgeScrolling=0&reduceMotion=1'
    await target.loadURL(url.href)
    for (const end = Date.now() + 15000; ;) { const value = await state(); if (value?.error) throw new Error(value.error); if (value?.ready) break; if (Date.now() > end) throw new Error('点中预览未就绪'); await delay(20) }
    await evaluate("document.head.append(Object.assign(document.createElement('style'),{textContent:'body > :not(#canvas){visibility:hidden}'}));document.querySelector('#canvas').focus();void 0"); await flush()
    await camera(0, 0, 1)
  }
  contents.debugger.attach('1.3')
  try {
    await send('Emulation.setDeviceMetricsOverride', { ...VIEW, deviceScaleFactor: 1, mobile: false })
    // 8 pixels, at any zoom, for mouse and pen: the last pixel that counts and the
    // first that does not. Screen places; [x, y] is where the edge is on the canvas.
    for (const z of [.5, 1, 2]) for (const pointerType of ['mouse', 'pen']) {
      if (!stage(`够到多远：${z * 100}% ${pointerType}`)) continue
      await load()
      const cases = [['solid', [100, 150], -1, 0, true], ['hollow', [340, 200], -1, 0, true], ['hollow', [340, 200], 1, 0, false], ['frame', [100, 600], -1, 0, true], ['frame', [100, 600], 1, 0, false], ['line', [560, 400], 0, -1, true], ['line', [560, 400], 0, 1, true]]
      for (const [id, [x, y], dx, dy] of cases) {
        // Keep the place in the middle of the view; the others are out of reach.
        await camera(640 / z - x, 400 / z - y, z); await clear()
        const at = n => [640 + dx * n, 400 + dy * n], label = `${z * 100}% ${pointerType} ${id} ${dx},${dy}`
        equal(await hover(at(8), { pointerType }), id, `${label} 8 像素`); equal(await hover(at(9), { pointerType }), null, `${label} 9 像素`)
      }
    }
    if (stage('够到多远：手指')) {
      await load()
      await send('Emulation.setTouchEmulationEnabled', { enabled: true })
      for (const [dx, expected] of [[-8, ['solid']], [-10, []]]) {
        // A tap, and what it picked after (#622: WebKit's finger only taps).
        await clear()
        await apart()
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 100 + dx, y: 150 }] })
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await flush()
        equal(await selected(), expected, `手指 ${dx}`)
        equal((await state()).hoveredId, null, '手指不悬停')
      }
      await send('Emulation.setTouchEmulationEnabled', { enabled: false })
    }

    // Unfilled shapes: the inside is empty, the place of the label takes a click.
    for (const [id, x, y] of [['hollow', 460, 200], ['label', 780, 200]]) {
      if (!stage(`空心图形 ${id}`)) continue
      await load()
      const corner = [x - 100, y - 80], beside = [x - 55, y]
      equal(await hover(corner), null, `${id} 里面不悬停`); equal(await drag(corner), [[], 'marquee'], `${id} 里面按住拖是框选`); await clear()
      equal(await click(corner), [], `${id} 角上单击不选中`); equal(await hover([x, y]), id === 'label' ? id : null, `${id} 标签处悬停`)
      equal(await hover(beside), null, `${id} 标签旁不悬停`); equal(await click(beside), [id], `${id} 标签旁单击选中`)
      equal(await hover(corner), null, `${id} 选中后里面也不悬停`); equal(await drag(corner), [[id], 'dragging'], `${id} 选中后按里面拖动`)
      equal(await click(corner), [id], `${id} 选中后单击里面`); equal(await click(BLANK), [], '空白')
      await shot(`pick-${id}`)
    }

    // Frames: name, edge, inside.
    if (stage('画框')) {
      await load()
      equal(await hover([250, 620]), null, '画框里面不悬停')
      equal(await drag([300, 620]), [[], 'marquee'], '画框里面按住拖是框选')
      await clear()
      equal(await click([300, 620]), [], '画框里面单击不选中')
      equal(await hover([120, 385]), 'frame', '画框名字悬停')
      equal(await drag([120, 385]), [['frame'], 'dragging'], '按住画框名字拖动')
      await clear()
      equal(await hover([240, 530]), 'kid', '画框里的对象')
      equal(await click([400, 500]), ['frame'], '画框边选中')
      equal(await drag([300, 620]), [['frame'], 'dragging'], '选中的画框按里面拖动')
      equal(await drag([240, 530]), [['frame'], 'dragging'], '按住里面的对象拖动画框')
      equal(await click([240, 530]), ['kid'], '单击里面的对象选中它')
      await clear()
    }

    // The box of several holds the selection; a click turns to what is under it.
    const both = async () => { await clear(); await click([560, 530]); equal(await click([940, 530], { modifiers: 8 }), ['a', 'b'], '多选') }
    if (stage('选中好几个')) {
      await load()
      await both()
      equal(await drag([750, 550]), [['a', 'b'], 'dragging'], '多选框里的第三个不抢')
      equal(await click([750, 550]), ['c'], '单击才选它')
      await both()
      equal(await drag([655, 490]), [['a', 'b'], 'dragging'], '多选框的空处拖动')
      equal(await click([655, 490]), [], '单击空处取消')
      await both()
      await shot('pick-several')
      equal(await click([750, 550], { modifiers: 8 }), ['a', 'b', 'c'], 'Shift 单击加上')
      await clear()
      await click([560, 400])
      equal(await selected(), ['line'], '线')
      equal((await drag([560, 420]))[1], 'marquee', '单独一条线没有框可抓')
      await clear()
    }

    // Right button, double click.
    // A right press opens the board's menu where it was (#440); a left press on the empty board then
    // only shuts it, what is chosen kept, as in the old app.
    const right = async point => {
      await apart(); await move(point); await mouse('mousePressed', point, { button: 'right', buttons: 2 }); await flush()
      await mouse('mouseReleased', point, { button: 'right' }); await flush()
      const ids = await selected(), menu = (await state()).contextMenu?.point
      equal([menu?.x, menu?.y], point, '右键在按的地方开菜单')
      await apart(); await move(BLANK); await down(BLANK); await up(BLANK)
      equal([(await state()).contextMenu, await selected()], [null, ids], '左键只关菜单')
      return ids
    }
    if (stage('右键')) {
      await load()
      await both()
      equal(await right([750, 550]), ['a', 'b'], '右键在多选框里保持')
      await clear()
      equal(await right([300, 620]), ['frame'], '右键选中所在的画框')
      await clear()
      equal(await right([405, 200]), ['hollow'], '右键标签处')
      await clear()
      equal(await right([360, 120]), [], '右键空心里面')
    }
    if (stage('双击')) {
      await load()
      let seen = await double([1100, 300])
      equal([seen.selectedIds.map(short), seen.focusedGroupId], [['n'], 'shape:group'], '双击组里空心图形的标签处')
      await clear()
      seen = await double([405, 200])
      equal(short(seen.textEditing?.id), 'hollow', '双击标签处写字')
      await press('Escape')
      await clear()
      seen = await double([120, 385])
      equal(short(seen.textEditing?.id), 'frame', '双击画框名字')
      await press('Escape')
      await clear()
      seen = await double([360, 280])
      equal(
        [seen.textEditing?.kind, Boolean(seen.textEditing) && !['hollow'].includes(short(seen.textEditing.id))],
        ['text', true],
        '双击空心里面新建文字',
      )
      await press('Escape')
      await clear()
    }

    // Erasing: 8 pixels from the line, and not by the inside, label or name.
    if (stage('橡皮')) {
      await load()
      for (const [point, expected] of [
        [[332, 200], ['hollow']], [[331, 200], []], [[400, 160], []], [[780, 200], []], [[120, 385], []],
        [[300, 620], []], [[92, 600], ['frame']],
      ]) {
        await press('e')
        equal((await state()).toolId, 'eraser', '橡皮工具')
        await apart()
        await move(point)
        await down(point)
        equal((await state()).erasingIds.map(short), expected, `橡皮 ${point}`)
        await press('Escape')
        await up(point)
      }
      await press('v')
    }
    await writeFile(join(output, 'pick.json'), JSON.stringify(rows, null, 2))
    return { readings: rows.length }
  } catch (error) {
    const evidence = { message: error.message, rows: rows.slice(-12), state: await state() }
    await writeFile(join(output, 'pick-failure.json'), JSON.stringify(evidence, null, 2))
    await shot('pick-failure')
    throw error
  } finally { contents.debugger.detach() }
}
