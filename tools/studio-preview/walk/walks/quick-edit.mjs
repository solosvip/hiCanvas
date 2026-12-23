// The quick edit: over a picture and over a mark with Tab, by the little plate, and back again.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const open = () => page.locator('.st-quick').count()
const inView = async id => {
  const [a, b, box] = [await u.at(id, 0, 0), await u.at(id, 1, 1), await page.locator('.st-quick').boundingBox()]
  return { a, b, box }
}

await u.step('选中图按 Tab', async () => {
  await u.fit()
  await u.click('shape:bailu')
  await u.key('Tab', 1, 1000)
  await u.shot('quick')
  u.is('按这张图给三个建议', await u.names('.st-quick .st-idea'), ['把标题放大 20%', '把月亮换成太阳', '换成夜景'])
  const { a, b, box } = await inView('shape:bailu')
  u.is('图整张在上面，没被盖住', a.y >= 0 && b.y <= box.y, true)
  u.is('下面的框整个在画面里', box.y + box.height <= u.height, true)
  u.is('框在图的正下方', Math.abs(box.x + box.width / 2 - (a.x + b.x) / 2) <= 1, true)
  const tall = await u.run(() => parseFloat(getComputedStyle(document.querySelector('.st-app')).getPropertyValue('--st-quick-tall')))
  u.is('留给它的高正好是它的高', Math.abs(box.height - tall) <= 1, true)
})
await u.step('直接打字', async () => {
  await u.type('换成夜景')
  await u.shot('typed')
  await u.page.keyboard.press('Enter')
  await u.wait(300)
  await u.shot('sent')
  await u.idle()
  const { messages } = await u.chat()
  u.is('照说的做了', messages.at(-1).text, '换成夜里，新图在这一排的最右边，原图没动。')
  await u.shot('done')
})
await u.step('标注上按 Tab', async () => {
  await u.key('Escape', 1, 400)
  const p = await u.at('shape:bailu', 0.32, 0.24)
  await page.keyboard.down('Meta')
  await page.mouse.click(p.x, p.y)
  await page.keyboard.up('Meta')
  await u.wait(900)
  u.is(
    '⌘ 点图就标上了',
    (await u.marks()).map(({ name }) => name),
    ['月亮'],
  )
  await u.key('Tab', 1, 1000)
  await u.shot('mark')
  u.is('开在这一处上', await page.locator('.st-quick').innerText(), /月亮/)
})
await u.step('点外面回去', async () => {
  await page.mouse.click(30, 450)
  await u.wait(600)
  u.is('关了', await open(), 0)
})
await u.step('点「快捷编辑」小牌', async () => {
  await u.fit()
  await u.key('c')
  await u.click('shape:lichun', 0.7, 0.25, undefined, 800)
  await page.locator('.st-pill').first().click()
  await u.wait(900)
  u.is('打开了', await open(), 1)
  await u.key('Escape', 1, 500)
  u.is('Esc 关掉', await open(), 0)
})
await u.end()
