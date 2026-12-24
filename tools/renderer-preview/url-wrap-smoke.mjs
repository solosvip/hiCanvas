import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// #730: a web address wraps in the box it is edited in as it does on the board, and the hints that
// make it so are not there for the caret, the selection, copying, undo or composing. Run by
// ./text-editing-smoke.mjs; the page's side is ./url-wrap-probe.js. Keys and clicks are the browser's. The four
// editing keys the system itself answers (to a line's ends, all, undo) are pressed as each system has them (#893).
const editingKeys = process.platform === 'linux'
  ? { lineEnd: ['End'], lineStart: ['Home'], all: ['A', ['control']], undo: ['Z', ['control']] }
  : { lineEnd: ['Right', ['meta']], lineStart: ['Left', ['meta']], all: ['A', ['meta']], undo: ['Z', ['meta']] }
const WORDS = 'https://example.com/articles/canvas-guide 看完再说'

// Each part from a page of its own: all of them took 30 s in one (#918). The line by line comparison is one part for
// every kind of object the page's side has.
const kinds = ['note', 'text', 'geo', 'arrow']
export const urlWrapParts = Object.freeze({ ...Object.fromEntries(kinds.map(kind => [kind, `逐份比行 ${kind}`])),
  caret: '光标、选中和复制', typing: '打字、撤销和组字' })

export async function urlWrapSmoke(target, output, part) {
  const contents = target.webContents, report = {}
  const evaluate = code => contents.executeJavaScript(code)
  const probe = code => evaluate(`import('/tools/renderer-preview/url-wrap-probe.js').then(probe => ${code})`)
  const board = code => evaluate(`window.__URL_WRAP__.${code}`)
  const check = (value, message) => { if (!value) throw new Error(message) }
  const json = value => JSON.stringify(value)
  const equal = (got, wanted, what) => check(json(got) === json(wanted), `${what}：应为 ${json(wanted)}，实为 ${json(got)}`)
  const flush = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const key = async (keyCode, modifiers = []) => {
    for (const type of ['keyDown', 'keyUp']) contents.sendInputEvent({ type, keyCode, modifiers })
    await flush()
  }
  // The editor takes the focus a frame later and puts the caret where it knows it to be: a key pressed before that is
  // undone (#935).
  const place = async at => {
    await board(`place(${at})`)
    await flush()
  }
  const sameLines = async what => equal(await board('editorLines()'), await board('modelLines()'), `${what}：编辑框的行`)
  const open = async (words = WORDS) => {
    await board(`edit('note', ${JSON.stringify(words)})`)
    for (const end = Date.now() + 10000; !(await evaluate("Boolean(document.activeElement?.closest?.('[data-url-wrap] .tiptap'))")); await delay(20)) {
      check(Date.now() < end, '进入编辑后焦点没有进文字')
    }
  }

  if (kinds.includes(part)) {
    report.lines = await probe(`probe.compareUrlLines(${json(part)})`)
    await writeFile(join(output, `url-wrap-${part}.json`), JSON.stringify(report, null, 1))
    console.log(`URL_WRAP 网址 ${report.lines.total} 份，换行的 ${report.lines.wrapped} 份，和画板不同 ${report.lines.differing.length} 份`)
    check(report.lines.differing.length === 0, `编辑框和画板折行不同：${JSON.stringify(report.lines.differing.slice(0, 6))}`)
    return report
  }

  await probe('probe.openUrlWrapBoard().then(() => true)')
  if (part === 'typing') {
    await open()
    const first = (await board('modelLines()'))[0].length + 1
    const hints = await board('hints()'), inside = WORDS.indexOf('articles') + 4
    await place(inside + 1)
    contents.insertText('x'); await flush()
    equal(await board('words()'), `${WORDS.slice(0, inside)}x${WORDS.slice(inside)}`, '在网址中间打一个字')
    await sameLines('打字以后')
    await key(...editingKeys.undo)
    equal(await board('words()'), WORDS, '撤销后的字')
    equal(await board('hints()'), hints, '撤销后的换行提示')
    await sameLines('撤销以后')

    // Composing beside a hint: at the place the second line starts.
    await place(first)
    await contents.debugger.sendCommand('Input.imeSetComposition', { text: 'ni', selectionStart: 2, selectionEnd: 2 })
    await flush()
    await contents.debugger.sendCommand('Input.insertText', { text: '你' })
    await delay(150)
    await flush()
    equal(await board('words()'), `${WORDS.slice(0, first - 1)}你${WORDS.slice(first - 1)}`, '在换行处组字')
    await sameLines('组字以后')

    await open('')
    const typed = 'https://example.com/articles/canvas-guide'
    for (let i = 0; i < typed.length; i++) {
      contents.insertText(typed[i]); await flush()
      await sameLines(`打到第 ${i + 1} 个字`)
    }
    equal(await board('words()'), typed, '逐字打出的网址')
    await board('close()')
    return report
  }

  await open()
  await sameLines('便签里的网址')
  check(await board('hints()') >= 3, '网址便签里没有换行提示')
  const lines = await board('modelLines()'), first = lines[0].length + 1
  // One letter a press, over every hint: the places are the ones a box with no hints goes through.
  const walk = async (keyCode, modifiers, count) => {
    const seen = []
    for (let i = 0; i < count; i++) { await key(keyCode, modifiers); seen.push(await board('selection()')) }
    return seen
  }
  const to = first + lines[1].length + 3, steps = Array.from({ length: to - 1 }, (_, i) => i + 2)
  await place(1)
  equal((await walk('Right', [], steps.length)).map(at => at.head), steps, '右方向键一次走一个字')
  equal((await walk('Left', [], steps.length)).map(at => at.head), steps.map(at => to + 1 - at), '左方向键一次走一个字')
  const extended = await walk('Right', ['shift'], steps.length)
  equal([extended.map(at => at.anchor), extended.map(at => at.head)], [steps.map(() => 1), steps], 'Shift＋右方向键一次多选一个字')
  equal(await board('selected()'), WORDS.slice(0, steps.length), '按住 Shift 选中的字')
  await place(first + 2)
  await key(...editingKeys.lineEnd)
  equal((await board('selection()')).head, first + lines[1].length, '到这一行末尾')
  // Where a line ends the next one starts, and on Linux the caret there is that one's.
  if (process.platform === 'linux') await place(first + 2)
  await key(...editingKeys.lineStart)
  equal((await board('selection()')).head, first, '到这一行开头')
  await place(3)
  await key('Down')
  const below = (await board('selection()')).head
  check(below >= first && below <= first + lines[1].length, `下方向键没有到第二行：${below}`)

  await place(1)
  await key(...editingKeys.all)
  // A copy made in the page (#622): the account's real clipboard is never touched.
  const copied = await evaluate(`(() => { const data = new DataTransfer()
    document.querySelector('[data-url-wrap] .tiptap').dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: data }))
    return [data.getData('text/plain'), data.getData('text/html')] })()`)
  equal(copied[0], WORDS, '复制出来的字')
  check(copied[1].includes('canvas-guide') && !/<wbr|ProseMirror-widget|\u200b/.test(copied[1]), `复制出来的网页内容里多了东西：${copied[1]}`)

  const doubled = async () => {
    const at = await board(`pointAt(${WORDS.indexOf('articles') + 3})`)
    await contents.doubleClick(Math.round(at.x), Math.round(at.y), { clickCount: 2 })
    await flush()
    const picked = await board('selected()')
    check(picked && picked !== WORDS, `双击没有选中一个词：${JSON.stringify(picked)}`)
    return picked
  }
  await open()
  await place(1)
  const picked = await doubled()
  // The same words in a box with no width to keep, so with no hints.
  await board(`edit('text', ${JSON.stringify(WORDS)}, { props: { autoSize: true } })`)
  equal(await board('hints()'), 0, '不限宽的文字框不该有换行提示')
  await place(1)
  equal(picked, await doubled(), '双击选中的词和没有提示时一样')
  await board('close()')
  return report
}
