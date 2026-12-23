// An arrow drawn against the grain and its ends, a stroke of the pen by itself, two pictures made one, a frame's name.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const kind = async type => (await u.shapes()).filter(one => one.type === type)
const ends = ({ x, y, props: { start: a, end: z } }) => [
  { x: x + a.x, y: y + a.y },
  { x: x + z.x, y: y + z.y },
]
const near = (a, b) => Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1
const onScreen = p =>
  u.run(p => {
    const board = window.studio.current.get(),
      c = board.canvas.getBoundingClientRect(),
      q = board.onScreen(p)
    return { x: q.x + c.left, y: q.y + c.top }
  }, p)

await u.run(() => {
  const { interaction } = window.studio.current.get(),
    camera = interaction.state.get().camera
  interaction.setCamera({ ...camera, y: camera.y - 1500 })
})
await u.step('箭头从右上往左下', async () => {
  await u.press('矩形')
  await u.item('箭头')
  await u.drag({ x: 700, y: 260 }, { x: 420, y: 470 })
  const [tail, head] = ends((await kind('arrow'))[0])
  u.is('尾在右上、头在左下', head.x < tail.x && head.y > tail.y, true)
  await u.shot('arrow')
  await u.drag(await onScreen(head), { x: 560, y: 560 })
  const [tail2, head2] = ends((await kind('arrow'))[0])
  u.is('拖那头，头挪了、尾没动', [near(tail, tail2), near(head, head2)], [true, false])
})
await u.step('一笔能选、在图层里、能单独删', async () => {
  await u.key('Escape')
  await u.press('画笔')
  await u.drag({ x: 200, y: 300 }, { x: 330, y: 420 })
  await u.key('v', 1, 200)
  const [pen] = await kind('draw'),
    { x, y } = await u.empty()
  await page.mouse.click(x, y)
  await u.wait(200)
  await page.mouse.click(265, 360)
  await u.wait(260)
  u.is('点得中', await u.chosen(), [pen.id])
  u.is(
    '图层里有它',
    await u.run(
      id =>
        window.studio.current
          .get()
          .layers.get()
          .some(one => one.id === id),
      pen.id,
    ),
    true,
  )
  await u.key('Backspace', 1, 300)
  u.is('删掉了', (await kind('draw')).length, 0)
  await u.key('Meta+z', 1, 300)
  u.is('撤得回来', (await kind('draw')).length, 1)
})
await u.step('两张合成一张', async () => {
  await u.fit()
  await u.choose('shape:lichun', 'shape:dashu')
  const before = await u.count()
  await u.press('合成一张图')
  const id = await u.until(async () => {
    const [one] = await u.chosen()
    return (await u.run(id => id && window.studio.current.get().picture(id)?.name, one)) === '合成的图' && one
  }, 20000)
  const box = id && (await u.run(id => window.studio.current.get().box(id), id))
  u.is('合成了一张', [Boolean(id), Math.round(box?.w), Math.round(box?.h)], [true, 640, 400])
  await u.shot('merged')
  await u.toBoard()
  await u.key('Meta+z', 1, 500)
  u.is('一步撤回', await u.count(), before)
})
await u.step('画框名贴着上边', async () => {
  await u.run(() => {
    const board = window.studio.current.get(),
      box = board.box('shape:refs')
    board.interaction.select({ ids: [] })
    board.interaction.setCamera({ z: 1.6, x: -box.x + 25, y: -box.y - 120 })
  })
  await u.wait(500)
  await u.shot('pinned')
  u.is('名字在上边', await page.locator('.st-frame-name').allInnerTexts(), /参考/)
})
await u.end()
