// Boards: a new one, its name, back to the first; the three ways to begin; copying, taking away and putting back.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const boards = () => u.run(() => window.studio.host.boards.list.get().map(one => one.name.get())),
  here = () => u.run(() => window.studio.current.get().name.get())
const hello = page.getByText('从一张图开始')
const menu = async name => {
  await u.press('hiCanvas 菜单')
  await u.item(name)
  await u.wait(700)
}

await u.step('新建一块', async () => {
  const camera = await u.camera()
  await menu('新建画板')
  await u.shot('new')
  u.is('空的，有起手', [await here(), await u.count(), await hello.isVisible()], ['未命名画板', 0, true])
  await u.press('改画板名字')
  await u.clear()
  await u.type('春日海报')
  await u.key('Enter', 1, 200)
  u.is('改名', await here(), '春日海报')
  await u.toBoard()
  await u.key('r')
  await u.drag({ x: 300, y: 300 }, { x: 520, y: 470 })
  u.is('画了东西，起手就收了', await hello.isVisible(), false)
  u.is('画出来是干净的线', (await u.shapes())[0].props.dash, 'solid')
  await u.press('换一块画板')
  await u.item('二十四节气')
  await u.wait(900)
  u.is('回来还是原来的画面', [await here(), await u.camera()], ['二十四节气 · 2027', camera])
})
await u.step('从结果库挑一张', async () => {
  await menu('新建画板')
  await page.locator('.st-way', { hasText: '从结果库挑' }).click()
  await u.wait(500)
  await u.shot('empty-library')
  await page.locator('.st-kept').first().hover()
  await page
    .getByRole('button', { name: /放到画板上/ })
    .first()
    .click()
  await u.wait(900)
  await u.shot('placed')
  u.is('放上来了', await u.count(), 1)
  await u.key('Escape', 1, 300)
})
await u.step('说一句话', async () => {
  await menu('新建画板')
  await page.locator('.st-way', { hasText: '说一句话' }).click()
  await u.wait(300)
  await u.type('做一张冬天的海报')
  u.is('字进了对话', await u.said(), '做一张冬天的海报')
  await u.key('Enter')
  await u.idle()
  u.is(
    '画出第一张',
    (await u.shapes()).map(({ type }) => type),
    ['image'],
  )
  await u.shot('first')
})
await u.step('所有画板', async () => {
  await menu('所有画板')
  await u.shot('all')
  const n = (await boards()).length,
    window = page.locator('.ui-dialog')
  await window.getByRole('button', { name: '复制' }).first().click()
  await u.wait(500)
  u.is('复制多一块，窗口关了，已经在看副本', [(await boards()).length, await window.count()], [n + 1, 0])
  await menu('所有画板')
  await window.getByRole('button', { name: '删除' }).first().click()
  await u.wait(400)
  await u.shot('removed')
  u.is('删掉少一块', (await boards()).length, n)
  await page.getByRole('button', { name: '放回来' }).click()
  await u.wait(700)
  u.is('放得回来', (await boards()).length, n + 1)
  await u.key('Escape', 2, 200)
})
await u.step('走远了能回来', async () => {
  await u.press('换一块画板')
  await u.item('二十四节气')
  await u.wait(900)
  await page.mouse.move(600, 400)
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 900)
  await u.wait(600)
  await u.shot('away')
  const away = page.getByText('这里没有内容')
  u.is('说这里没有内容', await away.isVisible(), true)
  await page.getByRole('button', { name: '回到内容' }).click()
  await u.wait(900)
  u.is('回来了', await away.isVisible(), false)
})
await u.end()
