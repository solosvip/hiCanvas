// The whole of it once: two marks on a poster, a sentence between them, the picture that comes back.
import { start } from '../stage.mjs'

const u = await start()
await u.step('标两处', async () => {
  await u.key('c')
  const p = await u.at('shape:lichun', 0.7, 0.25)
  await u.page.mouse.move(p.x, p.y, { steps: 4 })
  await u.wait(500)
  await u.shot('1-hint')
  await u.page.mouse.click(p.x, p.y)
  await u.wait(120)
  await u.shot('2-stamp')
  await u.wait(800)
  await u.click('shape:lichun', 0.28, 0.86, undefined, 900)
  u.is('认出了点的是什么，按先后进输入框', await u.said(), '[1 太阳][2 标题]')
})
await u.step('接着写一句，发出去', async () => {
  await u.page.click('.st-compose .st-write')
  await u.page.keyboard.press('End')
  await u.type('换成月亮，标题放大 20%')
  u.is('写的字接在标注后面', await u.said(), '[1 太阳][2 标题]换成月亮，标题放大 20%')
  await u.page.keyboard.press('Enter')
  await u.wait(250)
  await u.shot('3-working')
  await u.idle()
  await u.shot('4-done')
})
await u.step('改好的图', async () => {
  const { messages, title } = await u.chat(),
    last = messages.at(-1)
  u.is('标题只取写的话，不堆标注名', title, '换成月亮，标题放大 20%')
  u.is('做完了', last.state, 'done')
  u.is('照两处分别说清改了什么', last.text, '改好了，新图在这一排的最右边，原图没动。\n- ① 太阳换成月亮\n- 标题放大到 120%')
  u.is(
    '过程有三步',
    last.steps.map(({ label }) => label),
    ['看了「立春」', '想好了，要改 2 处', '出了图'],
  )
  u.is(
    '出了一张',
    last.results.map(({ name }) => name),
    ['立春 · 改'],
  )
  u.is('发出去以后标注收走', (await u.marks()).length, 0)
  u.is('画板的步骤', await u.steps(), ['标注了第 1 处', '标注了第 2 处', '标注发给了智能体', '放上改好的图'])
})
await u.end()
