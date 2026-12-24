import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { pressable } from './renderer-preview/shell-rest.mjs'

// A page with a menu of two rows, `top` down it; a point outside the page has nothing under it.
function page(top) {
  const row = (text, y) => ({
    textContent: text, contains: other => other === text,
    getBoundingClientRect: () => ({ left: 100, top: y, width: 80, height: 30 }),
  })
  const rows = [row(' 粘贴样式 ', top), row('粘贴⌘V', top + 30)]
  const under = (x, y) => y < 0 ? null : rows.find(({ textContent }, i) => y >= top + i * 30 && y < top + i * 30 + 30)?.textContent
  return { querySelectorAll: () => rows, elementFromPoint: under }
}
// What the shell runs may wait (callAsyncJavaScript).
const AsyncFunction = (async () => {}).constructor
const shellOf = document => ({
  evaluate: async (script, args) => new AsyncFunction('document', ...Object.keys(args), script)(document, ...Object.values(args)),
})

test('真窗口里点菜单的一行：菜单还没摆到位时不点，露出来了才给出那一行的中间（#918）', async () => {
  assert.equal(await pressable(shellOf(page(-200)), '[role=menuitem]', '粘贴⌘V'), null)
  assert.deepEqual(await pressable(shellOf(page(40)), '[role=menuitem]', '粘贴⌘V'), [140, 85])
})

test('真窗口里点菜单的一行：还在挪位置时不点，停稳了才给（#948）', async () => {
  const menu = page(40), [row] = menu.querySelectorAll()
  let top = 20
  row.getBoundingClientRect = () => ({ left: 100, top: Math.min(top += 10, 40), width: 80, height: 30 })
  assert.equal(await pressable(shellOf(menu), '[role=menuitem]', '粘贴样式'), null)
  assert.deepEqual(await pressable(shellOf(menu), '[role=menuitem]', '粘贴样式'), [140, 55])
})

test('真窗口里按字找菜单的一行：开头对上就算，要整行一样的另说；没有就是没有（#918）', async () => {
  const shell = shellOf(page(40))
  assert.deepEqual(await pressable(shell, '[role=menuitem]', '粘贴'), [140, 55])
  assert.equal(await pressable(shell, '[role=menuitem]', '粘贴', { whole: true }), null)
  assert.deepEqual(await pressable(shell, '[role=menuitem]', '粘贴样式', { whole: true }), [140, 55])
})
