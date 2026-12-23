import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { shellBoard } from './shell-board.mjs'
import { videoSeek } from './shell-video-seek.mjs'
import { overFrames } from './shell-over-frames.mjs'
import { syntheticPng } from '../perf/fixture.mjs'
import { checkUrlComposing } from './url-wrap-ime.mjs'
import { checkLateCopy } from './shell-late-copy.mjs'
import { checkListEscape } from './shell-list-escape.mjs'
import { checkFirstSelection } from './shell-first-selection.mjs'

// #621: the keyboard, the mouse wheel and the trackpad as the Swift shell itself hands them to the
// board's page, from its control port (tools/shell-control.mjs) on a synthetic board (./shell-board.mjs):
// what Playwright's WebKit cannot give the pages of #618. An input method composing, the keys the edit
// and view menus carry, a wheel and a pinch, pasting on the board (#635), what other apps get of the
// board's copies, and files dragged in from the Finder. The clipboard is the shell's own
// (ControlSystem.swift), never the person's.
const port = Number(process.env.HICANVAS_SHELL_INPUT_PORT || 43473)
// Quick clicks on a video's timeline, first and on a board of their own (#757).
const videoTimeline = await videoSeek(port)
// The right press and the rest on a frame and what lies beside it (#813), on a board of their own.
const onFrames = await overFrames(port)
const it = await shellBoard({ name: 'shell-input-check', port, title: '合成外壳输入检查' })
const { until, canvasWindow } = it, report = { videoTimeline, onFrames }
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
try {
  await it.open()
  // The first thing selected after the app opens does not hold the page (#845): before anything else is.
  report.firstSelection = await checkFirstSelection(it)
  const { shell } = it
  // Esc with a list dropped in a generation panel (the models, the number of pages) shuts the list alone (#814):
  // on the board as it is opened, with the two squares; what it adds it takes away again.
  await checkListEscape(it)
  report.urlComposing = await checkUrlComposing(it)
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
  if (gaps.length > 1) console.log(`NATIVE-CASE shell-input 双击重按了 ${gaps.length - 1} 次，各次两下隔（毫秒）：${gaps.join('、')}`)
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
  await checkLateCopy(it, { press, onBoard, shapesSaved })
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

  // #635: pasting on the board, each once and with no 粘贴 button of WebKit's: the page never reads the
  // clipboard itself (WebKit lets it only once the person has pressed that button), it takes what the
  // system's paste gives it in the paste event. ⌘V, ⌘⇧V (plain text) and the menu's 粘贴 are the
  // system's; the board's own menu asks the shell for it, which pastes only just after the person's
  // click or key. The board's copy goes on the clipboard as it is, from ⌘C and from the menu's 复制.
  await shell.evaluate(`window.clipboardAsked = 0
    navigator.clipboard.read = navigator.clipboard.readText = async () => { clipboardAsked++; throw new Error('asked') }`)
  const shapesNow = async () => Object.values(await it.store()).filter(record => record.typeName === 'shape')
  // The shapes `act` adds to the saved board, at least `count`.
  const pasted = async (act, what, count = 1) => {
    const before = new Set((await shapesNow()).map(shape => shape.id))
    await act()
    return until(async () => (await shapesNow()).filter(shape => !before.has(shape.id)), shapes => shapes.length >= count, what)
  }
  const words = shape => JSON.stringify(shape.props.richText ?? null)
  // What WebKit keeps of a page's copy for the page's own origin, the board's objects in it as they are.
  const boardsOwn = 'com.apple.WebKit.custom-pasteboard-data'
  const copiedAll = async (copy, what) => {
    await shell.writeClipboard('')
    await press('a', 0, ['command'])
    await until(told, text => /已选择 \d+ 个形状/.test(text), '⌘A 全选')
    await copy()
    await until(() => shell.clipboard(), board => board.types.includes(boardsOwn), what)
    await press('Escape', 53)
  }
  await copiedAll(() => press('c', 8, ['command']), '⌘C 把两个方块放上剪贴板')
  const copies = await pasted(() => press('v', 9, ['command']), '⌘V 把两个方块贴回画板', 2)
  assert.ok(copies.some(shape => words(shape).includes('汉')), `⌘V 贴回的方块丢了字：${copies.map(words)}`)
  await copiedAll(() => shell.perform(['编辑', '复制']), '菜单「复制」把四个方块放上剪贴板')
  report.menuPasted = (await pasted(() => shell.perform(['编辑', '粘贴']), '菜单「粘贴」把四个方块贴回画板', 4)).length
  await shell.writeClipboard('别的应用里的字')
  const [text] = await pasted(() => press('v', 9, ['command']), '⌘V 贴上别的应用的字')
  assert.ok(text.type === 'text' && words(text).includes('别的应用里的字'), `⌘V 贴上的字不对：${text.type} ${words(text)}`)
  await shell.writeClipboard({ html: '<p><b>粗体</b>字</p>', text: '粗体字' })
  const [rich] = await pasted(() => press('v', 9, ['command']), '⌘V 贴上带格式的字')
  assert.ok(words(rich).includes('"bold"'), `⌘V 丢了格式：${words(rich)}`)
  const [plain] = await pasted(() => press('V', 9, ['command', 'shift']), '⌘⇧V 只贴上字')
  assert.ok(words(plain).includes('粗体字') && !words(plain).includes('"bold"'), `⌘⇧V 没有只贴字：${words(plain)}`)
  await shell.writeClipboard({ png: syntheticPng(7, 48, 32).toString('base64') })
  const [picture] = await pasted(() => press('v', 9, ['command']), '⌘V 贴上别的应用的图片')
  assert.equal(picture.type, 'image')
  const address = 'https://hicanvas.invalid/paste-check'
  await shell.writeClipboard({ url: address })
  const [card] = await pasted(() => press('v', 9, ['command']), '⌘V 贴上别的应用的网址')
  assert.ok(card.type === 'bookmark' && card.props.url === address, `⌘V 贴上网址没成书签：${card.type} ${card.props.url}`)
  await shell.writeClipboard('右键菜单贴的字')
  const [byMenu] = await pasted(async () => {
    await shell.mouse('move', 700, 500)
    await shell.mouse('down', 700, 500, { modifiers: ['control'] })
    await shell.mouse('up', 700, 500, { modifiers: ['control'] })
    const row = await until(() => shell.evaluate(`const rows = [...document.querySelectorAll('[role=menuitem]')]
      const box = rows.find(item => item.textContent.startsWith('粘贴'))?.getBoundingClientRect()
      return box ? [box.x + box.width / 2, box.y + box.height / 2] : null`), Boolean, '右键菜单打开')
    await shell.click(...row)
  }, '右键菜单「粘贴」贴上别的应用的字')
  assert.ok(words(byMenu).includes('右键菜单贴的字'), `右键菜单贴上的字不对：${words(byMenu)}`)
  // The page asking for the shell's paste with no click or key of the person's: refused, nothing pasted.
  await shell.writeClipboard('不该贴上的字')
  await wait(1200)
  const count = (await shapesNow()).length
  report.refused = await shell.evaluate(`try { await hiCanvasDesktop.paste(); return 'pasted' } catch (error) { return error.message }`)
  assert.notEqual(report.refused, 'pasted', '没人按，外壳也替页面粘贴了')
  await wait(800)
  assert.equal((await shapesNow()).length, count, '没人按，页面也贴上了')
  assert.equal(await shell.evaluate('return clipboardAsked'), 0, '页面自己读了剪贴板（WebKit 会弹「粘贴」小按钮问人）')

  // Files dragged in from the Finder (#621): a picture is put on the board centred where it is let go,
  // two in a row; a file the board cannot take puts nothing there.
  const file = (name, bytes) => { const path = join(it.output, name); writeFileSync(path, bytes); return path }
  const one = file('dropped-a.png', syntheticPng(3, 64, 48)), two = file('dropped-b.png', syntheticPng(4, 64, 48))
  const [dropped] = await pasted(() => shell.drop(1000, 250, [one]), '从访达拖进一张图')
  assert.equal(dropped.type, 'image')
  const [left, , width] = await until(() => it.drawn(dropped.id), Boolean, '拖进的图画出来')
  report.droppedAt = Math.round(left + width / 2)
  assert.ok(Math.abs(report.droppedAt - 1000) <= 2, `拖进的图没有以松手处为中心：${report.droppedAt}`)
  assert.equal((await pasted(() => shell.drop(1000, 250, [one, two]), '从访达拖进两张图', 2)).length, 2)
  const before = (await shapesNow()).length
  await shell.drop(1000, 250, [file('notes.txt', '不是图片')])
  await wait(1500)
  assert.equal((await shapesNow()).length, before, '拖进不能用的文件，画板上也放了东西')

  // Tab walks the board's controls as in Electron's (#688): a toolbar button and a shape's link each get the
  // focus in turn. WebKit's Tab stops on fields only, unless the window lets it on links and controls.
  const { revision } = await it.api(`/api/canvas${it.board}`)
  const url = 'https://hicanvas.invalid/tab-check', props = { w: 100, h: 80, url }
  const linked = await it.api(`/api/canvas/operations${it.board}`, 'POST', { expectedRevision: revision,
    operations: [{ type: 'create_shape', id: 'shape:linked', shapeType: 'geo', x: 700, y: 120, props }] })
  assert.ok(linked.revision, `带链接的方块没画上：${JSON.stringify(linked)}`)
  await until(() => shell.evaluate(`return Boolean(document.querySelector('a[data-shape-link="shape:linked"]'))`), Boolean, '带链接的方块画出来')
  await onBoard()
  report.tabbed = []
  for (let step = 0; step < 80 && !['button', 'link'].every(kind => report.tabbed.includes(kind)); step++) {
    await press('\t', 48)
    await settle()
    report.tabbed.push(await shell.evaluate(`const at = document.activeElement
      return at.matches('a[data-shape-link]') ? 'link' : at.tagName === 'BUTTON' ? 'button' : at.tagName.toLowerCase()`))
  }
  assert.ok(['button', 'link'].every(kind => report.tabbed.includes(kind)), `按 Tab 走不到按钮和形状链接：${report.tabbed.join(' ')}`)

  await it.noteScripts()
  report.events = shell.events.filter(event => event.event !== 'ready')
  assert.deepEqual(report.events, [], '外壳报了错')
  assert.equal(await shell.quit(), 0)
} finally {
  await it.finish()
}
console.log(JSON.stringify({ output: it.output, ...report }))
