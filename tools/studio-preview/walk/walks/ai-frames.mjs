// The four frames of the agent's: each comes out with something in it, that can be shown, played and written anew.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const inside = () =>
  u.run(() => {
    const board = window.studio.current.get(),
      [id] = board.interaction.state.get().selectedIds,
      one = id && board.session.store.get(id)
    return one ? [one.type, one.parentId.slice(0, 5), Math.round(one.props.w), Math.round(one.props.h), board.kind(id).kids ?? 0] : null
  })
const make = async (name, words, file) => {
  await u.key('Escape', 2)
  await u.press(name)
  await u.wait(500)
  await u.shot(`${file}-empty`)
  await u.type(words)
  await page.keyboard.press('Enter')
  await u.wait(260)
  await u.shot(`${file}-working`)
  await u.idle()
  await u.shot(`${file}-done`)
}
const rewrite = async (words, label) => {
  await u.press('改文字')
  const field = label ? page.getByLabel(label) : page.locator('.ui-menu input, .st-menu input').first()
  await field.fill(words)
  await page.getByRole('button', { name: '用上' }).click()
  await u.idle()
  await u.wait(300)
  u.is('说字改好了', (await u.toasts()).join(), /字改好了/)
}
const film = () =>
  u.run(() => {
    const one = [...document.querySelectorAll('.st-canvas video')].at(-1)
    return one ? { paused: one.paused, wide: one.videoWidth, error: one.error?.message ?? null } : null
  })

await u.step('AI 图片', async () => {
  await make('AI 图片', '一张冬天的雪景', 'image')
  u.is('就在框的位置上，不在别的框里', (await inside()).slice(0, 4), ['image', 'page:', 512, 683])
})
await u.step('AI 幻灯片', async () => {
  await make('AI 幻灯片', '讲讲白露的来历', 'slides')
  u.is('四页在一个框里', await inside(), ['frame', 'page:', 4216, 600, 4])
  await u.press('演示')
  await u.wait(600)
  await u.shot('show-1')
  await u.key('ArrowRight', 1, 500)
  await u.key(' ', 1, 500)
  await u.shot('show-3')
  await u.key('End', 1, 500)
  u.is('走到第四页', await page.locator('.st-show').innerText(), /4\s*\/\s*4/)
  await u.key('Escape', 1, 400)
  u.is('Esc 退出，还选着那套', [await page.locator('.st-show').count(), (await inside())[4]], [0, 4])
  await rewrite('露从今夜白', '封面标题')
  const title = await u.run(() => {
    const board = window.studio.current.get()
    return board.kind(board.interaction.state.get().selectedIds[0]).words[0][2]
  })
  u.is('字存下了', title, '露从今夜白')
})
await u.step('AI 网页', async () => {
  await make('AI 网页', '节气日历的首页', 'page')
  u.is('一页在框里', await inside(), ['frame', 'page:', 1024, 640, 1])
  await rewrite('立春快乐')
  await u.shot('page-rewritten')
})
await u.step('AI 影片', async () => {
  await make('AI 影片', '立春，花瓣飘下来', 'film')
  u.is('在放', await film(), { paused: false, wide: 1280, error: null })
  await u.press('暂停')
  u.is('停了', (await film()).paused, true)
  await rewrite('春天来了')
  await u.shot('film-rewritten')
})
await u.end()
