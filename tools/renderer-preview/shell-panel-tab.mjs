import assert from 'node:assert/strict'

// Tab from the ⋮ panel with nothing in it to press (#764): the panel closes and the focus goes on
// from its button to the zoom button, ringed, as in the old one, rather than stopping on the
// panel's greyed row. Nothing is chosen on the board when this is run.
export async function assertPanelTab(shell) {
  const button = await shell.evaluate(`const b = document.querySelector('[data-testid="actions-menu.button"]').getBoundingClientRect()
    return [b.x + b.width / 2, b.y + b.height / 2]`)
  await shell.click(...button)
  await new Promise(done => setTimeout(done, 800))
  await shell.press('\t', 48)
  const got = await shell.evaluate(`await new Promise(done => setTimeout(done, 500))
    const on = document.activeElement
    const got = { open: !!document.querySelector('[data-testid="actions-menu.content"]'), on: on.dataset.testid ?? on.tagName,
      ringed: on.matches(':focus-visible') }
    on.blur()
    return got`)
  assert.deepEqual(got, { open: false, on: 'minimap.zoom-menu-button', ringed: true },
    `空面板按 Tab 要关掉菜单、焦点到缩放按钮（#764）：${JSON.stringify(got)}`)
  return got
}
