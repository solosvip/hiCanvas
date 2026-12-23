// Tab all the way round: every stop has a ring that can be seen, on something that can be seen.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const here = () =>
  u.run(() => {
    const one = document.activeElement
    if (!one || one === document.body) return { name: '' }
    const box = one.getBoundingClientRect(),
      style = getComputedStyle(one)
    return {
      name: one.getAttribute('aria-label') ?? one.textContent.trim().slice(0, 12),
      ring: style.boxShadow !== 'none' || style.outlineStyle !== 'none' || Boolean(one.closest('.st-box')),
      seen: box.width >= 2 && box.right > 0 && box.left < innerWidth && box.bottom > 0 && box.top < innerHeight,
      at: [Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)],
    }
  })

await u.step('Tab 走一圈', async () => {
  const seen = []
  for (let i = 0; i < 60; i++) {
    await u.tab()
    const one = await here()
    if (seen.length > 3 && one.name === seen[0].name) break
    seen.push(one)
    if (!one.at) continue
    const [x, y] = [Math.min(Math.max(0, one.at[0] - 100), u.width - 200), Math.min(Math.max(0, one.at[1] - 40), u.height - 80)]
    await u.shot(`${String(seen.length).padStart(2, '0')}`, [x, y, 200, 80])
  }
  const stops = seen.filter(({ name }) => name)
  u.say(`一共 ${stops.length} 站：${stops.map(({ name }) => name).join(' → ')}`)
  for (const name of ['画板底色', '选择', 'hiCanvas 菜单', '新对话', '添加图片', '模型'])
    u.is(
      `走得到「${name}」`,
      stops.some(one => one.name === name),
      true,
    )
  u.is(
    '每一站都有圈',
    stops.filter(({ ring }) => !ring).map(({ name }) => name),
    [],
  )
  u.is(
    '每一站都看得见',
    stops.filter(one => !one.seen).map(({ name }) => name),
    [],
  )
})
await u.end()
