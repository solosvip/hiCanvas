import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { appError, appFault, appWords, describe, wording } from '../src/app-language.js'
import { createCanvasChannel } from '../src/new-editor/channel.js'
import { parseExternalClipboard } from '../src/new-editor/clipboard-external.js'
import { openingLanguage } from '../src/new-editor/language.js'
import { buildAiImageGenerationPrompt } from '../src/agent-prompts.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #540: the app's own words (the new editor's host first) said in the 界面语言 where they are shown.

test('出错说明在显示的地方按语言写出：中文一字不差，英文是对应的英文；套着别的说明的，里面那句也按同一种语言', () => {
  const silent = appError('serviceSilent', [], { code: 'unreachable' })
  assert.equal(silent.message, '本机服务没有回应，改动先留在窗口里。', '读 message 的地方照旧拿到中文')
  assert.equal(silent.code, 'unreachable', '编辑层照旧按 code 判断')
  assert.equal(describe(silent, 'zh-cn'), silent.message)
  assert.equal(describe(silent, 'en'), 'The local service didn’t answer; your changes are kept in this window.')
  const unsaved = appError('unsaved', [silent])
  assert.equal(unsaved.message, '画板修改尚未保存：本机服务没有回应，改动先留在窗口里。')
  assert.equal(describe(unsaved, 'en'), 'Board changes aren’t saved yet: The local service didn’t answer; your changes are kept in this window.')
  const cleanup = appError('cleanupAfter', [appError('importCancelled')])
  assert.equal(cleanup.message, '导入已取消；本次临时文件未完全清理，请稍后重试。', '中文照旧去掉句号再接')
  assert.equal(describe(cleanup, 'en'), 'The import was canceled. Some temporary files weren’t cleaned up; try again later.')
  const notes = appError('notes', [['服务说的一句。', appError('someFiltered')]])
  assert.equal(notes.message, '服务说的一句。；部分文件格式暂不支持，已过滤。')
  assert.equal(describe(notes, 'en'), '服务说的一句。 Some files in formats not supported yet were left out.', '本机服务说的照它说的（#544）')
})

test('只有程序有毛病才会出的错：统一一句「这一步没做成」带代码，详细的英文留给日志', () => {
  const fault = appFault('flatten-count', 'The number of flattened uploads is invalid.')
  assert.equal(fault.message, '这一步没做成（flatten-count）。')
  assert.equal(describe(fault, 'en'), 'This step didn’t work (flatten-count).')
  assert.equal(fault.detail, 'The number of flattened uploads is invalid.')
})

test('没有说法的照它自己的话；什么都没有就是空的；表里没有的说法也照它自己的话', () => {
  assert.equal(describe(new Error('编辑层自己的话'), 'en'), '编辑层自己的话', '编辑层和服务的说法在 #542–#544')
  assert.equal(describe({ code: 'conflict', message: '版本冲突' }, 'en'), '版本冲突')
  assert.equal(describe(null, 'en'), '')
  assert.equal(describe('一句话', 'en'), '一句话')
  assert.equal(describe({ message: '原话', wording: wording('errors.nothing-like-this') }, 'en'), '原话')
  assert.equal(appWords('en').editor.close, 'Close')
  assert.equal(appWords('zh-cn').editor.close, '关闭')
  assert.equal(appWords('fr').editor.close, '关闭', '不认识的语言照简体中文')
})

test('本机服务没回应、拒绝了又没说为什么：按语言说；服务自己说了原因的照它说的', async () => {
  const answer = (status, body) => async () => ({ ok: status < 400, status, json: async () => body })
  const silent = createCanvasChannel({ url: path => path, board: () => 'b', fetch: async () => { throw new Error('offline') } })
  const failed = await silent.read().catch(error => error)
  assert.equal(failed.code, 'unreachable')
  assert.equal(describe(failed, 'en'), 'The local service didn’t answer; your changes are kept in this window.')
  const refused = await createCanvasChannel({ url: path => path, board: () => 'b', fetch: answer(403, {}) }).read().catch(error => error)
  assert.deepEqual([refused.message, describe(refused, 'en'), refused.status], ['本机服务拒绝了这次请求（403）。', 'The local service refused this request (403).', 403])
  const said = await createCanvasChannel({ url: path => path, board: () => 'b', fetch: answer(400, { error: '服务自己的原因' }) }).read().catch(error => error)
  assert.equal(describe(said, 'en'), '服务自己的原因')
})

test('宿主的说法经过编辑层还在：剪贴板读不了的出错、粘贴 Excalidraw 的说明、存不上时的出错，都能按语言说', async () => {
  const element = (extra = {}) => ({
    id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 80, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent',
    fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid', roughness: 0, opacity: 100, ...extra,
  })
  const pasted = parseExternalClipboard({ 'text/plain': JSON.stringify({ type: 'excalidraw/clipboard', elements: [element({ strokeWidth: 8 })], files: {} }) })
  let read = async () => pasted
  const f = await creationFixture({ clipboard: { read: (...args) => read(...args), write: async () => {} } })
  try {
    f.interaction.setInputContext({ owner: 'canvas' })
    assert.equal((await f.interaction.runAction('paste')).status, 'applied')
    const notice = f.interaction.state.get().lastNotice
    assert.equal(describe(notice, 'zh-cn'), '1 处线宽已分档')
    assert.equal(describe(notice, 'en'), 'Rounded 1 stroke width to the nearest size.')
    read = async () => { throw appError('clipboardReadUnsupported') }
    await assert.rejects(f.interaction.runAction('paste'))
    const error = f.interaction.state.get().lastError
    assert.deepEqual([error.message, describe(error, 'en')], ['此窗口不支持读取剪贴板。', 'This window can’t read the clipboard.'])
  } finally { f.close() }
  const g = await creationFixture({ beforeCommit: () => { throw appError('serviceSilent', [], { code: 'unreachable' }) } })
  try {
    await g.session.commitCommands([{ type: 'create_shape', id: 'shape:a', shapeType: 'geo', x: 0, y: 0 }]).catch(() => {})
    assert.equal(describe(g.session.state.get().lastError, 'en'), 'The local service didn’t answer; your changes are kept in this window.')
  } finally { g.close() }
})

test('画板打开前的语言：预览时照预览，放出前一律简体中文', () => {
  const view = { localStorage: { getItem: () => JSON.stringify({ version: 13, user: { id: 'u', locale: 'en' } }) }, navigator: { languages: ['en-US'] } }
  assert.equal(openingLanguage(view), 'zh-cn')
  assert.equal(openingLanguage(view, 'en'), 'en')
  assert.equal(openingLanguage({ get localStorage() { throw new Error('blocked') } }), 'zh-cn')
})

test('交给生图模型的提示词照旧是中文（写给 AI 看，规格 #536 不做）', () => {
  assert.equal(buildAiImageGenerationPrompt({ userPrompt: '  ', width: 512, height: 683 }), '参考所提供的图片生成新图片。\n画面比例参考：512:683。')
  assert.equal(buildAiImageGenerationPrompt({ userPrompt: '一只猫', width: 3, height: 4 }), '一只猫\n画面比例参考：3:4。')
})
