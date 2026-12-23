import { openBy } from './shell-rest.mjs'

// Tab from the ⋮ panel with nothing in it to press (#764): the panel closes and the focus goes on
// from its button to the zoom button, ringed, as in the old one, rather than stopping on the
// panel's greyed row. Nothing is chosen on the board when this is run.
export async function assertPanelTab(it) {
  const { shell, until } = it
  await openBy(it, 'actions-menu.button', '[data-testid="actions-menu.content"]')
  await shell.press('\t', 48)
  const got = await until(() => shell.evaluate(`const on = document.activeElement
    return { open: !!document.querySelector('[data-testid="actions-menu.content"]'), on: on.dataset.testid ?? on.tagName,
      ringed: on.matches(':focus-visible') }`),
  now => !now.open && now.on === 'minimap.zoom-menu-button' && now.ringed, '空面板按 Tab 要关掉菜单、焦点到缩放按钮、有圈（#764）')
  await shell.evaluate('document.activeElement.blur()')
  return got
}
