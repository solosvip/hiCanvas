// The strip at the bottom left and what it opens: the layers, the history, the search, the map, the paper, the zoom.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const rows = () => u.run(() => [...document.querySelectorAll('.st-drawer [role="treeitem"]')].map(one => one.textContent))

u.is('左下角', await u.names('.st-strip button'), ['画板底色', '图层', '搜索', '小地图', '缩放'])
await u.step('图层', async () => {
  const seen = await u.at('shape:bailu')
  await u.press('图层')
  await u.wait(500)
  await u.shot('layers')
  const now = await u.at('shape:bailu')
  u.is('打开时画面还在原来的地方', [Math.abs(now.x - seen.x) < 1, Math.abs(now.y - seen.y) < 1], [true, true])
  u.is('从上到下，画框里的缩进一层', await rows(), [
    '四张一套，版式不变 换景、换色、换字',
    '参考',
    '节气历 · 首页',
    '晨雾山林',
    '大雪',
    '白露',
    '大暑',
    '立春',
    '二十四节气 · 四张主视觉',
  ])
  await page.locator('.st-drawer [role="treeitem"]').nth(2).click()
  await u.wait(260)
  u.is('点画框里的图层就选中它', await u.chosen(), ['shape:app'])
})
await u.step('拖着换先后', async () => {
  const at = n => u.middle(page.locator('.st-drawer [role="treeitem"]').nth(n)),
    from = await at(7),
    to = await at(4)
  await u.drag(
    from,
    { x: to.x, y: to.y - 12 },
    {
      hold: async () => {
        await u.wait(200)
        await u.shot('drop-line')
        const line = await page.locator('.st-drop-line').boundingBox(),
          words = await page.locator('.st-drawer [role="treeitem"]').nth(4).boundingBox()
        u.is('落点线和那一层对齐', Boolean(line) && line.x > words.x && Math.abs(line.x + line.width - (words.x + words.width)) < 8, true)
      },
    },
  )
  u.is('立春到了大雪上面', (await rows()).slice(4, 8), ['立春', '大雪', '白露', '大暑'])
  await u.toBoard()
  await u.key('Meta+z', 1, 400)
  u.is('撤得回来', (await rows()).slice(4, 8), ['大雪', '白露', '大暑', '立春'])
})
await u.step('双击改名', async () => {
  await page.locator('.st-drawer [role="treeitem"]').nth(5).dblclick()
  await u.wait(260)
  await u.type('秋天')
  await u.key('Enter', 1, 300)
  u.is('改了', (await rows())[5], '秋天')
  u.is('没有进裁剪', await u.run(() => window.studio.current.get().interaction.state.get().croppingId ?? null), null)
  await u.toBoard()
  await u.key('Meta+z', 1, 400)
  u.is('撤得回来', (await rows())[5], '白露')
})
await u.step('查找', async () => {
  await u.key('Meta+f', 1, 300)
  await u.type('雪')
  await u.wait(260)
  await u.shot('find')
  u.is('只剩名字里有的', await rows(), ['大雪'])
  await u.clear()
  await u.type('没有这个')
  await u.wait(260)
  u.is('找不到就说', await page.locator('.st-drawer .st-none').innerText(), /没/)
  await u.key('Escape', 1, 260)
})
await u.step('历史', async () => {
  await page.getByRole('tab', { name: /历史/ }).click()
  await u.wait(260)
  await u.shot('history')
  await page.locator('.st-drawer').getByRole('button', { name: '收起', exact: true }).click()
  await u.wait(500)
  u.is('收起', await u.run(() => window.studio.ui.studio.ui.layers.get()), false)
})
await u.step('小地图', async () => {
  await u.press('小地图')
  await u.wait(400)
  await u.shot('map')
  const map = await page.locator('.st-map').boundingBox(),
    before = await u.camera()
  await page.mouse.click(map.x + 20, map.y + 20)
  await u.wait(500)
  u.is('点地图就过去', JSON.stringify(await u.camera()) !== JSON.stringify(before), true)
  await u.press('小地图')
})
await u.step('底色', async () => {
  const paper = () => u.run(() => getComputedStyle(document.querySelector('.st-canvas')).getPropertyValue('--st-board').trim()),
    before = await paper()
  await u.press('画板底色')
  await u.shot('paper')
  await page.getByRole('radio', { name: '宣纸' }).click()
  await u.wait(300)
  u.is('换成宣纸', [(await paper()) !== before, (await paper()).toLowerCase()], [true, '#f6f0e4'])
  await u.key('Escape', 1, 200)
})
await u.step('缩放', async () => {
  await u.press('缩放')
  await u.shot('zoom')
  await u.item('缩放到 100%')
  await u.wait(500)
  u.is('回到 100%', (await u.camera())[2], 1)
  await u.toBoard()
  await u.key('Meta+=', 1, 500)
  u.is('⌘+ 放大', (await u.camera())[2] > 1, true)
  await u.key('Shift+Digit1', 1, 800)
  u.is('⇧1 看全部', (await u.camera())[2] < 1, true)
})
await u.end()
