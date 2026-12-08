import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createCanvasSnapshot } from '../model/index.js'
import { createCanvasInteraction, createEditorSession, describeEdit, executeCanvasCommands, undoCanvasTransaction } from '../engine/index.js'
import { editError, editFault, editSaid, saidOf } from '../engine/words.js'
import { appError, describe } from '../src/app-language.js'
import { UiLanguage, useDescribe } from '../ui/language.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { memoryTransport } from './renderer-preview/transport.js'

// #542: the editing layer's failures and notices said in the 界面语言 where they are shown; what
// reads their message as it is (the local service, logs) still gets the 简体中文 sentence.

test('编辑层说的话：中文一字不差，英文是对应的英文；代码照旧给宿主判断', () => {
  const empty = (() => {
    try { undoCanvasTransaction(createCanvasSnapshot(), undefined, 'someone') } catch (error) { return error }
  })()
  assert.equal(empty.message, '无法撤销：该操作者没有可撤销的事务。', '读 message 的地方照旧拿到中文')
  assert.equal(empty.code, 'history-empty')
  assert.equal(describeEdit(empty, 'zh-cn'), empty.message)
  assert.equal(describeEdit(empty, 'en'), 'Couldn’t undo: Nothing to undo.', '套着的那句也是英文')
  assert.equal(describe(empty, 'en'), 'Couldn’t undo: Nothing to undo.', '宿主的说法把编辑层的交给编辑层的表')
  const tooLong = editError('alt.tooLong', [10000])
  assert.equal(tooLong.message, '替代文字不能超过 10000 字。')
  assert.equal(describe(tooLong, 'en'), 'Alt text can’t be longer than 10000 characters.')
})

test('套着别的说明的：里面那句也按同一种语言，宿主的错按宿主的表', () => {
  const silent = appError('serviceSilent', [], { code: 'unreachable' })
  const conflict = editError('runtime.unsavedConflict', [saidOf(silent)], { code: 'conflict' })
  assert.equal(conflict.message, '没保存上的改动与服务端冲突：本机服务没有回应，改动先留在窗口里。')
  assert.equal(describe(conflict, 'en'),
    'Unsaved changes conflict with the board on the service: The local service didn’t answer; your changes are kept in this window.')
  const cleanup = editSaid('cleanupFailed', [editSaid('flatten.cancelled')])
  assert.equal(cleanup.message, '扁平化已取消；本次临时文件未完全清理，请稍后重试。', '中文照旧去掉句号再接')
  assert.equal(describe(cleanup, 'en'), 'Flattening canceled; some temporary files weren’t cleared. Try again later.')
  const plain = editError('history.cannotUndo', [saidOf(new Error('服务自己说的'))])
  assert.equal(describe(plain, 'en'), 'Couldn’t undo: 服务自己说的', '没有说法的照它自己的话（本机服务的在 #544）')
})

test('宿主显示的上次出错（交互层记下的）按界面语言说：撤销时那个对象已被别人改过', async () => {
  const f = await creationFixture()
  try {
    f.interaction.setTool('ai-image')
    await f.click(640, 400)
    const [shape] = f.shapes()
    await f.remote([{ type: 'update', id: shape.id, changes: { x: 5 } }])
    await assert.rejects(Promise.resolve().then(() => f.key('z', { metaKey: true })))
    const shown = f.interaction.state.get().lastError
    assert.equal(shown.message, `无法撤销：记录 ${shape.id} 在事务后被修改或删除。`, '中文和原来一字不差')
    assert.equal(describe(shown, 'en'), `Couldn’t undo: ${shape.id} was changed or deleted after this edit.`)
  } finally { f.close() }
})

test('只有程序有毛病才会出的错：统一一句「这一步没做成」带代码，详细的英文留给日志；表里没有的说法也是这一句', () => {
  const warn = console.warn
  const logged = []
  console.warn = line => logged.push(line)
  try {
    const fault = editFault('text', 'Unknown text editing action.')
    assert.equal(fault.message, '这一步没做成（text）。', '代码说是哪一部分，和宿主的 appFault 一样')
    assert.equal(describe(fault, 'en'), 'This step didn’t work (text).')
    assert.equal(fault.detail, 'Unknown text editing action.')
    assert.deepEqual(logged, ['hiCanvas text: Unknown text editing action.'])
  } finally { console.warn = warn }
  const unknown = { message: '旧的一句', code: 'limit', wording: { key: 'edit.no.such.sentence', values: [] } }
  assert.equal(describeEdit(unknown, 'en'), 'This step didn’t work (limit).', '名字对不上不悄悄说出中文')
})

test('新画的 AI 框按画它那一刻的界面语言起名，画好以后名字不跟着变（#542）', async () => {
  const f = await creationFixture()
  // The name of the frame `toolId` makes, which may land inside the one before.
  const made = async toolId => {
    const before = new Set(f.shapes().map(shape => shape.id))
    f.interaction.setTool(toolId)
    await f.click(640, 400)
    return f.shapes().find(shape => !before.has(shape.id))
  }
  try {
    f.interaction.setPreferences({ language: 'en' })
    const first = await made('ai-image')
    assert.equal(first.props.name, 'AI Image')
    for (const [toolId, name] of [['ai-draft', 'AI Web Page'], ['ai-film', 'AI Film'], ['ai-slides', 'AI Slides']]) {
      assert.equal((await made(toolId)).props.name, name, toolId)
    }
    f.interaction.setPreferences({ language: 'zh-cn' })
    assert.equal((await made('ai-image')).props.name, 'AI 图片')
    assert.equal(f.current().store[first.id].props.name, 'AI Image', '画好的不跟着改')
  } finally { f.close() }
})

// What a part of the interface shows for `said`, as the link and embed dialogs show their failures.
function Says({ said }) {
  return h('p', null, useDescribe()(said))
}

test('编辑链接没做成时，界面里那句按界面语言说；没有宿主给说法也一样', async () => {
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [{ type: 'create_shape', id: 'shape:one', shapeType: 'geo', props: {} }]).snapshot
  const session = await createEditorSession({ actor: 'engine-language', transport: memoryTransport(snapshot) })
  const interaction = createCanvasInteraction({ session, edgeScrolling: false })
  try {
    interaction.select('first')
    interaction.setPreferences({ language: 'en' })
    interaction.link({ type: 'open' })
    const failure = (() => {
      try { interaction.link({ type: 'update', url: `https://example.com/${'a'.repeat(9000)}` }) } catch (error) { return error }
    })()
    assert.equal(failure.message, '网址超过大小上限。')
    const shown = host => renderToStaticMarkup(h(UiLanguage, { interaction, ...host }, h(Says, { said: failure })))
    assert.equal(shown({}), '<p>The address is too long.</p>', '没有宿主给说法')
    assert.equal(shown({ describe }), '<p>The address is too long.</p>', '正式宿主的说法')
    interaction.setPreferences({ language: 'zh-cn' })
    assert.equal(shown({}), '<p>网址超过大小上限。</p>')
  } finally {
    interaction.dispose()
    session.dispose()
  }
})
