import assert from 'node:assert/strict'
import { checkUrlComposing } from './url-wrap-ime.mjs'
import { checkListEscape } from './shell-list-escape.mjs'
import { handsOn } from './shell-hands.mjs'

// The keyboard, the mouse wheel and the trackpad as the Swift shell itself hands them to the board's page
// (./shell-check.mjs), which Playwright's WebKit cannot give the pages of #618: an input method composing, the keys
// the edit and view menus carry, a wheel and a pinch. The clipboard is the shell's own (ControlSystem.swift), never
// the person's.
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

export async function keySteps(it) {
  const { shell, until, canvasWindow } = it, report = {}
  // Esc with a list dropped in a generation panel (the models, the number of pages) shuts the list alone (#814):
  // on the board as it is opened, with the two squares; what it adds it takes away again.
  await checkListEscape(it)
  report.urlComposing = await checkUrlComposing(it)
  const { press, shapesSaved, settle, onBoard, told } = handsOn(it)
  const editing = () => shell.evaluate(`return Boolean(document.querySelector('[data-canvas-text-editor]'))`)
  const label = async id => JSON.stringify((await it.store())[id]?.props.richText ?? null)
  const pageZoom = async () => (await canvasWindow()).zoom

  // The pointer moved over a tool's button and off it, no button held (#780): the page hears it, the
  // button is under the pointer and then is not. The presses and drags below act as before after it.
  await shell.evaluate(`window.moves = 0; addEventListener('pointermove', () => moves++, true)`)
  const hovered = () => shell.evaluate(`return [moves, document.querySelector('[data-testid="tools.hand"]').matches(':hover')]`)
  const tool = await shell.evaluate(`const r = document.querySelector('[data-testid="tools.hand"]').getBoundingClientRect()
    return [r.x + r.width / 2, r.y + r.height / 2]`)
  await shell.mouse('move', ...tool)
  report.hover = await until(hovered, ([moves, over]) => moves > 0 && over, '指针移到工具按钮上：页面收到移动、按钮在指针下')
  await shell.mouse('move', 700, 500)
  await until(hovered, ([, over]) => !over, '指针移开：按钮不在指针下了')

  // An input method in a shape's text, as Chinese is typed: the letters marked and not yet chosen, ⌘Enter
  // meanwhile kept for the input method rather than ending the editing, then the character chosen, and
  // the text saved as chosen (the IME steps of text-editing-smoke.mjs, here with the system's own input).
  // The control port makes a press only once the one before has been taken, so a page still busy from
  // opening can get the two a second apart (#733), past the app's 400 ms (engine/interaction/click-count.js):
  // two clicks then, not a double one. Only then pressed again, five times at most, each from the same
  // start (the empty board clicked, nothing edited); two that came within the 400 ms have to edit.
  await shell.evaluate(`window.presses = []; addEventListener('pointerdown', event => presses.push(event.timeStamp), true)`)
  const doubleClick = async () => {
    await onBoard()
    await until(editing, value => !value, '点空白回到起点')
    const before = await shell.evaluate('return presses.length')
    await shell.click(150, 140, { count: 2 })
    const both = await until(() => shell.evaluate('return presses.slice(before)', { before }), seen => seen.length === 2, '页面收到双击的两下按下')
    return Math.round(both[1] - both[0])
  }
  const gaps = [await doubleClick()]
  while (gaps.at(-1) > 400 && gaps.length < 5) gaps.push(await doubleClick())
  report.doubleClick = gaps
  if (gaps.length > 1) console.log(`NATIVE-CASE shell keys 双击重按了 ${gaps.length - 1} 次，各次两下隔（毫秒）：${gaps.join('、')}`)
  assert.ok(gaps.at(-1) <= 400, `双击按了 ${gaps.length} 次，两下都隔得超过 400 毫秒（各次毫秒）：${gaps.join('、')}`)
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
  // board is the menu's, with what another app put there: below, once the board's moves are done.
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
  // What another app gets of it: the words, as plain text and in the HTML; with ⌘⇧C, a picture of it.
  assert.equal(copied.text, '汉', `别的应用拿到的字不对：${copied.text}`)
  assert.ok(copied.html.includes('汉'), '别的应用拿到的 HTML 里没有字')
  await press('C', 8, ['command', 'shift'])
  const asPicture = Buffer.from((await until(() => shell.clipboard(), board => board.png, '⌘⇧C 把方块作为图片放上剪贴板')).png, 'base64')
  report.picture = [asPicture.readUInt32BE(16), asPicture.readUInt32BE(20)]
  assert.equal(asPicture.subarray(1, 4).toString(), 'PNG')
  assert.ok(report.picture[0] >= 100 && report.picture[1] >= 80, `图片比方块还小：${report.picture}`)

  // The same keys where the page leaves them to the menu, in a text field: the menu's items do them,
  // with the system's undo. ⌘= is the person's zoom in as Electron took it, though the menu shows ⌘+
  // (MenuRoles.swift); ⌘+ itself, ⌘- and ⌘0 too, each the whole page's zoom as Electron's menu did.
  await shell.evaluate(`const field = document.createElement('textarea')
    field.id = 'shell-check-field'
    field.style.cssText = 'position: fixed; left: 600px; top: 300px; width: 200px; height: 60px; z-index: 99999'
    document.body.append(field)
    field.focus()`)
  // The menu's items reach the page through WebKit's own process: each key's doing is waited for.
  const field = () => shell.evaluate(`const field = document.getElementById('shell-check-field')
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
  await shell.evaluate(`document.getElementById('shell-check-field').remove()`)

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
    for (const i of [0, 1]) {
      assert.ok(Math.abs(point[i] - (point[i] - before[i]) * scale - after[i]) < 1, `${what}不是以指针为中心：${before} → ${after}`)
    }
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

  assert.deepEqual(it.told(), [], '外壳报了错')
  return report
}
