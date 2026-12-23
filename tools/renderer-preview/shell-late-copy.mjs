import assert from 'node:assert/strict'

// #835: what is copied reaches the page late, as large pictures do, or the picture of the board takes long to draw.
// WebKit lets the page put it on the clipboard only for a while after the person's key, so the shell runs that in
// the page (src/new-editor/as-pressed.js); and the edit menu's 剪切, which comes with no key, waits its turn behind an
// undo still on its way as ⌘X does; and ⌘V pressed while the copy is still on its way pastes that copy, not what the
// clipboard had before. On the board of the check that runs it (./shell-input-check.mjs), two boxes, which are there
// again at the end. How late: without the shell's help a copy of objects 1.6 seconds after the key
// was refused, and a picture six seconds after it, though not one three seconds after.
const LATE = 1600, LONG = 7000
// What WebKit keeps of a page's copy for the page's own origin, the board's objects in it as they are.
const boardsOwn = 'com.apple.WebKit.custom-pasteboard-data'

export async function checkLateCopy(it, { press, onBoard, shapesSaved }) {
  const { shell, until } = it
  // The service's answers to `path` reach the page so much later, until `quick`.
  const slow = path => shell.evaluate(`
    const own = window.ownFetch ??= window.fetch
    window.fetch = async (...args) => {
      const answer = await own(...args)
      if (String(args[0]?.url ?? args[0]).includes(path)) await new Promise(done => setTimeout(done, late))
      return answer
    }`, { path, late: LATE })
  const quick = () => shell.evaluate('window.fetch = window.ownFetch')
  const onClipboard = what => until(() => shell.clipboard(), board => board.types.includes(boardsOwn), what)

  await onBoard()
  await shell.writeClipboard('')
  await press('a', 0, ['command'])
  await slow('/api/canvas/clipboard/copy')
  await press('c', 8, ['command'])
  await onClipboard('要复制的内容晚了 1.6 秒才到，⌘C 照样放上剪贴板')
  assert.equal(await shell.evaluate(`return document.body.innerText.includes('再复制一次')`), false, '放上了还请人再复制一次')

  // ⌘C and ⌘V one right after the other, the clipboard holding a word from before.
  await shell.writeClipboard('原来的字')
  await press('c', 8, ['command'])
  await press('v', 9, ['command'])
  await until(shapesSaved, n => n === 4, '复制还没到就按 ⌘V：到了以后贴上刚复制的两个方块')
  await until(it.shapes, n => n === 4, '页面上四个方块')
  await press('z', 6, ['command'])
  await until(shapesSaved, n => n === 2, '⌘Z 撤销粘贴')
  await until(it.shapes, n => n === 2, '页面上还是两个方块')
  await quick()
  // An undo leaves nothing chosen.
  await press('a', 0, ['command'])

  // ⌘⇧C, the PNG encoded late.
  await shell.writeClipboard('')
  await shell.evaluate(`
    const own = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (done, ...rest) {
      HTMLCanvasElement.prototype.toBlob = own
      own.call(this, blob => setTimeout(done, late, blob), ...rest)
    }`, { late: LONG })
  await press('C', 8, ['command', 'shift'])
  await until(() => shell.clipboard(), board => board.png, '画图用了 7 秒，⌘⇧C 照样把图放上剪贴板')

  // Both cut, and the undo that brings them back answered late: chosen and cut from the menu meanwhile.
  await press('x', 7, ['command'])
  await until(shapesSaved, n => n === 0, '⌘X 剪掉两个方块')
  await shell.writeClipboard('')
  await slow('/api/canvas/undo')
  await press('z', 6, ['command'])
  // A menu's command overtakes a key that is still on its way to the page, as no hand could: WebKit gives the page one
  // key at a time, each once the one before is answered.
  await shell.evaluate(`window.addEventListener('keydown', event => { if (event.key === 'a') window.allChosen = true }, true)`)
  await press('a', 0, ['command'])
  await until(() => shell.evaluate('return window.allChosen === true'), Boolean, '⌘A 到了页面')
  await shell.perform(['编辑', '剪切'])
  await onClipboard('撤销还没回来时点菜单「剪切」：回来后照做，放上剪贴板')
  await until(shapesSaved, n => n === 0, '菜单「剪切」剪掉撤销回来的两个方块')
  await quick()
  await press('z', 6, ['command'])
  await until(shapesSaved, n => n === 2, '⌘Z 撤销菜单的剪切')
  await until(it.shapes, n => n === 2, '页面上两个方块回来')
}
