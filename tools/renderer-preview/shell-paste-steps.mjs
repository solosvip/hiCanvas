import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { syntheticPng } from '../perf/fixture.mjs'
import { handsOn } from './shell-hands.mjs'
import { pressable } from './shell-rest.mjs'

// Pasting on the board (#635) and files dragged in from the Finder, in the Swift shell itself (./shell-check.mjs); and
// Tab along the board's controls. The clipboard is the shell's own
// (ControlSystem.swift), never the person's.
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

export async function pasteSteps(it) {
  const { shell, until } = it, report = {}, { press, settle, onBoard, told } = handsOn(it)
  // Words in the first square, for the copies to carry.
  const richText = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '汉' }] }] }
  await it.draw([{ type: 'update', id: 'shape:a', changes: { props: { richText } } }])
  const inSquare = () => shell.evaluate(`return document.querySelector('[data-shape-id="shape:a"]').textContent`)
  await until(inSquare, text => text.includes('汉'), '方块里的字画出来')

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
    try {
      return await until(async () => (await shapesNow()).filter(shape => !before.has(shape.id)), shapes => shapes.length >= count, what)
    } catch (error) {
      // Whether it was refused, or never pressed: what the page said of it.
      const said = await shell.evaluate("return [...document.querySelectorAll('.hicanvas-toast, [role=menu]')].map(one => one.textContent)")
      throw new Error(`${error.message}\n页面上的提示和菜单：${JSON.stringify(said)}`)
    }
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
  const boardMenu = async () => {
    await shell.mouse('move', 700, 500)
    await shell.mouse('down', 700, 500, { modifiers: ['control'] })
    await shell.mouse('up', 700, 500, { modifiers: ['control'] })
    const row = await until(() => pressable(shell, '[role=menuitem]', '粘贴'), Boolean, '右键菜单打开')
    await shell.click(...row)
  }
  await shell.writeClipboard('右键菜单贴的字')
  const [byMenu] = await pasted(boardMenu, '右键菜单「粘贴」贴上别的应用的字')
  assert.ok(words(byMenu).includes('右键菜单贴的字'), `右键菜单贴上的字不对：${words(byMenu)}`)
  // A picture alone, as a screenshot is (#641): put on the board once, which is seen below.
  const wordsIn = (await shapesNow()).length
  await shell.writeClipboard({ png: syntheticPng(8, 48, 32).toString('base64') })
  assert.equal((await pasted(boardMenu, '右键菜单「粘贴」贴上别的应用的图片'))[0].type, 'image')
  // The page asking for the shell's paste with no click or key of the person's: refused, nothing pasted. Whether anything
  // was is seen after the picture dragged in below, which is put on the board after it (#884).
  await shell.writeClipboard('不该贴上的字')
  await wait(1200)
  const count = (await shapesNow()).length
  assert.equal(count, wordsIn + 1, '右键菜单贴一张图，贴上了不止一张')
  report.refused = await shell.evaluate(`try { await hiCanvasDesktop.paste(); return 'pasted' } catch (error) { return error.message }`)
  assert.notEqual(report.refused, 'pasted', '没人按，外壳也替页面粘贴了')
  assert.equal(await shell.evaluate('return clipboardAsked'), 0, '页面自己读了剪贴板（WebKit 会弹「粘贴」小按钮问人）')

  // Files dragged in from the Finder (#621): a picture is put on the board centred where it is let go,
  // two in a row; a file the board cannot take puts nothing there.
  const file = (name, bytes) => { const path = join(it.output, name); writeFileSync(path, bytes); return path }
  const one = file('dropped-a.png', syntheticPng(3, 64, 48)), two = file('dropped-b.png', syntheticPng(4, 64, 48))
  const [dropped] = await pasted(() => shell.drop(1000, 250, [one]), '从访达拖进一张图')
  assert.equal(dropped.type, 'image')
  assert.equal((await shapesNow()).length, count + 1, '没人按，页面也贴上了')
  const [left, , width] = await until(() => it.drawn(dropped.id), Boolean, '拖进的图画出来')
  report.droppedAt = Math.round(left + width / 2)
  assert.ok(Math.abs(report.droppedAt - 1000) <= 2, `拖进的图没有以松手处为中心：${report.droppedAt}`)
  assert.equal((await pasted(() => shell.drop(1000, 250, [one, two]), '从访达拖进两张图', 2)).length, 2)
  // Whether it did is seen at the end, a second and more after.
  const before = (await shapesNow()).length, given = performance.now()
  await shell.drop(1000, 250, [file('notes.txt', '不是图片')])

  // Tab walks the board's controls as in Electron's (#688): a toolbar button and a shape's link each get the
  // focus in turn. WebKit's Tab stops on fields only, unless the window lets it on links and controls.
  const url = 'https://hicanvas.invalid/tab-check', props = { w: 100, h: 80, url }
  await it.draw([{ type: 'create_shape', id: 'shape:linked', shapeType: 'geo', x: 700, y: 120, props }])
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

  await wait(Math.max(0, 1500 - (performance.now() - given)))
  assert.equal((await shapesNow()).length, before + 1, '拖进不能用的文件，画板上也放了东西')

  assert.deepEqual(it.told(), [], '外壳报了错')
  return report
}
