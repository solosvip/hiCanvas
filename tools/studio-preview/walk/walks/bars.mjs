// The bar over what is chosen, for each kind of thing.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const bar = () => u.names('.st-bar button')
const words = ['颜色', '字体', '大小', '靠左', '居中', '靠右']

await u.step('图片', async () => {
  await u.click('shape:dashu')
  u.is('图片的条', await bar(), ['快捷编辑', '变清晰', '去背景', '裁剪', '调色', '更多'])
  await u.press('更多')
  await u.shot('more')
  u.is('更多里', await u.menu(), /拆分图层.*扩图.*改文字.*换一张图.*左右翻转.*上下翻转/)
  await u.key('Escape', 2)
})
for (const [name, id] of [
  ['文字', 'shape:heading'],
  ['便签', 'shape:brief'],
])
  await u.step(name, async () => {
    await u.click(id)
    u.is(`${name}的条`, await bar(), words)
    await u.key('Escape')
  })
await u.step('画框', async () => {
  const p = await u.at('shape:refs', 0, 0)
  await page.mouse.click(p.x + 10, p.y - 14)
  await u.wait(260)
  u.is('点名字选中画框', await u.chosen(), ['shape:refs'])
  u.is('画框的条', await bar(), ['发给智能体', '贴合内容', '拆掉画框', '合成一张图', '导出'])
  await u.key('Escape')
})
await u.step('多选', async () => {
  await u.click('shape:lichun')
  await page.keyboard.down('Shift')
  await u.click('shape:dashu')
  await page.keyboard.up('Shift')
  u.is('选了两张', await u.chosen(), ['shape:lichun', 'shape:dashu'])
  u.is('多选的条', await bar(), ['发给智能体', '对齐', '整理', '编组', '合成一张图', '导出'])
  await u.key('Escape')
})
await u.step('调色', async () => {
  const now = async () => (await u.run(() => window.studio.current.get().picture('shape:dashu'))).src,
    before = await now()
  const turn = async () => {
    await u.press('调色')
    await page.locator('.st-tune input[type="range"]').first().focus()
    await u.key('ArrowRight', 12, 60)
    await u.wait(900)
  }
  await u.click('shape:dashu')
  await turn()
  await u.shot('tune')
  await u.key('Escape', 1, 300)
  u.is('没点「用上」就关掉，图还是原来的', (await now()) === before, true)
  await turn()
  await u.press('用上')
  await u.wait(600)
  await u.shot('tuned')
  u.is('点「用上」，画面真的变了', (await now()) !== before, true)
  await u.press('调色')
  const from = await u.run(() => window.studio.ui.studio.ui.tuning.get()?.src)
  u.is('再调一次，从调好的那张调起', from === (await now()), true)
  await u.key('Escape', 1, 300)
  await u.toBoard()
  await u.key('Meta+z', 1, 500)
  u.is('撤得回来', (await now()) === before, true)
})
await u.step('裁剪', async () => {
  await u.click('shape:dashu')
  await u.press('裁剪')
  await u.wait(300)
  await u.shot('crop')
  u.is('裁剪的条', await bar(), ['缩小（按不动）', '放大', '比例', '还原', '完成'])
  await u.press('比例')
  await u.item('1:1')
  await u.press('完成')
  await u.wait(300)
  const { props } = (await u.shapes()).find(({ id }) => id === 'shape:dashu')
  u.is('裁成了方的', Math.abs(props.w - props.h) < 1, true)
  await u.key('Meta+z', 1, 400)
})
await u.end()
