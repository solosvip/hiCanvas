// Everything that leaves the board is a real file with the right thing in it.
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const window = page.locator('.ui-dialog'),
  pick = name => window.getByRole('radio', { name, exact: true }).click(),
  go = () => window.getByRole('button', { name: '导出', exact: true }).click()
const open = () => u.key('Meta+Shift+e', 1, 500)
// A PNG says its size in its first bytes; a ZIP lists the names of its files in the open.
const size = async path => {
  const bytes = await readFile(path)
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
}

await u.step('整块画板', async () => {
  await open()
  await u.shot('all')
  const path = await u.saved(go)
  u.is('叫画板的名字', basename(path), '二十四节气 · 2027.png')
  const [w, h] = await size(path)
  u.is('两倍大，左右上下都留了边', [w > 2400, h > 1800], [true, true])
  u.is('说一声', (await u.toasts()).join(), /导出好了/)
})
await u.step('每样一张', async () => {
  await u.wait(300)
  await open()
  await pick('每样一张')
  await u.shot('each')
  const path = await u.saved(go),
    text = (await readFile(path)).toString('utf8')
  u.is('一个压缩包', basename(path), '二十四节气 · 2027.zip')
  for (const name of ['立春', '大暑', '白露', '大雪', '参考']) u.is(`里面有${name}`, text.includes(`${name}.png`), true)
})
await u.step('SVG，底色跟着画板', async () => {
  await u.wait(300)
  await u.run(() => window.studio.current.get().background.set('warm'))
  await open()
  await pick('SVG')
  u.is('有宣纸色', (await readFile(await u.saved(go), 'utf8')).toLowerCase().includes('#f6f0e4'), true)
  await u.run(() => window.studio.current.get().background.set(null))
})
await u.step('选中两样', async () => {
  await u.wait(300)
  await u.fit()
  await u.choose('shape:lichun', 'shape:dashu')
  await u.press('导出')
  await u.shot('two')
  const path = await u.saved(go)
  u.is('只有这两样', basename(path), '二十四节气 · 2027 · 2 样.png')
})
await u.step('画框', async () => {
  await u.wait(300)
  await u.choose('shape:refs')
  await u.press('导出')
  u.is('叫画框的名字', basename(await u.saved(go)), '参考.png')
})
await u.step('幻灯片', async () => {
  await u.key('Escape', 2)
  await u.press('AI 幻灯片')
  await u.wait(500)
  await u.type('大暑')
  await page.keyboard.press('Enter')
  await u.idle()
  await u.press('导出')
  await u.shot('slides')
  const bytes = await readFile(await u.saved(go))
  u.is('PDF 有四页', bytes.toString('latin1').match(/\/Type \/Page /g)?.length, 4)
})
await u.step('影片', async () => {
  await u.key('Escape', 2)
  await u.press('AI 影片')
  await u.wait(500)
  await u.type('白露')
  await page.keyboard.press('Enter')
  await u.idle()
  await u.press('导出')
  await u.shot('film')
  const path = await u.saved(go)
  u.is('有名字，有分量', [basename(path).startsWith('白露 · 影片.'), (await readFile(path)).length > 20000], [true, true])
})
await u.end()
