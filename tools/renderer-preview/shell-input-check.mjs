import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { shellBoard } from './shell-board.mjs'

// #621: the keyboard, the mouse wheel and the trackpad as the Swift shell itself hands them to the
// board's page, from its control port (tools/shell-control.mjs) on a synthetic board (./shell-board.mjs):
// what Playwright's WebKit cannot give the pages of #618. An input method composing, the keys the edit
// and view menus carry, a wheel and a pinch. The clipboard is the shell's own (ControlSystem.swift), never
// the person's.
const it = await shellBoard({ name: 'shell-input-check', port: Number(process.env.HICANVAS_SHELL_INPUT_PORT || 43473), title: '合成外壳输入检查' })
const { until, canvasWindow } = it, report = {}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
try {
  const shell = await it.open()
  const press = (key, code, modifiers = []) => shell.press(key, code, modifiers)
  const editing = () => shell.evaluate(`return Boolean(document.querySelector('[data-canvas-text-editor]'))`)
  const label = async id => JSON.stringify((await it.store())[id]?.props.richText ?? null)
  const pageZoom = async () => (await canvasWindow()).zoom
  const shapesSaved = async () => Object.keys(await it.store()).filter(key => key.startsWith('shape:')).length
  // Two frames of the page's, by when it has done with the input before.
  const settle = () => shell.evaluate(`await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))`)
  // Somewhere on the board with nothing on it, clicked to put the keys back on the board.
  const onBoard = async () => { await shell.click(700, 500); await settle() }
  // What the board tells screen readers of the selection (ui/text.js screenReader).
  const told = () => shell.evaluate(`return [...document.querySelectorAll('[role=status]')].map(region => region.textContent).join(' ')`)

  // An input method in a shape's text, as Chinese is typed: the letters marked and not yet chosen, ⌘Enter
  // meanwhile kept for the input method rather than ending the editing, then the character chosen, and
  // the text saved as chosen (the IME steps of text-editing-smoke.mjs, here with the system's own input).
  await shell.click(150, 140, { count: 2 })
  await until(editing, Boolean, '双击方块进入文字编辑')
  await shell.evaluate(`window.composed = []
    for (const type of ['compositionstart', 'compositionupdate', 'compositionend'])
      addEventListener(type, event => composed.push(type + ' ' + event.data), true)`)
  await shell.ime('mark', 'han', { selected: [0, 3] })
  await press('Enter', 36, ['command'])
  await wait(300)
  assert.equal(await editing(), true, '组字中按 ⌘Enter 结束了编辑：候选字还没选')
  await shell.ime('insert', '汉')
  await press('Escape', 53)
  await until(async () => !await editing(), Boolean, '按 Esc 结束文字编辑')
  report.composed = await shell.evaluate('return composed')
  assert.deepEqual(report.composed, ['compositionstart ', 'compositionupdate han', 'compositionend 汉'])
  report.label = await until(() => label('shape:a'), text => text.includes('汉'), '输入法选定的字存进画板')
  assert.ok(!report.label.includes('han'), `没选定的拼音也存进去了：${report.label}`)

  // The edit menu's keys on the board, which the page takes: ⌘A all, ⌘X cut onto the clipboard, ⌘Z back,
  // ⌘⇧Z again, ⌘Z back; ⌘C the one with text, which the clipboard holds as the board's own. ⌘V on the
  // board waits for #635: system WebKit cleans the HTML the page writes, and asks the person before the
  // page reads what another app put there.
  await onBoard()
  await press('a', 0, ['command'])
  await until(told, text => text.includes('已选择 2 个形状'), '⌘A 选中两个方块')
  await press('x', 7, ['command'])
  await until(shapesSaved, n => n === 0, '⌘A ⌘X 剪掉两个方块并存下')
  const cut = await shell.clipboard()
  assert.ok(cut.types.includes('public.utf8-plain-text'), `⌘X 没往外壳自己的剪贴板放东西：${JSON.stringify(cut.types)}`)
  await press('z', 6, ['command'])
  await until(shapesSaved, n => n === 2, '⌘Z 撤销剪切')
  await press('z', 6, ['command', 'shift'])
  await until(shapesSaved, n => n === 0, '⌘⇧Z 重做剪切')
  await press('z', 6, ['command'])
  await until(shapesSaved, n => n === 2, '再按 ⌘Z 撤销剪切')
  await until(it.shapes, n => n === 2, '页面上两个方块回来')
  await onBoard()
  await shell.click(101, 140)
  await settle()
  await press('c', 8, ['command'])
  const copied = await until(() => shell.clipboard(), board => board.html?.includes('data-hicanvas-clipboard'), '⌘C 把带字的方块放上剪贴板')
  report.copied = copied.types

  // The same keys where the page leaves them to the menu, in a text field: the menu's items do them,
  // with the system's undo. ⌘= is the person's zoom in as Electron took it, though the menu shows ⌘+
  // (MenuRoles.swift); ⌘+ itself, ⌘- and ⌘0 too, each the whole page's zoom as Electron's menu did.
  await shell.evaluate(`const field = document.createElement('textarea')
    field.id = 'shell-input-field'
    field.style.cssText = 'position: fixed; left: 600px; top: 300px; width: 200px; height: 60px; z-index: 99999'
    document.body.append(field)
    field.focus()`)
  // The menu's items reach the page through WebKit's own process: each key's doing is waited for.
  const field = () => shell.evaluate(`const field = document.getElementById('shell-input-field')
    return [field.value, field.selectionStart, field.selectionEnd].join(' ')`)
  const keyed = async (key, code, modifiers, wanted, what) => { await press(key, code, modifiers); await until(field, value => value === wanted, what) }
  // First what another app put on the clipboard, then typed.
  await shell.writeClipboard('剪贴板')
  await keyed('v', 9, ['command'], '剪贴板 3 3', '文字框里 ⌘V 贴上别的应用放的字')
  await shell.ime('insert', 'abc')
  await until(field, value => value === '剪贴板abc 6 6', '文字框里打进 abc')
  await keyed('a', 0, ['command'], '剪贴板abc 0 6', '文字框里 ⌘A 全选')
  await keyed('x', 7, ['command'], ' 0 0', '文字框里 ⌘X 剪掉')
  assert.equal((await shell.clipboard()).text, '剪贴板abc', '文字框里剪掉的字不在剪贴板上')
  await keyed('v', 9, ['command'], '剪贴板abc 6 6', '文字框里 ⌘V 贴回来')
  await keyed('z', 6, ['command'], ' 0 0', '文字框里 ⌘Z 撤销粘贴')
  await keyed('z', 6, ['command', 'shift'], '剪贴板abc 6 6', '文字框里 ⌘⇧Z 重做粘贴')
  await press('=', 24, ['command'])
  report.fieldZoomIn = await until(pageZoom, zoom => zoom !== 1, '文字框里 ⌘= 放大')
  assert.ok(Math.abs(report.fieldZoomIn - 1.2 ** 0.5) < 1e-9, `⌘= 放大到了 ${report.fieldZoomIn}`)
  await press('0', 29, ['command'])
  await until(pageZoom, zoom => zoom === 1, '文字框里 ⌘0 回到实际大小')
  await press('+', 24, ['command', 'shift'])
  await until(pageZoom, zoom => Math.abs(zoom - 1.2 ** 0.5) < 1e-9, '文字框里 ⌘+（⌘⇧=）放大')
  await press('0', 29, ['command'])
  await until(pageZoom, zoom => zoom === 1, '文字框里再按 ⌘0 回到实际大小')
  await press('-', 27, ['command'])
  report.fieldZoomOut = await until(pageZoom, zoom => zoom !== 1, '文字框里 ⌘- 缩小')
  assert.ok(Math.abs(report.fieldZoomOut - 1.2 ** -0.5) < 1e-9, `⌘- 缩小到了 ${report.fieldZoomOut}`)
  await press('0', 29, ['command'])
  await until(pageZoom, zoom => zoom === 1, '再按 ⌘0 回到实际大小')
  await shell.evaluate(`document.getElementById('shell-input-field').remove()`)

  // On the board ⌘= and ⌘- are the board's own zoom, which the page takes, from 100% to 200% and back;
  // the page keeps its size.
  await onBoard()
  await press('=', 24, ['command'])
  await until(() => it.drawn('shape:b'), ([, , width]) => Math.abs(width - 200) < 0.5, '画板上 ⌘= 把画板放大到 200%')
  await press('-', 27, ['command'])
  await until(() => it.drawn('shape:b'), ([, , width]) => Math.abs(width - 100) < 0.5, '画板上 ⌘- 缩回')
  assert.equal(await pageZoom(), 1, '画板上 ⌘= ⌘- 动了整页的大小')

  // The wheel pans the board by as much as it turns; with Control it zooms about the pointer. A trackpad
  // pinch reaches the page as gesture events and a wheel with Control (#626), and zooms the board about
  // the fingers, as much as the fingers spread, never the page itself.
  const point = [700, 500], drawnB = () => it.drawn('shape:b')
  const moved = async (before, what) => until(drawnB, now => now.some((value, i) => Math.abs(value - before[i]) > 0.5), what)
  const start = await drawnB()
  await shell.wheel(...point, 0, 100)
  const down = await moved(start, '滚轮往下滚')
  assert.deepEqual(down.map(Math.round), [start[0], start[1] - 100, start[2]].map(Math.round), `滚轮往下滚 100 没把画板往上移 100：${down}`)
  await shell.wheel(...point, 60, 0)
  const right = await moved(down, '滚轮往右滚')
  assert.deepEqual(right.map(Math.round), [down[0] - 60, down[1], down[2]].map(Math.round), `滚轮往右滚 60 没把画板往左移 60：${right}`)
  const aboutPoint = (before, after, what) => {
    const scale = after[2] / before[2]
    for (const i of [0, 1]) assert.ok(Math.abs(point[i] - (point[i] - before[i]) * scale - after[i]) < 1, `${what}不是以指针为中心：${before} → ${after}`)
    return scale
  }
  await shell.wheel(...point, 0, -20, ['control'])
  report.controlWheel = aboutPoint(right, await moved(right, '按着 Control 滚轮'), '按着 Control 滚轮缩放')
  assert.ok(report.controlWheel > 1.05, `按着 Control 往上滚没放大画板：${report.controlWheel}`)
  // Each step once the page has had the one before, as a trackpad paces them: WebKit drops steps that
  // come faster than its page takes them.
  await shell.evaluate(`window.pinchSteps = 0
    addEventListener('gesturechange', () => { pinchSteps++ }, true)`)
  const pinch = async amount => {
    const before = await drawnB(), steps = await shell.evaluate('return pinchSteps')
    await shell.magnify(...point, 0, 'begin')
    for (let step = 1; step <= 5; step++) {
      await shell.magnify(...point, amount, 'change')
      await until(() => shell.evaluate('return pinchSteps'), n => n === steps + step, '页面收到这一步捏合')
    }
    await shell.magnify(...point, 0, 'end')
    await settle()
    return aboutPoint(before, await drawnB(), '触控板捏合')
  }
  report.pinchOut = await pinch(0.05)
  report.pinchIn = await pinch(-0.05)
  // Five steps of 0.05 the system counts 1.28 together; back the other way, 0.77.
  assert.ok(Math.abs(report.pinchOut - 1.05 ** 5) < 0.04, `捏合张开 1.28 倍，画板放大了 ${report.pinchOut}`)
  assert.ok(Math.abs(report.pinchIn - 0.95 ** 5) < 0.04, `捏合收拢 0.77 倍，画板缩小到 ${report.pinchIn}`)
  assert.equal(await pageZoom(), 1, '捏合动了整页的大小')
  assert.equal(await shell.evaluate('return visualViewport.scale'), 1, '捏合把整页放大了')

  await it.noteScripts()
  report.events = shell.events.filter(event => event.event !== 'ready')
  assert.deepEqual(report.events, [], '外壳报了错')
  assert.equal(await shell.quit(), 0)
} finally {
  await it.finish()
}
console.log(JSON.stringify({ output: it.output, ...report }))
