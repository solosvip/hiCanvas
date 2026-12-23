// The settings really set something, and are there the next time.
import { start } from '../stage.mjs'

const u = await start(),
  { page } = u
const preferences = () =>
    u.run(() => {
      const { grid, snapMode, reduceMotion, inputDevice } = window.studio.current.get().interaction.getPreferences()
      return { grid, snapMode, reduceMotion, inputDevice }
    }),
  theme = () => u.run(() => document.querySelector('.st-app').dataset.studioTheme)
const wanted = { grid: true, snapMode: true, reduceMotion: true, inputDevice: 'mouse' }

await u.step('通用', async () => {
  await u.key('Meta+,', 1, 400)
  await page.getByRole('radio', { name: '深色' }).click()
  await u.wait(400)
  u.is('变深色', await theme(), 'dark')
  for (const name of ['显示网格', '对齐时吸附', '少一点动效']) await page.getByRole('switch', { name }).click()
  await page.getByRole('radio', { name: '缩放' }).click()
  await u.wait(200)
  await u.shot('general')
  u.is('都管用', await preferences(), wanted)
  await u.key('Escape', 1, 300)
  await u.shot('dark-grid')
})
await u.step('重开还在', async () => {
  await u.again()
  u.is('设置', await preferences(), wanted)
  u.is('深色', await theme(), 'dark')
})
await u.step('添加模型', async () => {
  await u.key('Meta+,', 1, 400)
  await page.getByRole('tab', { name: '模型' }).click()
  await page.getByRole('button', { name: '添加模型' }).click()
  await u.wait(260)
  const form = page.locator('.st-model-new'),
    add = form.getByRole('button', { name: '添加模型' })
  u.is('什么都没填，按不动', await add.isDisabled(), true)
  await page.getByLabel('名字', { exact: true }).fill('公司的模型')
  await page.getByLabel('接口地址').fill('api.example.com')
  await form.getByLabel('密钥').fill('123456789012345')
  await add.click()
  await u.wait(200)
  await u.shot('model-bad')
  u.is('地址不对会说', await page.locator('.st-model-foot small').textContent(), /https/)
  await page.getByLabel('接口地址').fill('https://api.example.com/v1')
  await add.click()
  await u.wait(300)
  await u.shot('model-added')
  u.is(
    '加好就用它',
    await u.run(() => {
      const { models, model } = window.studio.agent.state.get()
      return models.find(({ id }) => id === model).name
    }),
    '公司的模型',
  )
  await u.key('Escape', 1, 300)
  u.is('输入框下面也换了', await page.locator('.st-compose-foot').textContent(), /公司的模型/)
})
await u.end()
