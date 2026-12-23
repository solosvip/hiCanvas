// Less motion, asked for by the system or in the settings: everything is at its place at once, and at the right one.
import { given, start } from '../stage.mjs'

const u = await start({ calm: true })
const lay = () =>
  u.run(() => {
    const board = window.studio.current.get(),
      c = board.canvas.getBoundingClientRect(),
      { viewport } = board.interaction.state.get()
    return {
      shown: Math.round(c.width),
      seen: Math.round(viewport.width ?? viewport.w),
      calm: document.querySelector('.st-app').hasAttribute('data-calm'),
    }
  })
const agent = () => u.run(() => getComputedStyle(document.querySelector('.st-agent')).visibility)

await u.step('开场', async () => {
  const { shown, seen, calm } = await lay()
  u.is('跟着系统', calm, true)
  u.is('画面算的宽和看见的一样宽', seen, shown)
  const right = await u.at('shape:daxue', 1, 0)
  u.is('右边对话没压住图', right.x < given.width - 392, true)
})
await u.step('开合面板，当场到位', async () => {
  await u.toBoard()
  await u.key('Meta+j', 1, 80)
  const shut = await lay()
  u.is('对话立刻收起，画面跟着变宽', [await agent(), shut.seen === shut.shown], ['hidden', true])
  await u.key('Meta+j', 1, 80)
  const open = await lay()
  u.is('立刻打开，画面让出来', [await agent(), open.seen === open.shown, open.shown < shut.shown], ['visible', true, true])
  await u.shot('open')
})
await u.step('快捷编辑一步到位', async () => {
  await u.toBoard()
  const seen = await u.run(async () => {
    const board = window.studio.current.get(),
      camera = () => JSON.stringify(board.interaction.state.get().camera),
      before = camera(),
      places = new Set()
    board.interaction.select({ ids: ['shape:bailu'] })
    window.studio.ui.studio.openQuick('shape:bailu')
    for (const began = performance.now(); performance.now() - began < 700; ) {
      places.add(camera())
      await new Promise(next => requestAnimationFrame(next))
    }
    return [camera() !== before, places.size <= 2]
  })
  u.is('没有中间的画面', seen, [true, true])
  await u.key('Escape', 1, 300)
})
await u.end()
