// What came back: holding to see the picture as it was, saying whether it was right, taking it home, once more; and the
// conversations before this one.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const agent = page.locator('.st-agent'),
  press = name => agent.getByRole('button', { name, exact: true }).first()
const title = () => agent.locator('h2').textContent()

await u.step('结果卡片', async () => {
  await u.choose('shape:bailu')
  await u.write('换成夜景，下点雪')
  await u.idle()
  await u.shot('result')
  u.is('就两样，都做了', (await u.chat()).messages.at(-1).text, /夜.*雪/s)
  const picture = agent.locator('.st-result img').first(),
    src = () => picture.getAttribute('src'),
    now = await src(),
    { x, y } = await u.middle(press('按住看原图'))
  await page.mouse.move(x, y)
  await page.mouse.down()
  await u.wait(300)
  await u.shot('held')
  const held = await agent.locator('.st-result').first().innerText()
  await page.mouse.up()
  await u.wait(200)
  u.is('按住时写着原图', held, /原图/)
  u.is('松开又是新图', await src(), now)
})
await u.step('有用、不对', async () => {
  const pressed = async () => [await press('有用').getAttribute('aria-pressed'), await press('不对').getAttribute('aria-pressed')]
  await press('有用').click()
  u.is('有用按下了', await pressed(), ['true', 'false'])
  await press('不对').click()
  u.is('换成不对', await pressed(), ['false', 'true'])
})
await u.step('下载、定位、再做一次', async () => {
  u.is('存下来的名字', await u.saved(() => press('下载').click()), /白露 · 改\.(jpg|png)$/)
  await u.choose()
  await press('在画板上看').click()
  await u.wait(700)
  const [id] = await u.chosen()
  u.is('在画板上找到它', await u.run(id => window.studio.current.get().picture(id)?.name, id), '白露 · 改')
  const before = await u.count()
  await press('再做一次').click()
  await u.idle()
  u.is('又多一张', (await u.count()) - before, 1)
  await u.shot('again')
})
await u.step('以前的对话', async () => {
  await u.press('新对话')
  await u.press('历史对话')
  await u.shot('chats')
  await page.locator('.st-chat-row button', { hasText: '四张海报的配色' }).click()
  await u.wait(300)
  u.is('打开旧的', await title(), '四张海报的配色')
  await u.press('历史对话')
  const row = page.locator('.st-chat-row', { hasText: '四张海报的配色' })
  await row.hover()
  await row.getByRole('button', { name: '删掉这段对话' }).click()
  await u.wait(300)
  const there = () => u.run(() => window.studio.agent.state.get().chats.some(one => one.title === '四张海报的配色'))
  u.is('删掉了', await there(), false)
  await page.locator('.st-toast').getByRole('button', { name: '撤销' }).click()
  await u.wait(300)
  u.is('撤得回来', await there(), true)
})
await u.end()
