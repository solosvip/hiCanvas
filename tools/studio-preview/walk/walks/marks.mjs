// Marks with the mouse: another name for one, carried elsewhere, dropped outside, the little card, back and forth.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const chips = () => page.locator('.st-compose .st-write .st-chip'),
  words = async () => (await chips().allInnerTexts()).map(text => text.replace(/\s+/g, ''))
const seal = n => u.middle(page.locator('.st-seal[data-mark]').nth(n))
const plain = async () =>
  (await u.marks()).map(({ n, name, shapeId, x, y }) => ({ n, name, shapeId, x: Math.round(x * 100), y: Math.round(y * 100) }))
const named = async i => {
  await u.until(async () => (await u.marks())[i]?.name, 4000)
  await u.wait(150)
}

await u.step('标两处', async () => {
  await u.key('c')
  await u.click('shape:lichun', 0.7, 0.25, undefined, 700)
  await u.click('shape:dashu', 0.5, 0.35, undefined, 700)
  await u.key('Escape', 2)
  u.is(
    '两处都认出来了',
    (await u.marks()).map(({ name }) => name),
    ['太阳', '太阳'],
  )
})
await u.step('右键换一个认法', async () => {
  const { x, y } = await seal(0)
  await page.mouse.click(x, y, { button: 'right' })
  await u.wait(300)
  await u.shot('menu')
  await u.item('天空')
  u.is('点和输入框里的一起改', [(await u.marks())[0].name, (await words())[0]], ['天空', '1天空'])
})
await u.step('自己写一个名字', async () => {
  await chips().first().click()
  await u.wait(300)
  await page.getByText('换个说法…').click()
  await u.wait(300)
  await u.type('柳枝上面那块天')
  await u.key('Enter', 1, 300)
  u.is('写的用上了', [(await u.marks())[0].name, (await words())[0]], ['柳枝上面那块天', '1柳枝上面那块天'])
  await chips().first().click()
  await u.wait(300)
  await page.getByText('换个说法…').click()
  await u.wait(200)
  await u.type('不要')
  await u.key('Escape', 1, 300)
  u.is('写到一半按 Esc 不改，菜单也关了', [(await u.marks())[0].name, await page.locator('.st-mark-menu').count()], ['柳枝上面那块天', 0])
})
await u.step('拖到同一张图的别处', async () => {
  await u.drag(await seal(1), await u.at('shape:dashu', 0.4, 0.75), { hold: () => u.shot('carried') })
  await named(1)
  const [, two] = await plain()
  u.is('换了地方，重新认', [two.shapeId, two.x, two.y, two.name !== '太阳'], ['shape:dashu', 40, 75, true])
})
await u.step('拖到另一张图上', async () => {
  await u.drag(await seal(1), await u.at('shape:bailu', 0.35, 0.22))
  await named(1)
  const [, two] = await plain()
  u.is('跟着换到那张图，认成月亮', [two.n, two.shapeId, two.name], [2, 'shape:bailu', '月亮'])
})
await u.step('拖到图外面松手，回原处', async () => {
  const was = await plain()
  await u.drag(await seal(1), await u.empty(), { hold: () => u.shot('outside'), ms: 600 })
  u.is('回去了', await plain(), was)
})
await u.step('拖着按 Esc，不拖了', async () => {
  const was = await plain(),
    to = await u.at('shape:daxue')
  await u.drag(await seal(1), to, {
    ms: 600,
    hold: async () => {
      await page.keyboard.press('Escape')
      await u.wait(100)
      await page.mouse.move(to.x + 20, to.y, { steps: 3 })
    },
  })
  u.is('还在原处', await plain(), was)
})
await u.step('停在小标签上，出那张图和点', async () => {
  const { x, y } = await u.middle(chips().nth(1))
  await page.mouse.move(x, y, { steps: 4 })
  await u.wait(600)
  await u.shot('peek')
  const card = await page.locator('.st-peek').boundingBox()
  u.is('小卡在窗口里', Boolean(card) && card.x >= 0 && card.y >= 0 && card.x + card.width <= u.width && card.y + card.height <= u.height, true)
  u.is('画板上那一点也亮', await page.locator('.st-pin[data-lit]').count(), 1)
  await page.mouse.move(300, 40)
  await u.wait(300)
  u.is('移开就收', await page.locator('.st-peek').count(), 0)
})
await u.step('撤销、重做，两边一起', async () => {
  const { x, y } = await u.empty()
  await page.mouse.click(x, y)
  const was = await plain()
  await u.key('Meta+z', 1, 300)
  const back = await plain()
  u.is('退了一步，两边一样多', [JSON.stringify(back) !== JSON.stringify(was), (await words()).length], [true, back.length])
  await u.key('Shift+Meta+z', 1, 300)
  u.is('重做回来', await plain(), was)
})
await u.step('开着小标签的菜单打字，字接在它后面', async () => {
  await chips().first().click()
  await u.wait(500)
  await u.type('都换成夜里')
  await u.wait(300)
  u.is('一个字不落，先后不乱', await u.said(), '[1 柳枝上面那块天]都换成夜里[2 月亮]')
  u.is('菜单自己收了', await page.locator('.st-mark-menu').count(), 0)
})
await u.step('删一处', async () => {
  const { x, y } = await seal(0)
  await page.mouse.click(x, y)
  await u.wait(200)
  await u.key('Backspace', 1, 400)
  u.is('两边都只剩一处', [(await u.marks()).length, (await words()).length], [1, 1])
})
await u.end()
