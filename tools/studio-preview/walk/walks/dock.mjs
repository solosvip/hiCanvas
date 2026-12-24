// The bar of tools: each really makes its thing, by a press, by a drag out of the bar, by the arrow keys.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const tools = ['选择', '标注', '放图片', '画框', '矩形', '画笔', '文字', '便签', 'AI 图片', 'AI 网页', 'AI 影片', 'AI 幻灯片']
const kind = one => (one.props.geo ? `${one.type}:${one.props.geo}` : one.type),
  made = async does => (await u.made(does)).map(kind)

u.is('十二样工具', await u.names('.st-dock button'), tools)
// Off to a part of the board with nothing on it.
await u.run(() => {
  const { interaction } = window.studio.current.get(),
    camera = interaction.state.get().camera
  interaction.setCamera({ ...camera, y: camera.y - 1500 })
})
await u.wait(200)
const from = (x, y) => ({ x, y })
await u.step('画框', async () => {
  const got = await made(async () => {
    await u.press('画框')
    await u.drag(from(200, 200), from(420, 330))
  })
  u.is('拖出一个画框', got, ['frame'])
  u.is('画完回到选择', await u.tool(), 'select')
})
await u.step('形状', async () => {
  const got = await made(async () => {
    await u.press('矩形')
    await u.shot('shapes')
    await u.item('星形')
    await u.drag(from(480, 420), from(600, 540))
  })
  u.is('拖出一颗星', got, ['geo:star'])
})
await u.step('画笔', async () => {
  const got = await made(async () => {
    await u.press('画笔')
    await u.shot('pen')
    await u.drag(from(700, 300), from(860, 380))
  })
  u.is('画了一笔', got, ['draw'])
  await u.key('v')
})
await u.step('文字和便签', async () => {
  const words = await made(async () => {
    await u.press('文字')
    await page.mouse.click(500, 250)
    await u.type('立春大吉')
    await u.key('Escape')
  })
  u.is('点一下就能打字', words, ['text'])
  const note = await made(async () => {
    await u.press('便签')
    await page.mouse.click(600, 450)
    await u.type('记一句')
    await u.key('Escape')
  })
  u.is('便签', note, ['note'])
})
for (const name of tools.slice(8))
  await u.step(name, async () => {
    const got = await made(async () => {
      await u.press(name)
      await u.wait(500)
    })
    u.is(`${name}放了一个框`, got, ['frame'])
  })
await u.step('历史里每一步都有名字', async () => {
  const want = ['加了画框', '加了形状', '加了画笔', '加了文字', '加了便签', '加了 AI 图片框', '加了 AI 网页框', '加了 AI 影片框', '加了 AI 幻灯片']
  u.is('九步', await u.steps(), want)
})
await u.step('A 键', async () => {
  await u.key('Escape', 2)
  const got = await made(async () => u.key('a', 1, 700))
  u.is('放了 AI 图片框', got, ['frame'])
  u.is('马上能写', await u.run(() => document.activeElement.placeholder), '画一张什么样的图')
  await u.key('Escape', 2)
})
// The button of the shapes is named after the one used last.
const shapes = page.locator('.st-dock .st-group').nth(1).locator('.st-btn').first()
await u.step('从工具条拖出来', async () => {
  await u.fit()
  const pull = async (button, to, picture) => {
    const { x, y } = await u.middle(button)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 8, y - 80, { steps: 6 })
    await page.mouse.move(to.x, to.y, { steps: 10 })
    await u.wait(150)
    await u.shot(picture)
    await page.mouse.up()
    await u.wait(400)
  }
  u.is('拖出一张便签', await made(async () => pull(u.button('便签'), from(330, 250), 'drag-note')), ['note'])
  await u.key('Escape')
  const star = await made(async () => {
    await shapes.hover()
    await u.wait(400)
    await pull(u.button('星形'), from(620, 200), 'drag-star')
  })
  u.is('从展开的形状里也能拖', star, ['geo:star'])
  u.is('拖完回到选择', await u.tool(), 'select')
})
await u.step('方向键走工具条', async () => {
  const now = await u.names('.st-dock button')
  await u.run(() => document.querySelector('.st-dock button').focus())
  const seen = [await u.focus()]
  for (let i = 0; i < 4; i++) {
    await u.key('ArrowRight', 1, 80)
    seen.push(await u.focus())
  }
  u.is('每按一下走一个', seen, now.slice(0, 5))
  await u.key('End', 1, 80)
  u.is('到尾', await u.focus(), 'AI 幻灯片')
  await u.key('Home', 1, 80)
  u.is('到头', await u.focus(), '选择')
  await u.key('ArrowUp', 1, 300)
  u.is('往上开出里面的', await u.menu(), ['选择V', '抓手H'])
  await u.key('Escape', 1, 200)
  u.is('关掉后焦点还在', await u.focus(), '选择')
})
await u.step('缩放数字变长变短', async () => {
  const at = []
  for (const z of [0.58, 1, 4]) {
    await u.run(z => {
      const { interaction } = window.studio.current.get()
      interaction.setCamera({ ...interaction.state.get().camera, z })
    }, z)
    // The bar of tools takes its place again when the window's width changes.
    await page.setViewportSize({ width: 1279, height: 800 })
    await u.wait(300)
    await page.setViewportSize({ width: 1280, height: 800 })
    await u.wait(600)
    at.push(
      await u.run(() => ({
        strip: document.querySelector('.st-strip').getBoundingClientRect().width,
        dock: document.querySelector('.st-dock').getBoundingClientRect().left,
      })),
    )
  }
  u.say(JSON.stringify(at))
  u.is('58%、100%、400%：左下那条一样宽，工具条一个像素不动', new Set(at.map(one => JSON.stringify(one))).size, 1)
})
await u.end()
