import assert from 'node:assert/strict'

// #730 in the Swift shell, with the system's own input method, which Playwright's WebKit has not:
// words composed on either side of a line-break hint, at the two ends of a wrapped address. Run by
// ./shell-input-check.mjs before anything else, on a note of its own that it takes away again.
const ADDRESS = 'https://example.com/articles/canvas-guide'
// The first line of the address in a note is `https://`: the hint there is at position 9.
const COMPOSED = 'https://你example.com/articles/canvas-guide'

export async function checkUrlComposing(it) {
  const { shell, until } = it
  const operate = async operation => {
    const { revision } = await it.api(`/api/canvas${it.board}`)
    const saved = await it.api(`/api/canvas/operations${it.board}`, 'POST', { expectedRevision: revision, operations: [operation] })
    assert.ok(saved.revision, `没写上：${JSON.stringify(saved)}`)
  }
  const editor = "document.querySelector('[data-canvas-text-editor] .tiptap')"
  const inEditor = () => shell.evaluate(`const at = ${editor}
    return Boolean(at && at.contains(document.activeElement))`)
  const words = () => shell.evaluate(`const state = ${editor}.editor.state
    return state.doc.textBetween(0, state.doc.content.size, '\\n')`)
  const head = () => shell.evaluate(`return ${editor}.editor.state.selection.head`)
  const place = position => shell.evaluate(`${editor}.editor.commands.setTextSelection(position)`, { position })
  const command = (key, code) => shell.press(key, code, ['command'])
  const sameLines = async what => {
    const shape = (await it.store())['shape:url']
    const [drawn, edited] = await shell.evaluate(`const probe = await import('/tools/renderer-preview/url-wrap-probe.js')
      const at = ${editor}
      return [probe.drawnLines(shape, at.editor.getJSON()), probe.renderedLines(at)]`, { shape })
    assert.deepEqual(edited, drawn, `${what}：编辑框和画板折行不同`)
  }

  await operate({ type: 'create_shape', id: 'shape:url', shapeType: 'note', x: 600, y: 300, text: ADDRESS })
  await until(() => it.drawn('shape:url'), Boolean, '画板收到网址便签')
  const [left, top, width] = await it.drawn('shape:url')
  // Into its words with a double click, the empty board pressed first; again, as the check's other double
  // click is, while a page still busy from opening gets the two too far apart to count (#733).
  for (let tries = 1; !await inEditor(); tries++) {
    assert.ok(tries <= 5, '双击网址便签没有进入文字编辑')
    await shell.click(700, 600)
    await shell.click(Math.round(left + width / 2), Math.round(top + width / 2), { count: 2 })
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  await sameLines('进入编辑')
  assert.ok(await shell.evaluate(`return ${editor}.querySelectorAll('wbr').length`) >= 3, '网址便签里没有换行提示')

  const composed = []
  await shell.evaluate(`window.composed = []
    for (const type of ['compositionstart', 'compositionupdate', 'compositionend'])
      addEventListener(type, event => composed.push(type + ' ' + event.data), true)`)
  // Once where the second line starts, once at the end of the first: the same place of the words, on
  // either side of the hint.
  for (const where of ['第二行开头', '第一行末尾']) {
    if (where === '第二行开头') await place(9)
    else {
      await place(1)
      await command('\uF703', 124)
      // The system moves the caret and the editor hears of it afterwards (#807).
      await until(head, at => at === 9, '⌘右到第一行末尾')
    }
    await shell.evaluate('window.composed.length = 0')
    await shell.ime('mark', 'ni', { selected: [0, 2] })
    await shell.ime('insert', '你')
    await until(words, text => text === COMPOSED, `${where}组字选定的字`)
    composed.push(await shell.evaluate('return window.composed'))
    await new Promise(resolve => setTimeout(resolve, 200))
    await sameLines(`${where}组字以后`)
    await command('z', 6)
    await until(words, text => text === ADDRESS, `${where}撤销组字`)
    await sameLines(`${where}撤销以后`)
  }
  assert.deepEqual(composed, Array(2).fill(['compositionstart ', 'compositionupdate ni', 'compositionend 你']))

  await shell.press('\u001b', 53)
  await until(async () => !await shell.evaluate(`return Boolean(${editor})`), Boolean, '按 Esc 结束网址便签的编辑')
  await operate({ type: 'delete', ids: ['shape:url'] })
  await until(it.shapes, count => count === 2, '删掉网址便签')
  // Loaded again, so that nothing of this is left to be undone by what follows.
  await shell.evaluate('window.hiCanvasNotReloaded = true')
  await command('r', 15)
  await until(() => shell.evaluate('return window.hiCanvasNotReloaded === true'), still => !still, '重新加载')
  await until(it.shapes, count => count === 2, '重新加载后画出两个方块')
  return composed
}
