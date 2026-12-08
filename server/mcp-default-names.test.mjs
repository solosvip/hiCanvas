import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './test-helpers.mjs'
import { serverText } from './text.mjs'
import { serverTextEn } from './text-en.mjs'
import { engineText } from '../engine/text.js'
import { engineTextEn } from '../engine/text-en.js'

// #573 (spec #536, the user's choice B on 2026-12-08): MCP says no 界面语言, so when AI opens a board
// or reserves image frames without naming them, the local service names them in the language the
// page last told it. What MCP reads (its answers, its refusals) stays 简体中文; names already given
// are never rewritten; before the page has said anything, the names are the 简体中文 ones.
const mcp = { 'x-hicanvas-actor': 'mcp:synthetic-names' }
const page = language => ({ 'x-hicanvas-language': language })

async function setUp(t) {
  const board = await fixture(t)
  const model = await board.api('/api/image-models', 'POST', {
    name: '隔离模拟配置', protocol: 'openai-images', baseUrl: `${board.base}/synthetic-provider`, model: 'synthetic', apiKey: 'synthetic-test-only' })
  assert.equal(model.status, 200)
  const opened = async (body = {}) => (await board.api('/api/conversations/open', 'POST', { createNew: true, ...body }, mcp)).body.conversation
  async function reserved(id, requests = [{ prompt: '合成' }]) {
    const { revision } = await board.workspace.read(id)
    const job = await board.api(`/api/images/jobs?conversation=${id}`, 'POST', { expectedRevision: revision, requests }, mcp)
    assert.equal(job.status, 202)
    const { snapshot } = await board.workspace.read(id)
    return job.body.items.map(item => snapshot.store[item.holderId].props.name)
  }
  return { ...board, opened, reserved }
}

test('页面还没说过语言：AI 不给名字新建的画板和预留的图片框照旧是中文名（#573）', async t => {
  const { opened, reserved } = await setUp(t)
  const board = await opened()
  assert.equal(board.title, serverText.boards.untitled)
  assert.deepEqual(await reserved(board.id), [engineText.frames['ai-image']])
})

test('页面说了英文以后，AI 不给名字起英文名；页面换回中文，又起中文名（#573）', async t => {
  const { api, opened, reserved } = await setUp(t)
  assert.equal((await api('/api/health', 'GET', undefined, page('en'))).status, 200)
  const first = await api('/api/conversations', 'GET', undefined, mcp)
  assert.deepEqual(first.body.conversations.map(c => c.title), [serverTextEn.boards.firstName], '第一块画板也照页面说的语言起名')
  const english = await opened()
  assert.equal(english.title, serverTextEn.boards.untitled)
  assert.deepEqual(await reserved(english.id, [{ prompt: '一' }, { prompt: '二' }]), Array(2).fill(engineTextEn.frames['ai-image']))
  await api(`/api/canvas?conversation=${english.id}`, 'GET', undefined, page('zh-cn'))
  const chinese = await opened()
  assert.equal(chinese.title, serverText.boards.untitled)
  assert.deepEqual(await reserved(chinese.id), [engineText.frames['ai-image']])
})

test('AI 给了名字照它给的；已有的画板和图片框名字不改写（#573）', async t => {
  const { api, workspace, opened, reserved } = await setUp(t)
  const kept = await opened()
  const { revision } = await workspace.read(kept.id)
  await workspace.submitCommands(kept.id, revision, 'test', () => [{ type: 'create_shape', id: 'shape:holder', shapeType: 'frame',
    props: { name: engineText.frames['ai-image'] }, meta: { cowartAiImageHolder: true } }])
  await api('/api/health', 'GET', undefined, page('en'))
  assert.equal((await opened({ title: '发布会' })).title, '发布会')
  assert.deepEqual(await reserved(kept.id, [{ prompt: '原位', anchorShapeId: 'shape:holder' }]), [engineText.frames['ai-image']])
  const boards = (await api('/api/conversations', 'GET', undefined, mcp)).body.conversations
  assert.equal(boards.find(c => c.id === kept.id).title, serverText.boards.untitled)
})

test('只有 AI 经 MCP 的起名跟着页面：旧版的请求照旧中文，给 AI 看的说明照旧中文（#573）', async t => {
  const { api } = await setUp(t)
  await api('/api/health', 'GET', undefined, page('en'))
  const legacy = await api('/api/conversations/open', 'POST', { createNew: true })
  assert.equal(legacy.body.conversation.title, serverText.boards.untitled)
  const refused = await api('/api/conversations/open', 'POST', { createNew: true, title: ' ' }, mcp)
  assert.deepEqual([refused.status, refused.body.error], [400, serverText.boards.nameLength])
  const own = await api('/api/conversations/open', 'POST', { createNew: true }, page('zh-cn'))
  assert.equal(own.body.conversation.title, serverText.boards.untitled, '页面自己的请求照它自己说的语言')
})
