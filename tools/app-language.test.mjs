import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from '@babel/parser'
import { appText } from '../src/text.js'
import { appTextEn } from '../src/text-en.js'
import { appError, appFault, appSaid, appWords, describe, say, wording } from '../src/app-language.js'
import { createCanvasChannel } from '../src/new-editor/channel.js'
import { parseExternalClipboard } from '../src/new-editor/clipboard-external.js'
import { openingLanguage } from '../src/new-editor/language.js'
import { buildImageModelPrompt } from '../src/agent-prompts.js'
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

test('画板打开前的语言：预览时照预览，否则照记录，没记录跟电脑（#548 放出后）', () => {
  const view = { localStorage: { getItem: () => JSON.stringify({ version: 13, user: { id: 'u', locale: 'en' } }) }, navigator: { languages: ['zh-CN'] } }
  assert.equal(openingLanguage(view), 'en', '照记录')
  assert.equal(openingLanguage(view, 'zh-cn'), 'zh-cn', '预览优先')
  assert.equal(openingLanguage({ get localStorage() { throw new Error('blocked') }, navigator: { languages: ['zh-TW'] } }), 'zh-cn', '读不了记录时跟电脑')
  assert.equal(openingLanguage({ get localStorage() { throw new Error('blocked') } }), 'en', '电脑的语言也说不出时用英文')
})

test('交给生图模型的提示词照旧是中文（写给 AI 看，规格 #536 不做）', () => {
  assert.equal(buildImageModelPrompt({ userPrompt: '  ', width: 512, height: 683 }), '参考所提供的图片生成新图片。\n画面比例参考：512:683。')
  assert.equal(buildImageModelPrompt({ userPrompt: '一只猫', width: 3, height: 4 }), '一只猫\n画面比例参考：3:4。')
})

// The names of sentences the host's code gives (appError, appSaid, appFault, and those handed on to
// them: boardSaved, frameFor, the local service's `failed`, an Excalidraw paste's `invalid`, annotation-send's `busy`, a film
// export's filmAborted), found in its source:
// every one is in both tables, and every sentence of `errors` is named somewhere. A name mistyped would
// otherwise be said as the name itself, found only when someone meets it.
const root = fileURLToPath(new URL('../', import.meta.url))
const sources = dir => readdirSync(join(root, dir), { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? sources(join(dir, entry.name)) : /\.jsx?$/.test(entry.name) ? [join(dir, entry.name)] : [])
const handedOn = {
  appError: [0, 'errors.'], appSaid: [0, 'errors.'], boardSaved: [1, 'errors.'], frameFor: [1, 'errors.'], saved: [0, 'errors.'],
  serviceJson: [3, 'errors.'], serviceError: [2, 'errors.'], invalid: [0, 'errors.excalidraw.'], filmAborted: [0, 'errors.'],
}
function namedIn(source) {
  const names = [], ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  const literals = node => !node || typeof node !== 'object' ? [] : node.type === 'StringLiteral' ? [node.value]
    : Object.entries(node).flatMap(([key, value]) => key === 'loc' ? [] : Array.isArray(value) ? value.flatMap(literals) : literals(value))
  const walk = node => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(walk); return }
    const call = node.type === 'CallExpression' && handedOn[node.callee?.name]
    if (call) names.push(...literals(node.arguments[call[0]]).map(name => call[1] + name))
    if (node.type === 'VariableDeclarator' && node.id?.name === 'busy' && node.init?.type === 'ObjectExpression') {
      names.push(...literals(node.init).map(name => `errors.${name}`))
    }
    for (const [key, value] of Object.entries(node)) if (key !== 'loc' && value && typeof value === 'object') walk(value)
  }
  walk(ast.program)
  return names
}

test('宿主给出的每一句的名字都在中英两张表里，表里 errors 的每一句都有地方用（#540）', () => {
  const worded = /from '\.{1,2}\/(?:\.\.\/)?app-language\.js'|^export function appError|\bservice(?:Json|Error)\b/m
  const files = sources('src').filter(file => worded.test(readFileSync(join(root, file), 'utf8')))
  const named = new Map()
  for (const file of files) for (const name of namedIn(readFileSync(join(root, file), 'utf8'))) named.set(name, relative(root, join(root, file)))
  assert.ok(named.size > 80, `找到的名字太少（${named.size}），扫描可能漏了`)
  const at = (table, key) => key.split('.').reduce((part, name) => part?.[name], table)
  for (const [name, file] of named) {
    for (const table of [appText, appTextEn]) assert.ok(['string', 'function'].includes(typeof at(table, name)), `${file} 用的 ${name} 不在表里`)
  }
  const sentences = (table, prefix) => Object.entries(table).flatMap(([key, value]) =>
    value && typeof value === 'object' ? sentences(value, `${prefix}${key}.`) : [`${prefix}${key}`])
  const unused = sentences(appText.errors, 'errors.').filter(name => !named.has(name))
  assert.deepEqual(unused, [], '表里有没人用的句子')
})

test('提示和值不是出错：appSaid 只带中文和说法；名字不在表里时说出名字，不会是空的', () => {
  const said = appSaid('cleanupLeft')
  assert.ok(!(said instanceof Error))
  assert.deepEqual([said.message, describe(said, 'en')], ['本次临时文件未完全清理，请稍后重试。', 'Some temporary files weren’t cleaned up; try again later.'])
  assert.equal(appSaid('noSuchSentence').message, 'errors.noSuchSentence')
  assert.equal(say(words => words.editor.close, 'en'), 'Close')
  assert.equal(say('原样', 'en'), '原样')
})

test('表里的一组不是一句：说法指到一组、或指到对象自带的东西，都照它自己的话', () => {
  assert.equal(describe({ message: '原话', wording: wording('errors.excalidraw') }, 'en'), '原话')
  for (const key of ['errors.constructor', 'toString', 'errors.__proto__']) assert.equal(describe({ message: '原话', wording: wording(key) }, 'en'), '原话')
})

test('英文里接别人的原因：没有句号补上，没有原因就不留冒号；中文照旧', () => {
  const then = ' Back them up first, then load the latest canvas.'
  assert.equal(appWords('en').conflict.refused('Revision mismatch'), `The local service didn’t take your changes: Revision mismatch.${then}`)
  assert.equal(appWords('en').conflict.refused('版本不对。'), `The local service didn’t take your changes: 版本不对。${then}`)
  assert.equal(appWords('en').conflict.refused(''), `The local service didn’t take your changes.${then}`)
  assert.equal(appWords('zh-cn').conflict.refused('版本不对。'), '本机服务没有收下当前修改：版本不对。请先备份，再加载最新画布。')
})
