// Notices one over another, and the hints of the buttons.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
await u.step('四条提示一起来', async () => {
  await u.run(() => {
    const { toast } = window.studio.ui.studio
    toast({ tone: 'good', text: '存好了' })
    toast({ text: '去掉了一张', label: '放回去', action: () => (window.did = true) })
    toast({ tone: 'warn', text: '这张图读不出来，换一张试试' })
    toast({ text: '这里没有图片' })
  })
  await u.wait(400)
  await u.shot('toasts')
  const boxes = await u.run(() =>
    [...document.querySelectorAll('.st-toast')]
      .map(one => one.getBoundingClientRect())
      .map(({ top, bottom, left, right }) => ({ top, bottom, middle: (left + right) / 2 }))
      .sort((a, b) => a.top - b.top),
  )
  u.is('不叠在一起', boxes.length > 1 && boxes.every((one, i) => !i || one.top >= boxes[i - 1].bottom), true)
  u.is(
    '都在一条中线上',
    boxes.every(one => Math.abs(one.middle - boxes[0].middle) <= 0.5),
    true,
  )
  await page.getByRole('button', { name: '放回去' }).click()
  await u.wait(400)
  u.is('按下有用，那条收走', [await u.run(() => window.did), await page.locator('.st-toast', { hasText: '去掉了一张' }).count()], [true, 0])
  u.is('都自己走了', Boolean(await u.until(async () => (await page.locator('.st-toast').count()) === 0, 8000)), true)
})
await u.step('停在工具上，说名字和快捷键', async () => {
  const tip = page.locator('.ui-tooltip')
  await page.mouse.move(400, 300)
  await u.button('画框').hover()
  await u.wait(300)
  u.is('路过不出来', await tip.count(), 0)
  await u.wait(800)
  await u.shot('tip')
  u.is('停一会儿就出来', await tip.first().innerText(), /画框\s*F/)
  const box = await tip.first().boundingBox(),
    button = await u.button('画框').boundingBox()
  u.is('在按钮正上方', [Math.abs(box.x + box.width / 2 - button.x - button.width / 2) <= 1, box.y + box.height <= button.y], [true, true])
})
await u.end()
