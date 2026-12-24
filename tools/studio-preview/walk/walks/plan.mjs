// Two pictures for the page the owner reads about the plan: everything of the interface at once, with where each part
// lies, and the steps in words. On the trial branch only.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { given, start } from '../stage.mjs'

const u = await start({ calm: true })
const mark = async (id, x, y) => {
  const p = await u.at(id, x, y)
  await u.page.keyboard.down('Meta')
  await u.page.mouse.click(p.x, p.y)
  await u.page.keyboard.up('Meta')
  await u.wait(900)
}
await u.step('全貌', async () => {
  await mark('shape:lichun', 0.7, 0.25)
  await mark('shape:lichun', 0.28, 0.86)
  await u.run(() => window.studio.ui.studio.composer.focus(true))
  await u.type('换成月亮，标题放大 20%')
  await u.key('Enter')
  await u.idle()
  await u.run(() => window.studio.ui.studio.ui.layers.set(true))
  await u.wait(700)
  await u.run(() => {
    const board = window.studio.current.get(),
      made = board.layers.get().find(one => one.name.includes('立春 · 改')).id,
      box = board.union(['shape:bailu', 'shape:daxue', made].map(board.box))
    board.interaction.setCamera(board.fitted(box, { max: 1 }))
  })
  await u.wait(500)
  await mark('shape:bailu', 0.45, 0.62)
  await mark('shape:bailu', 0.35, 0.22)
  // The mark just put is still open, and nothing is shown over what is chosen while one is.
  await u.key('Escape')
  await u.choose('shape:daxue')
  await u.page.mouse.move(700, 4)
  await u.wait(900)
  u.is('选中的图上面有工具条', await u.page.locator('.st-bar').count(), 1)
  await u.shot('tour')
  const boxes = await u.run(() => {
    const at = selector =>
      [...document.querySelectorAll(selector)].map(one => {
        const { left, top, width, height } = one.getBoundingClientRect()
        return [left, top, width, height].map(n => Math.round(n * 10) / 10)
      })
    return {
      top: at('.st-top'),
      drawer: at('.st-drawer'),
      strip: at('.st-strip'),
      dock: at('.st-dock'),
      bar: at('.st-bar'),
      paid: [...at('.st-bar [aria-label="变清晰"]'), ...at('.st-bar [aria-label="去背景"]')],
      pins: at('.st-pin'),
      agent: at('.st-agent'),
      result: at('.st-result'),
      compose: at('.st-compose'),
    }
  })
  writeFileSync(join(given.out, 'tour.json'), JSON.stringify(boxes, null, 1))
  await u.page.getByRole('tab', { name: /历史/ }).click()
  await u.wait(600)
  await u.shot('history')
})
await u.end()
