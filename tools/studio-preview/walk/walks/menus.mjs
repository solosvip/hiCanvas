// The menu of the logo, the boards beside the title, and the windows.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const windows = () => page.locator('[role="dialog"]').count()

await u.step('标志菜单', async () => {
  await page.locator('.st-brand').click()
  await u.wait(260)
  await u.shot('logo')
  u.is('十一行', await u.menu(), [
    '所有画板',
    '新建画板',
    '复制这块画板',
    '图片结果库',
    '模型设置',
    '导出⌘⇧E',
    '编辑',
    '查看',
    '外观',
    '偏好设置⌘,',
    '键盘快捷键?',
  ])
  const box = await page.locator('[role="menu"]').first().boundingBox()
  await page.getByRole('menuitem', { name: '查看' }).hover()
  await u.wait(500)
  await u.shot('logo-view')
  const sub = await page.locator('[role="menu"]').nth(1).boundingBox()
  u.is('子菜单从这一级的边外面开始，不盖住行里的字', sub.x >= box.x + box.width - 1, true)
  await u.key('Escape', 2)
})
await u.step('设置', async () => {
  await u.key('Meta+,', 1, 400)
  await u.shot('settings')
  u.is('两页', await u.names('[role="dialog"] [role="tab"]'), ['通用', '模型'])
  await u.key('Escape', 1, 300)
  u.is('Esc 关掉', await windows(), 0)
})
for (const [name, open, words] of [
  ['快捷键', () => u.key('Shift+?', 1, 400), /键盘快捷键/],
  ['图片结果库', async () => (await page.locator('.st-brand').click(), await u.wait(200), await u.item('图片结果库')), /立春.*大暑.*白露/s],
  ['所有画板', async () => (await page.locator('.st-brand').click(), await u.wait(200), await u.item('所有画板')), /二十四节气 · 2027/],
  ['导出', () => u.key('Meta+Shift+e', 1, 400), /导出什么/],
])
  await u.step(name, async () => {
    await open()
    await u.wait(300)
    await u.shot(name)
    const box = await page.locator('.ui-dialog').boundingBox()
    u.is(`${name}开了`, await page.locator('.ui-dialog').innerText(), words)
    u.is('整个窗口都在画面里', box.x >= 0 && box.y >= 0 && box.x + box.width <= u.width && box.y + box.height <= u.height, true)
    u.is('左右居中', Math.abs(box.x + box.width / 2 - u.width / 2) <= 0.5, true)
    await u.key('Escape', 1, 300)
    u.is('Esc 关掉', await windows(), 0)
  })
await u.step('结果库里找', async () => {
  await page.locator('.st-brand').click()
  await u.wait(200)
  await u.item('图片结果库')
  await page.locator('.ui-dialog input').first().fill('露')
  await u.wait(300)
  u.is('只剩白露', await page.locator('.st-kept').count(), 1)
  await page.locator('.ui-dialog input').first().fill('没有')
  await u.wait(300)
  await u.shot('library-none')
  u.is('找不到就说', await page.locator('.ui-dialog').innerText(), /没/)
  await u.key('Escape', 2, 300)
})
await u.step('标题旁边', async () => {
  await u.press('换一块画板')
  await u.shot('boards')
  u.is('最近的画板', await u.menu(), ['二十四节气 · 2027正在看', '晨雾 · 竖版封面昨天', '节气历 App3 天前', '新建画板', '查看全部'])
  await u.key('Escape')
})
await u.end()
