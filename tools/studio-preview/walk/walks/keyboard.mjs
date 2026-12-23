// A whole piece of work without the mouse: choose in the layers, quick edit, a message with @, export, undo.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const more = before => u.until(async () => (await u.count()) > before, 12000)

await u.step('⌥L 打开图层，方向键走，空格选中', async () => {
  await u.key('Alt+l', 1, 500)
  u.is('焦点进了图层', await u.run(() => document.activeElement.getAttribute('role')), 'treeitem')
  await u.key('ArrowDown', 2)
  await u.key('Space', 1, 300)
  u.is('选中了一张图', await u.chosen(), ['shape:app'])
  await u.key('Alt+l', 1, 500)
  u.is('再按收起，回到画板，还选着', [await u.focus(), await u.chosen()], ['画板', ['shape:app']])
})
await u.step('Tab 开快捷编辑，写一句，回车', async () => {
  const before = await u.count()
  await u.key('Tab', 1, 500)
  await u.type('换成夜里')
  await u.shot('quick')
  await u.key('Enter')
  u.is('多出一张', Boolean(await more(before)), true)
  await u.idle()
  u.is('焦点回画板', await u.focus(), '画板')
})
await u.step('⌘J 到对话，@ 引用，发出去', async () => {
  await u.key('Meta+j', 1, 500)
  if (!(await u.run(() => window.studio.ui.studio.ui.agent.get()))) await u.key('Meta+j', 1, 500)
  await u.type('把 @')
  await u.wait(300)
  await u.key('ArrowDown')
  await u.key('Enter')
  await u.type(' 的标题换成红色')
  await u.shot('written')
  const before = await u.count()
  await u.key('Enter')
  u.is('又多一张', Boolean(await more(before)), true)
  await u.idle()
})
await u.step('⇧⌘E 导出', async () => {
  await u.key('Escape')
  await u.key('Shift+Meta+e', 1, 500)
  u.is('打开就在导出按钮上', await u.focus(), '导出')
  for (let i = 0; i < 8 && !/格式/.test(await u.focus()); i++) await u.tab(true)
  u.is('往回走得到格式', await u.focus(), '格式')
  await u.key('ArrowRight')
  for (let i = 0; i < 8 && (await u.focus()) !== '导出'; i++) await u.tab()
  u.is('存出一个 SVG', await u.saved(() => page.keyboard.press('Enter')), /\.svg$/)
  await u.wait(600)
  u.is('关掉后回画板', await u.focus(), '画板')
})
await u.step('⌘Z', async () => {
  const before = await u.count()
  await u.key('Meta+z', 1, 500)
  u.is('少了一张', await u.count(), before - 1)
})
await u.end()
