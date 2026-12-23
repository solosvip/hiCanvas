// Typing: right after a panel opens it is the panel's; with an input method Enter chooses the word and sends nothing.
import { start } from '../stage.mjs'

const u = await start(),
  { page, context } = u
const reset = async () => {
  await u.run(() => {
    const { ui } = window.studio.ui.studio
    ui.layers.set(false)
    ui.agent.set(false)
  })
  await u.toBoard()
  await u.wait(600)
}

await u.step('打开面板马上打字', async () => {
  await reset()
  await page.keyboard.press('Meta+f')
  await u.type('hero')
  u.is('⌘F 后进了搜索框，工具没被换掉', [await page.locator('.st-drawer input[role=searchbox]').inputValue(), await u.tool()], ['hero', 'select'])
  await reset()
  await page.keyboard.press('Alt+l')
  await page.keyboard.press('ArrowDown')
  u.is('⌥L 后方向键在图层里走', await u.run(() => document.activeElement.getAttribute('role')), 'treeitem')
  await u.key('Escape')
  u.is('Esc 回画板', await u.focus(), '画板')
  await reset()
  await page.keyboard.press('Meta+j')
  await u.type('ok')
  u.is('⌘J 后进了对话，工具没被换掉', [await u.said(), await u.tool()], ['ok', 'select'])
  await u.clear()
  await reset()
  await u.button('智能体').click()
  await u.type('hi')
  u.is('点按钮打开也一样', await u.said(), 'hi')
  await u.clear()
  u.is(
    '界面没被推歪',
    await u.run(() =>
      [...document.querySelectorAll('html, body, .st-app, .st-root, .st-stage, .st-board, .st-canvas, .st-agent, .st-drawer')]
        .filter(one => one.scrollLeft || one.scrollTop)
        .map(one => `${one.className || one.tagName} ${one.scrollLeft} ${one.scrollTop}`),
    ),
    [],
  )
  await u.key('Meta+j')
  u.is('再按收起，回画板', await u.focus(), '画板')
  await u.key('Meta+j', 1, 500)
})
if (u.engine === 'chromium')
  await u.step('拼音：回车只选字，不发送', async () => {
    const wire = await context.newCDPSession(page),
      compose = text => wire.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }),
      sent = async () => (await u.chat()).messages.length
    await u.write('背景', false)
    for (const text of ['h', 'hu', 'huan', 'huan h', 'huan hei']) {
      await compose(text)
      await u.wait(40)
    }
    await u.shot('composing')
    await wire.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 229 })
    await wire.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await wire.send('Input.insertText', { text: '换黑' })
    await u.wait(160)
    u.is('字进去了，没发出去', [await u.said(), await sent()], ['背景换黑', 0])
    await u.key('Meta+z', 1, 100)
    await u.key('Shift+Meta+z', 1, 100)
    u.is('撤销再重做，回到原样', await u.said(), '背景换黑')
    await u.clear()
  })
await u.end()
