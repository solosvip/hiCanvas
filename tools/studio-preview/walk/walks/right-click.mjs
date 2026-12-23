// The menu of the right button: each row of it does what it says.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const one = async () => (await u.shapes()).find(({ id }) => id === 'shape:dashu')
const menu = async () => {
  const { x, y } = await u.at('shape:dashu')
  await page.mouse.click(x, y, { button: 'right' })
  await u.wait(300)
}
await u.fit()
await u.step('图上的', async () => {
  await menu()
  await u.shot('picture')
  u.is('十四行', await u.menu(), [
    '发给智能体',
    '快捷编辑Tab',
    '剪切⌘X',
    '复制⌘C',
    '粘贴⌘V',
    '再制一份⌘D',
    '上下顺序',
    '改名',
    '隐藏',
    '锁定⇧L',
    '复制为图片⌘⇧C',
    '导出…',
    '下载原图',
    '删除⌫',
  ])
  const made = await u.made(() => u.item('再制一份'))
  u.is('再制一份，选中的是新的', [made.length, await u.chosen()], [1, made.map(({ id }) => id)])
  await u.key('Backspace', 1, 300)
})
await u.step('锁定', async () => {
  await menu()
  await u.item('锁定')
  u.is('锁上了', (await one()).isLocked, true)
  await menu()
  await u.shot('locked')
  await u.item('解锁')
  u.is('解开了', (await one()).isLocked, false)
})
await u.step('上下顺序', async () => {
  const was = (await one()).index
  await menu()
  await u.row('上下顺序').hover()
  await u.wait(400)
  await u.shot('order')
  await u.item('移到最上')
  u.is('到了最上', (await one()).index > was, true)
})
await u.step('隐藏、剪切，都撤得回来', async () => {
  await menu()
  await u.item('隐藏')
  u.is('看不见了', (await one()).opacity, 0)
  await u.key('Meta+z', 1, 400)
  u.is('又看得见', (await one()).opacity, 1)
  await menu()
  await u.item('剪切')
  u.is('剪掉了', Boolean(await one()), false)
  await u.key('Meta+z', 1, 400)
  u.is('回来了', Boolean(await one()), true)
})
await u.step('改名', async () => {
  await menu()
  await u.item('改名')
  await u.wait(500)
  u.is('图层打开，正等着写', await u.focus(), '改名')
  await u.type('荷塘')
  await u.key('Enter', 1, 300)
  u.is('改了', await u.run(() => window.studio.current.get().picture('shape:dashu').name), '荷塘')
  await page.locator('.st-drawer').getByRole('button', { name: '收起', exact: true }).click()
  await u.wait(500)
})
await u.step('复制成图片', async () => {
  await menu()
  await u.item('复制为图片')
  await u.wait(1500)
  u.is('说一声', (await u.toasts()).join(), /复制成图片了/)
})
await u.step('空处的', async () => {
  await u.key('Escape')
  const { x, y } = await u.empty()
  await page.mouse.click(x, y)
  await page.mouse.click(x, y, { button: 'right' })
  await u.wait(300)
  await u.shot('blank')
  u.is('五行', await u.menu(), ['粘贴⌘V', '放图片⌘U', '全选⌘A', '看全部内容⇧1', '导出…'])
  await u.key('Escape')
})
await u.step('空处双击', async () => {
  const { x, y } = await u.empty()
  const made = await u.made(async () => (await page.mouse.dblclick(x, y), await u.wait(400)))
  await u.shot('create')
  u.is('六样，没有顺手放出文字', [await u.menu(), made.length], [['文字T', '放图片⌘U', 'AI 图片A', '画框F', '便签N', '粘贴⌘V'], 0])
  const note = await u.made(async () => (await u.item('便签'), await u.wait(300)))
  u.is(
    '选便签就在这里放一张',
    note.map(({ type }) => type),
    ['note'],
  )
})
await u.end()
