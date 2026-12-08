import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createCanvasSnapshot } from '../model/index.js'
import { EMBED_SERVICES, createCanvasInteraction, createEditorSession } from '../engine/index.js'
import { EmbedDialog, embedHint } from '../ui/embed-dialog.js'
import { UiRoot } from '../ui/kit/index.js'
import { uiText } from '../ui/text.js'
import { memoryTransport } from './renderer-preview/transport.js'
import { uiTextEn } from '../ui/text-en.js'

// #443 part 7: 创建嵌入. The native check embed-dialog holds its look, its keys and focus, and what it
// makes to the old interface's readings; here what it shows for each draft the editing layer keeps.
async function setup() {
  const session = await createEditorSession({ actor: 'ui-embed-dialog', transport: memoryTransport(createCanvasSnapshot()) })
  const interaction = createCanvasInteraction({ session, edgeScrolling: false })
  const hint = () => embedHint(interaction.state.get().embedEditing, uiText.embedDialog)
  return { session, interaction, hint, close() { interaction.dispose(); session.dispose() } }
}
const words = uiText.embedDialog
const youtube = EMBED_SERVICES.find(service => service.name === 'YouTube').id

test('一行说明：没写时教怎么用；这个服务认不出的地址说不行；认得出时空着一行（不挪动下面的按钮）', async () => {
  const f = await setup()
  try {
    f.interaction.embed({ type: 'open' })
    f.interaction.embed({ type: 'service', serviceId: youtube })
    assert.equal(f.hint(), '粘贴网站 URL 创建嵌入。')
    for (const url of ['https://example.com/watch', 'https://vimeo.com/123', 'youtube']) {
      f.interaction.embed({ type: 'update', url })
      assert.equal(f.hint(), '我们无法从该 URL 创建嵌入。', url)
    }
    for (const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ']) {
      f.interaction.embed({ type: 'update', url })
      assert.equal(f.hint(), ' ', url)
    }
  } finally { f.close() }
})

test('没在创建嵌入时什么也不画；字都在界面文字表里，和旧版一样；列表按服务的先后，没有旧版那行「AI 网页」', async () => {
  const f = await setup()
  try {
    assert.equal(renderToStaticMarkup(h(UiRoot, { theme: 'light' }, h(EmbedDialog, { interaction: f.interaction }))),
      '<div class="ui-root" data-canvas-theme="light"></div>')
    const { titled, ...plain } = words
    assert.equal(titled('YouTube'), '创建嵌入 — YouTube')
    assert.deepEqual(plain, {
      name: '创建嵌入', close: '关闭', url: 'URL', placeholder: 'https://example.com', hint: '粘贴网站 URL 创建嵌入。', invalid: '我们无法从该 URL 创建嵌入。',
      back: '返回', cancel: '取消', create: '创建',
    })
    assert.deepEqual(EMBED_SERVICES.map(service => service.name), ['tldraw', 'Figma', 'Canva', 'Google Maps', 'Val Town', 'CodeSandbox', 'CodePen', 'Scratch',
      'YouTube', 'Google Calendar', 'Google Slides', 'GitHub Gist', 'Replit', 'Felt', 'Spotify', 'Vimeo', 'Observable', 'Desmos'])
  } finally { f.close() }
})

test('列表里没有 Val Town（它 2027-01-10 关停，用户定现在就拿掉），选它也不行（#443）', async () => {
  const listed = EMBED_SERVICES.filter(service => service.available).map(service => service.name)
  assert.deepEqual(listed, ['tldraw', 'Figma', 'Canva', 'Google Maps', 'CodeSandbox', 'CodePen', 'Scratch',
    'YouTube', 'Google Calendar', 'Google Slides', 'GitHub Gist', 'Replit', 'Felt', 'Spotify', 'Vimeo', 'Observable', 'Desmos'])
  const f = await setup()
  try {
    f.interaction.embed({ type: 'open' })
    const valTown = EMBED_SERVICES.find(service => service.name === 'Val Town').id
    assert.throws(() => f.interaction.embed({ type: 'service', serviceId: valTown }), { message: '此嵌入服务暂不可用。' })
    assert.equal(f.interaction.state.get().embedEditing.serviceId ?? null, null, '还停在服务列表')
  } finally { f.close() }
})

test('打开、选服务、返回、取消只动对话框，画板不变；「创建」照写的地址做一个服务大小的嵌入并选中它（放在视野正中由真机检查守）', async () => {
  const f = await setup()
  try {
    const before = JSON.stringify(f.session.store.getStoreSnapshot())
    f.interaction.embed({ type: 'open' })
    f.interaction.embed({ type: 'service', serviceId: youtube })
    f.interaction.embed({ type: 'update', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' })
    f.interaction.embed({ type: 'back' })
    assert.deepEqual(f.interaction.state.get().embedEditing, { serviceId: null, url: '', valid: false })
    f.interaction.embed({ type: 'cancel' })
    assert.equal(f.interaction.state.get().embedEditing, null)
    assert.equal(JSON.stringify(f.session.store.getStoreSnapshot()), before)
    f.interaction.embed({ type: 'open' })
    f.interaction.embed({ type: 'service', serviceId: youtube })
    f.interaction.embed({ type: 'update', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' })
    const reply = await f.interaction.embed({ type: 'submit' })
    const id = reply.results[0].shapeId, made = f.session.store.get(id)
    assert.equal(made.type, 'embed')
    assert.deepEqual([made.props.url, made.props.w, made.props.h], ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 800, 450])
    assert.deepEqual(f.interaction.state.get().selectedIds, [id])
    assert.equal(f.interaction.state.get().embedEditing, null)
  } finally { f.close() }
})

test('界面语言是英文时，创建嵌入的说明、标题都是英文（#538）', async () => {
  const f = await setup()
  try {
    const english = uiTextEn.embedDialog
    const hint = () => embedHint(f.interaction.state.get().embedEditing, english)
    f.interaction.embed({ type: 'open' })
    f.interaction.embed({ type: 'service', serviceId: youtube })
    assert.equal(hint(), 'Paste a site’s URL to embed it.')
    f.interaction.embed({ type: 'update', url: 'youtube' })
    assert.equal(hint(), 'We can’t embed this URL.')
    assert.equal(english.titled('YouTube'), 'Insert Embed — YouTube')
  } finally { f.close() }
})
