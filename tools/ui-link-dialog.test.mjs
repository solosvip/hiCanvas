import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createCanvasSnapshot } from '../model/index.js'
import { createCanvasInteraction, createEditorSession, executeCanvasCommands } from '../engine/index.js'
import { LinkDialog } from '../ui/link-dialog.js'
import { linkDialogView } from '../ui/link-draft.js'
import { UiRoot } from '../ui/kit/index.js'
import { uiText } from '../ui/text.js'
import { memoryTransport } from './renderer-preview/transport.js'
import { uiTextEn } from '../ui/text-en.js'

// #443 part 6: 编辑链接. The native check link-dialog holds its look, its keys and focus, and what it
// saves to the old interface's readings; here what it shows for each draft the editing layer keeps.
async function setup(url = '') {
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [{ type: 'create_shape', id: 'shape:one', shapeType: 'geo', props: { url } }]).snapshot
  const session = await createEditorSession({ actor: 'ui-link-dialog', transport: memoryTransport(snapshot) })
  const interaction = createCanvasInteraction({ session, edgeScrolling: false })
  interaction.select('first')
  const view = () => linkDialogView(interaction.state.get().linkEditing, uiText.linkDialog)
  return { session, interaction, view, close() { interaction.dispose(); session.dispose() } }
}
const words = uiText.linkDialog

test('没有链接的对象：打得开的地址写「链接将在新标签页中打开。」、给「继续」；打不开的换成「链接必须是有效 URL。」，「继续」变灰', async () => {
  const f = await setup()
  try {
    f.interaction.link({ type: 'open' })
    assert.deepEqual(f.view(), { hint: words.hint, action: 'submit', disabled: false }, '空着也能继续（等于不加链接）')
    for (const url of ['example.com', 'https://example.com/a?b=1#c', 'http://example.org']) {
      f.interaction.link({ type: 'update', url })
      assert.deepEqual(f.view(), { hint: words.hint, action: 'submit', disabled: false }, url)
    }
    for (const url of ['javascript:x', 'ftp://example.com', '/x', 'https://u:p@example.com']) {
      f.interaction.link({ type: 'update', url })
      assert.deepEqual(f.view(), { hint: words.invalid, action: 'submit', disabled: true }, url)
    }
  } finally { f.close() }
})

test('已有链接的对象：打不开的地址时第二个按钮换成「清除」，能按；改回打得开的又是「继续」', async () => {
  const f = await setup('https://example.com/')
  try {
    f.interaction.link({ type: 'open' })
    assert.deepEqual(f.view(), { hint: words.hint, action: 'submit', disabled: false })
    f.interaction.link({ type: 'update', url: 'javascript:alert(1)' })
    assert.deepEqual(f.view(), { hint: words.invalid, action: 'clear', disabled: false })
    f.interaction.link({ type: 'update', url: '' })
    assert.deepEqual(f.view(), { hint: words.hint, action: 'submit', disabled: false }, '清空了按「继续」就是去掉链接，同旧版')
  } finally { f.close() }
})

test('没在编辑链接时什么也不画；字都在界面文字表里，和旧版一样', async () => {
  const f = await setup()
  try {
    assert.equal(renderToStaticMarkup(h(UiRoot, { theme: 'light' }, h(LinkDialog, { interaction: f.interaction }))),
      '<div class="ui-root" data-canvas-theme="light"></div>')
    assert.deepEqual({ ...words }, {
      name: '编辑链接', close: '关闭', url: 'URL', placeholder: 'https://example.com', hint: '链接将在新标签页中打开。', invalid: '链接必须是有效 URL。',
      cancel: '取消', submit: '继续', clear: '清除',
    })
  } finally { f.close() }
})

test('界面语言是英文时，编辑链接的说明和按钮都是英文（#538）', async () => {
  const f = await setup()
  try {
    const english = uiTextEn.linkDialog
    const view = () => linkDialogView(f.interaction.state.get().linkEditing, english)
    f.interaction.link({ type: 'open' })
    assert.equal(view().hint, 'The link opens in a new tab.')
    f.interaction.link({ type: 'update', url: 'javascript:x' })
    assert.equal(view().hint, 'The link must be a valid URL.')
    assert.deepEqual([english.name, english.submit, english.clear, english.cancel], ['Edit Link', 'Continue', 'Clear', 'Cancel'])
  } finally { f.close() }
})
