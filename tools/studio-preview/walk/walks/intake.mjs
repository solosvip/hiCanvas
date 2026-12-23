// Bringing files in: picked, dragged, pasted, into a frame, into the message; what cannot go in; another picture in place.
import { readFileSync } from 'node:fs'
import { samples } from '../samples.mjs'
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u,
  { file, picked, send } = await samples(page)
const pick = async (open, ...names) => {
  const [box] = await Promise.all([page.waitForEvent('filechooser'), open()])
  await box.setFiles(picked(...names))
  await u.wait(1200)
}
const sides = ({ props }) => (props.w / props.h).toFixed(2)

await u.step('从工具条选两张', async () => {
  const made = await u.made(() => pick(() => u.press('放图片'), '横图', '竖图'))
  u.is('各自的比例', made.map(sides).sort(), ['0.67', '2.40'])
  u.is('选中了新放的', (await u.chosen()).length, 2)
  await u.shot('picked')
})
await u.step('拖进来', async () => {
  await u.key('Escape')
  await u.fit()
  await send('dragenter', ['界面'], 300, 300)
  await send('dragover', ['界面'], 300, 300)
  await u.wait(260)
  await u.shot('over')
  u.is('提示松手', await page.getByText('松手放到画板上').isVisible(), true)
  const made = await u.made(async () => (await send('drop', ['界面'], 420, 420), await u.wait(1200))),
    middle = await u.at(made[0].id)
  u.is('放了一张，中心就在松手的地方', [made.length, Math.round(middle.x), Math.round(middle.y)], [1, 420, 420])
  u.is('提示收了', await page.getByText('松手放到画板上').isVisible(), false)
})
await u.step('粘贴', async () => {
  await u.toBoard()
  const made = await u.made(async () => (await send('paste', ['竖图']), await u.wait(1200)))
  u.is('贴了一张', made.map(sides), ['0.67'])
})
for (const [name, want] of [
  ['图标', ['image', 200, 200]],
  ['影片', ['video', 800, 450]],
])
  await u.step(name, async () => {
    const made = await u.made(async () => (await send('drop', [name], 420, 700), await u.wait(1800)))
    u.is(`${file(name).name} 放进来了`, made.map(({ type, props }) => [type, props.w, props.h]).flat(), want)
    await u.key('Meta+z', 1, 300)
  })
await u.step('放不了的', async () => {
  const spare = await u.empty()
  u.is('没放', await u.made(async () => (await send('drop', ['说明'], 420, 420), await u.wait(700))), [])
  u.is('说清楚', (await u.toasts()).at(-1), /这里能放图片和影片/)
  await u.shot('refused')
  const made = await u.made(async () => (await send('drop', ['说明', '竖图'], spare.x, spare.y), await u.wait(1300)))
  u.is('能放的照放', made.length, 1)
  u.is('也说清楚', (await u.toasts()).at(-1), /有 1 个放不进来/)
  await u.key('Meta+z', 1, 300)
})
await u.step('拖进画框', async () => {
  await u.fit()
  const { x, y } = await u.at('shape:refs', 0.97, 0.9),
    made = await u.made(async () => (await send('drop', ['界面'], x, y), await u.wait(1300)))
  u.is(
    '进了画框',
    made.map(({ parentId }) => parentId),
    ['shape:refs'],
  )
  await u.key('Meta+z', 1, 300)
})
await u.step('拖进对话', async () => {
  const box = await page.locator('.st-agent').boundingBox(),
    x = Math.round(box.x + box.width / 2),
    y = Math.round(box.y + box.height * 0.7)
  await send('dragenter', ['横图'], x, y)
  await send('dragover', ['横图'], x, y)
  await u.wait(260)
  await u.shot('over-talk')
  const made = await u.made(async () => (await send('drop', ['横图'], x, y), await u.wait(1600)))
  u.is('放在画板上，也进了这句话', [made.length, await u.said()], [1, '[图 横图]'])
  await u.clear()
  await u.key('Escape')
  await u.key('Meta+z', 1, 400)
})
await u.step('换一张图', async () => {
  await u.fit()
  await u.choose('shape:lichun')
  const before = (await u.shapes()).find(({ id }) => id === 'shape:lichun')
  await u.press('更多')
  await pick(() => u.item('换一张图'), '横图')
  const after = (await u.shapes()).find(({ id }) => id === 'shape:lichun')
  u.is('换了图，框没变', [after.name, after.props.w, after.props.h], ['横图.jpg', before.props.w, before.props.h])
  await u.shot('replaced')
  await u.press('更多')
  const kept = await u.saved(() => u.item('下载原图'))
  u.is('下载原图是换上的那张', readFileSync(kept).equals(picked('横图')[0].buffer), true)
})
await u.end()
