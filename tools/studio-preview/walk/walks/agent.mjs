// The conversation at its real pace: the steps, one more behind it, stopping, trying again.
import { start } from '../stage.mjs'

// Slowed: a shot and its checks take seconds on a busy machine, and the first job must still be going after them.
const u = await start({ quick: false, ask: 'slow' }),
  { page } = u
const now = async () => {
  const { messages, queue, working, title } = await u.chat()
  return { title, n: messages.length, last: messages.at(-1)?.state ?? null, queue, working }
}

await u.step('发一句，看过程', async () => {
  await u.click('shape:daxue')
  await u.write('换成夜景，再亮一点')
  await u.wait(500)
  await u.shot('working')
  u.is('在做', await now(), { title: '大雪 换成夜景，再亮一点', n: 2, last: 'working', queue: 0, working: true })
  await page.locator('.st-making').first().waitFor({ timeout: 6000 })
  await u.shot('making')
  u.is('画板上有个等着的位置', await page.locator('.st-making').count(), 1)
})
await u.step('再写一句，排在后面', async () => {
  await u.write('下点雪')
  await u.wait(200)
  await u.shot('queued')
  const { last, queue, n } = await now()
  u.is('排着', [n, last, queue], [4, 'queued', 1])
})
await u.step('停下前一句，后一句接着做', async () => {
  await u.press('停下')
  await u.wait(300)
  await u.shot('stopped')
  const { messages, queue } = await u.chat()
  u.is('前一句停了，后一句在做', [messages[1].state, messages[3].state, queue], ['stopped', 'working', 0])
  await u.idle()
  u.is('做完了', (await u.chat()).messages.at(-1).text, '下起雪，新图在「大雪」右边，原图没动。')
  await u.shot('done')
})
await u.step('停下的能再试一次', async () => {
  const before = await u.count()
  await page.locator('.st-agent').getByRole('button', { name: '再试一次' }).first().click()
  await u.idle()
  u.is('多了一张', (await u.count()) - before, 1)
})
await u.step('问一句就回答一句', async () => {
  await u.key('Escape')
  await u.choose()
  const before = await u.count()
  await u.write('这几张海报的标题用的是什么字体？')
  await u.idle()
  const { messages } = await u.chat()
  u.is('说的是字体', messages.at(-1).text, /宋体/)
  u.is('没有动画板', await u.count(), before)
  await u.shot('answered')
})
await u.end()
