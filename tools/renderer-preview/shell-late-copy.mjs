import assert from 'node:assert/strict'

// #835: what is copied reaches the page late, as large pictures do, or the picture of the board takes long to draw.
// WebKit lets the page put it on the clipboard only for a while after the person's key, so the shell runs that in
// the page (src/new-editor/as-pressed.js); and the edit menu's 剪切, which comes with no key, waits its turn behind an
// undo still on its way as ⌘X does. On the board of the check that runs it (./shell-input-check.mjs), two boxes,
// which are there again at the end. How late: without the shell's help a copy of objects 1.6 seconds after the key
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
  await quick()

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
  await press('a', 0, ['command'])
  await shell.perform(['编辑', '剪切'])
  await onClipboard('撤销还没回来时点菜单「剪切」：回来后照做，放上剪贴板')
  await until(shapesSaved, n => n === 0, '菜单「剪切」剪掉撤销回来的两个方块')
  await quick()
  await press('z', 6, ['command'])
  await until(shapesSaved, n => n === 2, '⌘Z 撤销菜单的剪切')
  await until(it.shapes, n => n === 2, '页面上两个方块回来')
}
