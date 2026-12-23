// The interface over a board the product's own local service keeps, the way it would lie over someone's boards. The same
// board is opened in today's interface first, for a picture of each; then in the new one: changed by hand and saved
// there, undone there, what is changed elsewhere shown here, and all of it still there after the page is opened again.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { everythingOn, keepBoards } from '../kept-board.mjs'
import { start } from '../stage.mjs'

const app = resolve('dist')
if (!existsSync(`${app}/index.html`)) execFileSync(process.execPath, ['tools/build.mjs'], { stdio: 'inherit' })

const kept = keepBoards(),
  first = await start({ calm: true }),
  what = await everythingOn(first.page),
  poster = await first.at('shape:bailu', 0.5, 0.35)
await first.browser.close()

const now = await kept.open(app)
await kept.take({ title: '二十四节气 · 2027', ...what })
const old = await start({ calm: true, at: now, ask: `conversation=${kept.id}`, there: '.hicanvas-new-editor-host img' })
await old.step('现在的界面', async () => {
  const shown = () => old.run(() => [...document.images].filter(one => one.complete && one.naturalWidth).length)
  old.is('六张图都出来了', await old.until(async () => (await shown()) >= 6), true)
  await old.wait(1200)
  await old.shot('now-board')
  await old.page.mouse.click(poster.x, poster.y)
  await old.wait(900)
  await old.shot('now-chosen')
})
await old.browser.close()

const u = await start({ calm: true, at: await kept.open(process.env.STUDIO_BUILT), ask: `service=${kept.id}` }),
  { page } = u
await u.step('同一块画板，换上新样子', async () => {
  u.is('一样不少', await u.count(), what.records.filter(({ typeName }) => typeName === 'shape').length)
  await u.until(() => u.run(() => [...document.images].every(one => one.complete && one.naturalWidth)))
  await u.run(camera => window.studio.current.get().interaction.setCamera(camera), what.camera)
  await u.wait(900)
  await u.shot('new-board')
  await page.mouse.click(poster.x, poster.y)
  await u.wait(900)
  u.is('选中了同一张', await u.chosen(), ['shape:bailu'])
  await u.shot('new-chosen')
  await u.key('Escape')
})
await u.step('拖一下，存进服务', async () => {
  const before = await kept.one('shape:bailu')
  await u.drag(poster, { x: poster.x + 60, y: poster.y - 30 })
  const moved = await u.until(async () => {
      const it = await kept.one('shape:bailu')
      return it.x !== before.x && it
    }),
    here = (await u.shapes()).find(({ id }) => id === 'shape:bailu')
  u.is('服务里的位置和画面上一样', [moved?.x, moved?.y], [here.x, here.y])
  await u.toBoard()
  await u.key('ControlOrMeta+z')
  const back = await u.until(async () => {
    const it = await kept.one('shape:bailu')
    return it.x === before.x && it
  })
  u.is('撤销也存进去了', [back?.x, back?.y], [before.x, before.y])
  await u.key('Escape', 2)
})
await u.step('标注一处，存进服务', async () => {
  await u.press('标注')
  await page.mouse.click(poster.x, poster.y)
  const marks = await u.until(async () => {
    const { studioMarks } = (await kept.one('shape:bailu')).meta
    return studioMarks?.length && studioMarks
  })
  u.is('标注记在那张图上', marks?.length, 1)
  await u.wait(700)
  await u.shot('marked')
  await u.toBoard()
  await u.key('Escape', 2)
})
await u.step('别处改了，这里跟着变', async () => {
  const before = await kept.one('shape:brief')
  await kept.change([
    { type: 'create_shape', id: 'shape:other', shapeType: 'geo', x: before.x, y: before.y + 260, props: { w: 200, h: 80, geo: 'rectangle' } },
    { type: 'update', id: 'shape:brief', changes: { x: before.x + 60 } },
  ])
  const seen = await u.until(async () => {
    const all = await u.shapes()
    return all.some(one => one.id === 'shape:other') && all.find(one => one.id === 'shape:brief').x === before.x + 60
  })
  u.is('多了一块，便签也挪了', seen, true)
})
await u.step('关掉再开', async () => {
  const n = await u.count()
  await u.again()
  u.is('一样不少', await u.count(), n)
  u.is('标注也在', (await u.marks()).length, 1)
  await u.shot('again')
})
await u.end()
await kept.stop()
