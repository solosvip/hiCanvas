import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasInteraction, createEditorSession, executeCanvasCommands } from '../engine/index.js'
import { createImageGallery } from './renderer-preview/image-fixtures.js'
import { memoryTransport } from './renderer-preview/transport.js'
import { createPageEditing } from '../src/new-editor/page-edit.js'

// #443 part 4b: the host's side of 编辑文本 (src/new-editor/page-edit.js), on a synthetic board whose
// saves go through the editing layer as the local service's do, and a stand-in for the page's own
// editing (content-channel), as the old app's (src/editor/useContentEditing.js) on 2026-12-05.
const page = (id, x, meta = {}) => ({
  type: 'create_shape', id, shapeType: 'embed', x, y: 600, props: { w: 300, h: 200, url: 'data:text/html,<p>a</p>' },
  meta: { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: `/assets/${id.slice(6)}.html`, cowartHtmlDraftContentHash: `hash-${id}`, ...meta },
})

async function until(check, what) {
  for (let tries = 0; tries < 200; tries++) {
    if (check()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.fail(`等不到：${what}`)
}

async function setup({ refuse = [] } = {}) {
  const { snapshot } = executeCanvasCommands(createImageGallery().snapshot, [page('shape:web', 100), page('shape:film', 600, { cowartFilm: true })])
  const transport = memoryTransport(snapshot)
  let reads = 0
  const read = transport.read
  transport.read = (...args) => { reads++; return read(...args) }
  const session = await createEditorSession({ actor: 'page-edit', transport })
  const interaction = createCanvasInteraction({ session, edgeScrolling: false })
  let time = 0, saves = 0
  const input = value => interaction.dispatch({ time: ++time, ...value })
  const calls = [], told = [], held = [], film = [], refusals = []
  // The local service's PUT /api/html-draft (server/canvas-media.mjs insertHtml): the page made anew
  // from what was written, on the version asked for. `refuse` lists what the next saves meet first.
  const channel = {
    async savePage({ id, html, expectedRevision, actor }) {
      calls.push({ id, html, expectedRevision, actor })
      const refusal = refuse.shift()
      if (refusal) throw refusal
      const n = ++saves
      const result = await transport.commit({ expectedRevision, actor, commands: [{
        type: 'insert_html', args: { draftShapeId: id, updateExistingDraft: true },
        html: { assetUrl: `/assets/saved-${n}.html`, contentHash: `saved-${n}`, url: `data:text/html,${html}` },
      }] })
      return { ...result.results[0], contentHash: `saved-${n}`, snapshot: undefined }
    },
  }
  // The renderer's page frames, each ready once its page has loaded.
  const frames = new Map()
  const frame = id => {
    const element = { dataset: { embedContent: id }, ready: false, focused: 0, focus() { element.focused++ } }
    frames.set(id, element)
    return element
  }
  const view = { performance, setTimeout, queueMicrotask }
  const canvas = { ownerDocument: { defaultView: view }, querySelectorAll: () => [...frames.values()] }
  // The page's own editing: what is typed is kept until it is saved; saving stops it.
  const editors = []
  const content = {
    channelOf: element => element.ready ? { attachFilmController: () => ({ command: name => film.push(name), dispose: () => film.push('dispose') }) } : null,
    async startEditor(element, handlers) {
      const editor = { element, handlers, written: null, dirty: false, stopped: false, discarded: false, finishing: null }
      editor.type = text => { editor.written = text; editor.dirty = true; handlers.onState({ dirty: true, refused: false }) }
      editor.press = refused => handlers.onState({ dirty: editor.dirty, refused })
      editor.finish = () => editor.finishing ||= (async () => {
        if (editor.dirty) await handlers.onSave(editor.written)
        editor.dirty = false
        editor.stopped = true
      })().catch(error => { editor.finishing = null; throw error })
      editor.dispose = async ({ save = true } = {}) => {
        if (save) return editor.finish()
        editor.stopped = editor.discarded = true
      }
      editors.push(editor)
      return editor
    },
  }
  const edit = createPageEditing({
    session, interaction, renderer: { setHeldEmbeds: ids => held.push(ids) }, canvas, channel, actor: 'page-edit', content,
    onFailed: error => told.push(['failed', error.message]), onSaved: () => told.push(['saved']), onDropped: error => told.push(['dropped', error.message]),
    onRefused: refused => { if (refused !== (refusals.at(-1) ?? false)) refusals.push(refused) },
  })
  const state = () => interaction.state.get()
  const shape = id => session.store.get(id)
  const close = () => { edit.dispose(); interaction.dispose(); session.dispose() }
  return { session, interaction, input, edit, frame, editors, calls, told, held, film, refusals, state, shape, reads: () => reads, close }
}

test('编辑文本：网页框就绪才开始、拿到按键，影片先停；完成编辑先按当时的版本存，再结束编辑，还选着，不再留住网页框', async () => {
  const f = await setup()
  try {
    const web = f.frame('shape:web')
    assert.equal(f.edit.begin('shape:web'), true, '编辑文本')
    await until(() => f.held.at(-1)?.includes('shape:web'), '留住网页框')
    await new Promise(resolve => setTimeout(resolve, 80))
    assert.equal(f.editors.length, 0, '网页还没加载完，不开始')
    web.ready = true
    await until(() => f.editors.length === 1, '开始编辑')
    assert.equal(web.focused, 1, '编辑文本把按键交给网页')
    assert.deepEqual(f.film, [], '网页不是影片，不用停')
    assert.equal(f.edit.unsaved(), false)
    f.editors[0].type('<p>b</p>')
    assert.equal(f.edit.unsaved(), true, '写了没存')
    const revision = f.session.state.get().revision
    await f.edit.finish('shape:web')
    assert.deepEqual(f.calls, [{ id: 'shape:web', html: '<p>b</p>', expectedRevision: revision, actor: 'page-edit' }])
    assert.equal(f.editors[0].stopped, true)
    await until(() => f.shape('shape:web').meta.cowartHtmlDraftAssetUrl === '/assets/saved-1.html', '画板读到新的网页')
    assert.deepEqual([f.state().interactingEmbedId, f.state().selectedIds, f.held.at(-1), f.edit.unsaved()], [null, ['shape:web'], [], false])
    assert.deepEqual(f.told, [['saved']])
    // A film stops playing when its editing starts.
    f.frame('shape:film').ready = true
    f.interaction.embed({ type: 'interact', id: 'shape:film' })
    await until(() => f.editors.length === 2, '开始编辑影片')
    assert.deepEqual(f.film, ['pause', 'dispose'])
    // Nothing written: nothing saved.
    await f.edit.finish('shape:film')
    assert.equal(f.calls.length, 1)
    assert.equal(f.state().interactingEmbedId, null)
  } finally { f.close() }
})

test('双击进入、点画板结束编辑：按键留在画板；马上结束、之后再存；存不上时提示并回到编辑，重试保存存上后结束', async () => {
  const f = await setup({ refuse: [Object.assign(new Error('本机服务没有答复。'), { code: 'unreachable' })] })
  try {
    const web = f.frame('shape:web')
    web.ready = true
    f.interaction.embed({ type: 'interact', id: 'shape:web' })
    await until(() => f.editors.length === 1, '开始编辑')
    assert.equal(web.focused, 0, '双击不拿走按键，同旧版')
    f.editors[0].type('<p>c</p>')
    await f.input({ type: 'pointer_down', point: { x: 1300, y: 300 }, button: 0, buttons: 1 })
    await f.input({ type: 'pointer_up', point: { x: 1300, y: 300 }, button: 0, buttons: 0 })
    assert.deepEqual([f.state().interactingEmbedId, f.state().selectedIds], [null, []], '马上结束')
    await until(() => f.told.length === 1, '存过一次')
    assert.deepEqual(f.told, [['failed', '本机服务没有答复。']])
    await until(() => f.state().interactingEmbedId === 'shape:web', '回到编辑')
    assert.deepEqual([f.state().selectedIds, f.editors.length, f.editors[0].stopped, f.edit.unsaved()], [['shape:web'], 1, false, true], '同一次编辑，写的还在')
    assert.ok(f.held.at(-1).includes('shape:web'))
    f.edit.retry()
    await until(() => f.told.length === 2, '重试保存')
    assert.deepEqual(f.told.at(-1), ['saved'])
    assert.deepEqual([f.calls.length, f.calls[1].html, f.editors[0].stopped], [2, '<p>c</p>', true])
    assert.deepEqual([f.state().interactingEmbedId, f.held.at(-1), f.edit.unsaved()], [null, [], false])
  } finally { f.close() }
})

test('画板版本变了：先读最新，再按新版本存一次；网页本身被别处改了：不覆盖，放下这次编辑并说明', async () => {
  const f = await setup({ refuse: [Object.assign(new Error('画板已被其他操作更新。'), { code: 'conflict' })] })
  try {
    f.frame('shape:web').ready = true
    f.interaction.embed({ type: 'interact', id: 'shape:web' })
    await until(() => f.editors.length === 1, '开始编辑')
    f.editors[0].type('<p>d</p>')
    const reads = f.reads()
    await f.edit.finish('shape:web')
    assert.equal(f.calls.length, 2, '冲突后再存一次')
    assert.ok(f.reads() > reads, '再存之前读过最新')
    assert.equal(f.calls[1].expectedRevision, f.calls[0].expectedRevision, '合成画板没变，还是那个版本')
    assert.deepEqual(f.told, [['saved']])
    // Someone else saves the same page while it is edited here.
    f.interaction.embed({ type: 'interact', id: 'shape:web' })
    await until(() => f.editors.length === 2, '再次开始编辑')
    f.editors[1].type('<p>e</p>')
    const theirs = { ...f.shape('shape:web').meta, cowartHtmlDraftContentHash: 'theirs' }
    await f.session.commitCommands([{ type: 'update', id: 'shape:web', changes: { meta: theirs } }])
    await until(() => f.told.length === 3, '说明这次没存')
    assert.deepEqual(f.told.slice(1), [['saved'], ['dropped', '这个网页已在别处修改，这次的文字修改没有保存。']])
    assert.deepEqual([f.calls.length, f.editors[1].discarded, f.shape('shape:web').meta.cowartHtmlDraftContentHash], [2, true, 'theirs'], '没有覆盖')
    assert.deepEqual([f.state().interactingEmbedId, f.held.at(-1), f.edit.unsaved()], [null, [], false])
  } finally { f.close() }
})

// #876: said while those words are the ones pressed, and by no page but the one being edited.
test('点到网页自己算出来的字：当场告诉画板，点别处、打字、结束编辑就收回；已经结束的那个网页再说什么都不算', async () => {
  const f = await setup()
  try {
    for (const id of ['shape:web', 'shape:film']) f.frame(id).ready = true
    f.interaction.embed({ type: 'interact', id: 'shape:web' })
    await until(() => f.editors.length === 1, '开始编辑')
    f.editors[0].press(true)
    assert.deepEqual([f.refusals, f.edit.unsaved()], [[true], false])
    f.editors[0].press(false)
    f.editors[0].press(true)
    f.editors[0].type('<p>g</p>')
    assert.deepEqual([f.refusals, f.edit.unsaved()], [[true, false, true, false], true])
    f.editors[0].press(true)
    await f.edit.finish('shape:web')
    assert.deepEqual([f.refusals.at(-1), f.calls.length], [false, 1], '结束编辑就收回')
    f.interaction.embed({ type: 'interact', id: 'shape:film' })
    await until(() => f.editors.length === 2, '开始编辑影片')
    f.editors[0].press(true)
    assert.equal(f.refusals.at(-1), false, '前一个网页已经不在编辑了')
    f.editors[1].press(true)
    f.interaction.embed({ type: 'finish-interaction' })
    await until(() => f.refusals.at(-1) === false, '点画板结束也收回')
  } finally { f.close() }
})

test('编辑中的网页被删掉：不存也不报错；还没加载完就结束：不开始编辑', async () => {
  const f = await setup()
  try {
    f.frame('shape:web').ready = true
    f.interaction.embed({ type: 'interact', id: 'shape:web' })
    await until(() => f.editors.length === 1, '开始编辑')
    f.editors[0].type('<p>f</p>')
    await f.session.commitCommands([{ type: 'delete', ids: ['shape:web'] }])
    await until(() => f.editors[0].discarded && f.held.at(-1)?.length === 0, '放下这次编辑')
    assert.deepEqual([f.calls.length, f.told, f.held.at(-1), f.edit.unsaved()], [0, [], [], false])
    f.frame('shape:film')
    f.interaction.embed({ type: 'interact', id: 'shape:film' })
    await until(() => f.held.at(-1)?.includes('shape:film'), '留住影片框')
    f.interaction.embed({ type: 'finish-interaction' })
    await until(() => f.held.at(-1)?.length === 0, '不再留住')
    assert.equal(f.editors.length, 1, '没有开始')
  } finally { f.close() }
})
