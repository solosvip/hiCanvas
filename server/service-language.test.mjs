import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fixture } from './test-helpers.mjs'
import { createImageJobs } from './image-jobs.mjs'
import { serverText } from './text.mjs'
import { serverTextEn } from './text-en.mjs'
import { describeService, requestLanguage, serviceError, serviceSaid } from './words.mjs'
import { sentenceAt } from '../engine/words.js'
import { engineText } from '../engine/text.js'
import { engineTextEn } from '../engine/text-en.js'
import { svgAttacks } from '../tools/renderer-preview/svg-fixtures.js'
import { hasChinese } from '../tools/check-language.mjs'

// #544 (spec #536): the local service says why it turns a request down in the language the request
// reads (`x-hicanvas-language`, sent only by the new editor). Without it, as MCP and the old app ask,
// every answer is the 简体中文 one, word for word; the status and the code never follow the language.
const english = { 'x-hicanvas-language': 'en' }
const data = source => `data:image/svg+xml;base64,${Buffer.from(source).toString('base64')}`

test('请求说哪种语言就看哪种：只认 en，别的和没说都是简体中文', () => {
  const asking = value => requestLanguage({ headers: value === undefined ? {} : { 'x-hicanvas-language': value } })
  assert.deepEqual(['en', ' EN ', 'zh-cn', 'fr', '', undefined].map(asking), ['en', 'en', 'zh-cn', 'zh-cn', 'zh-cn', 'zh-cn'])
})

test('同一个被拒的请求：带英文请求头说英文，不带说原来的中文；状态和代码不变', async t => {
  const { workspace, api, base } = await fixture(t), { id } = await workspace.open()
  const stale = { expectedRevision: 'stale', operations: [] }
  const chinese = await api(`/api/canvas/operations?conversation=${id}`, 'POST', stale)
  const said = await api(`/api/canvas/operations?conversation=${id}`, 'POST', stale, english)
  assert.deepEqual([chinese.status, chinese.body.error, chinese.body.storage], [409, serverText.boards.changed, 'revision-conflict'])
  assert.deepEqual([said.status, said.body.error, said.body.storage], [409, serverTextEn.boards.changed, 'revision-conflict'])
  assert.equal(said.body.revision, chinese.body.revision)
  // The editing layer's own refusal is said by its own table; its code stays.
  const nothing = { expectedRevision: (await workspace.read(id)).revision, actor: 'ui:synthetic-language' }
  const undoZh = await api(`/api/canvas/undo?conversation=${id}`, 'POST', nothing)
  const undoEn = await api(`/api/canvas/undo?conversation=${id}`, 'POST', nothing, english)
  const nothingIn = ({ history }) => history.cannotUndo(history.nothingToUndo)
  assert.deepEqual([undoZh.status, undoZh.body.code, undoZh.body.error], [409, 'history-empty', nothingIn(engineText)])
  assert.deepEqual([undoEn.status, undoEn.body.code, undoEn.body.error], [409, 'history-empty', nothingIn(engineTextEn)])
  // A request the service does not know, and one that is not JSON.
  assert.deepEqual((await api(`/api/nothing?conversation=${id}`, 'GET', undefined, english)).body.error, serverTextEn.request.unknown)
  const garbled = await fetch(`${base}/api/conversations/open`, { method: 'POST', body: '{',
    headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json', ...english } })
  assert.deepEqual([garbled.status, (await garbled.json()).error], [400, serverTextEn.request.jsonInvalid])
})

test('不带语言的调用方（MCP、旧版）拿到的说明和原来一字不差', async t => {
  const { workspace, api } = await fixture(t), { id } = await workspace.open()
  const missing = await api('/api/canvas?conversation=00000000-0000-4000-8000-000000000000')
  assert.deepEqual([missing.status, missing.body.error], [404, '找不到这个画板，请检查画板 ID；未创建替代画板。'])
  const renamed = await api(`/api/conversations/${id}`, 'PUT', { title: ' ' })
  assert.deepEqual([renamed.status, renamed.body.error], [400, '画板名称需要 1 至 100 个字。'])
  const svg = await api(`/api/canvas/reference?conversation=${id}`, 'POST', { purpose: 'file-import-prepare', dataUrl: data('<svg') })
  assert.deepEqual([svg.status, svg.body.error], [400, 'SVG XML 未闭合。'])
  const conflict = serviceError('boards.dependencies', [['shape', 'binding']], 409)
  assert.equal(conflict.message, '服务端依赖未覆盖本次实际修改的既有记录（类别 shape、binding）；画板未改动。')
  assert.equal(describeService(conflict, 'en'), serverTextEn.boards.dependencies(['shape', 'binding']))
})

test('拿不准的故障只说固定的一句，英文请求说英文', async t => {
  const { workspace, api, root } = await fixture(t), { id } = await workspace.open()
  const { writeFile } = await import('node:fs/promises')
  await workspace.read(id)
  await writeFile(join(root, 'conversations', id, 'state.json'), JSON.stringify({ revision: 1 }))
  const broken = await api(`/api/canvas?conversation=${id}`, 'GET', undefined, english)
  assert.deepEqual([broken.status, broken.body.error], [500, serverTextEn.failed.canvas])
  assert.equal((await api(`/api/canvas?conversation=${id}`)).body.error, serverText.failed.canvas)
})

test('SVG 净化时拿掉的东西和拒收的原因，按请求的语言说', async t => {
  const { workspace, api } = await fixture(t), { id } = await workspace.open()
  const path = `/api/canvas/reference?conversation=${id}`, body = { purpose: 'file-import-prepare', dataUrl: data(svgAttacks[0].source) }
  const zh = await api(path, 'POST', body), en = await api(path, 'POST', body, english)
  assert.equal(en.body.dataUrl, zh.body.dataUrl)
  assert.ok(zh.body.warnings.length && zh.body.warnings.every(note => typeof note === 'string' && hasChinese(note)), JSON.stringify(zh.body))
  assert.deepEqual(en.body.warnings, zh.body.warnings.map(note => serverTextEn.svg.removed[Object.keys(serverText.svg.removed)
    .find(key => serverText.svg.removed[key] === note)]))
  assert.ok(en.body.warnings.every(note => !hasChinese(note)), JSON.stringify(en.body.warnings))
  // Shown one after another with a space between (the app's notes), each is a sentence of its own.
  for (const note of Object.values(serverTextEn.svg.removed)) assert.match(note, /^[A-Z].*\.$/, note)
  const refused = await api(path, 'POST', { purpose: 'file-import-prepare', dataUrl: data('<svg') }, english)
  assert.deepEqual([refused.status, refused.body.error], [400, 'The SVG can’t be used: the XML isn’t closed.'])
  const over = serviceError('svg.invalid', [serviceSaid('svg.reasons.overLimit', ['nodes'])])
  assert.deepEqual([over.message, describeService(over, 'en')], ['SVG nodes 超出限制。', 'The SVG can’t be used: nodes is over the limit.'])
})

test('设置里模型表单的校验说明跟着请求的语言；字段名也换', async t => {
  const { api } = await fixture(t)
  const profile = { name: 'Synthetic', protocol: 'openai-images', baseUrl: 'http://example.invalid/v1', model: 'synthetic-model' }
  const remote = await api('/api/image-models', 'POST', profile, english)
  assert.deepEqual([remote.status, remote.body.error], [400, serverTextEn.models.httpsNeeded])
  const unnamed = { ...profile, baseUrl: 'https://example.invalid/v1', name: ' ' }
  assert.equal((await api('/api/image-models', 'POST', unnamed, english)).body.error, 'Name can’t be empty or longer than 80 characters.')
  assert.equal((await api('/api/image-models', 'POST', unnamed)).body.error, '名称不能为空，且长度不能超过 80 个字符。')
  const job = await api('/api/images/jobs?conversation=legacy', 'POST', { requests: [{ prompt: 'x' }] }, english)
  assert.deepEqual([job.status, job.body.error], [400, serverTextEn.models.chooseFirst])
})

test('存下的生图失败原因，读任务时按请求的语言说；存的还是中文', async t => {
  const { workspace } = await fixture(t), { id } = await workspace.open()
  const initial = await workspace.read(id)
  const pageId = Object.values(initial.snapshot.store).find(r => r.typeName === 'page').id
  const jobs = createImageJobs(workspace, { get: async () => ({ id: 'synthetic' }) }, { generate: async () => {
    throw serviceError('images.httpStatus', [429, serviceSaid('images.advice.quota')], 502)
  } })
  const { jobId } = await jobs.submit(id, { expectedRevision: initial.revision, pageId, requests: [{ prompt: 'A synthetic bird' }] })
  await jobs.waitForIdle()
  const zh = await jobs.get(id, jobId), en = await jobs.get(id, jobId, 'en')
  assert.equal(zh.items[0].status, 'failed')
  assert.equal(zh.items[0].error, '生图服务返回 HTTP 429。请检查额度或请求频率。 未自动重试。')
  assert.equal(en.items[0].error, 'The image service answered HTTP 429. Check your quota or how often you send requests. It wasn’t retried.')
  assert.equal(en.items[0].errorWording, undefined, '怎么说只在服务里，不随答复出去')
  const kept = JSON.parse(readFileSync(join(workspace.root, 'image-jobs', `${jobId}.json`), 'utf8'))
  assert.equal(kept.items[0].error, zh.items[0].error, '存的是中文，旧版和 MCP 照旧读')
  const frame = Object.values((await workspace.read(id)).snapshot.store).find(r => r.meta?.hicanvasGeneration?.jobId === jobId)
  assert.equal(frame.meta.hicanvasGeneration.error, zh.items[0].error, '画板数据里的也还是中文')
  // Kept on the frame with how to say it, the new editor says it in its 界面语言 (#547).
  const onFrame = { message: frame.meta.hicanvasGeneration.error, wording: frame.meta.hicanvasGeneration.errorWording }
  assert.deepEqual([describeService(onFrame, 'en'), describeService(onFrame, 'zh-cn')], [en.items[0].error, zh.items[0].error])
})

test('第一次打开时的第一块画板：英文请求叫 My Board，不带语言叫我的画板', async t => {
  const fresh = await fixture(t)
  assert.deepEqual((await fresh.api('/api/conversations', 'GET', undefined, english)).body.conversations.map(c => c.title), ['My Board'])
  const opened = await fresh.api('/api/conversations/open', 'POST', { conversationId: 'legacy' }, english)
  assert.equal(opened.body.conversation.title, 'My Board')
  assert.equal((await fresh.api('/api/conversations')).body.conversations[0].title, 'My Board', '起好的名字存下来，不再随语言变')
  const chinese = await fixture(t)
  await chinese.api('/api/conversations/open', 'POST', { conversationId: 'legacy' })
  assert.equal((await chinese.api('/api/conversations', 'GET', undefined, english)).body.conversations[0].title, '我的画板')
  // MCP makes a board without a name in no language: 新画板, until the user decides (#544).
  assert.equal((await chinese.api('/api/conversations/open', 'POST', { createNew: true })).body.conversation.title, '新画板')
})

test('书签接口照旧回 {error:{code,message}}，说明跟着请求的语言，代码不变', async t => {
  const { base } = await fixture(t)
  const ask = headers => fetch(`${base}/api/bookmark/metadata`, {
    method: 'POST', body: 'x', headers: { 'x-hicanvas-client': '1', 'content-type': 'text/plain', ...headers },
  })
  const [zh, en] = [await (await ask({})).json(), await (await ask(english)).json()]
  assert.deepEqual(zh, { error: { code: 'unsupported_request_type', message: '需要 JSON 网址请求。' } })
  assert.deepEqual(en, { error: { code: 'unsupported_request_type', message: serverTextEn.bookmark.unsupported_request_type } })
})

// Every name the service says something by is in both tables, so none falls back to its message.
test('服务用到的每一句都在中英两张表里；英文表里没有一个中文字', () => {
  const folder = new URL('./', import.meta.url).pathname
  const named = []
  for (const file of readdirSync(folder).filter(name => name.endsWith('.mjs') && !name.includes('.test.'))) {
    const source = readFileSync(join(folder, file), 'utf8')
    for (const [, key] of source.matchAll(/\b(?:serviceError|serviceSaid|serviceFailure)\('([\w.]+)'/g)) named.push(key)
    if (file.startsWith('svg-')) {
      for (const [, key] of source.matchAll(/\bsvgError\('(\w+)'/g)) named.push(`svg.reasons.${key}`)
      for (const [, key] of source.matchAll(/\bwarn\('(\w+)'/g)) named.push(`svg.removed.${key}`)
    }
  }
  assert.ok(named.length > 200, `只找到 ${named.length} 处`)
  // Were one missing all the same, the answer names it rather than saying nothing.
  assert.equal(describeService(serviceSaid('boards.nothingLikeThis'), 'en'), 'boards.nothingLikeThis')
  for (const key of named) {
    for (const table of [serverText, serverTextEn]) assert.ok(['string', 'function'].includes(typeof sentenceAt(table, key)), key)
  }
  const samples = [[3, 4], [['shape', 'binding']], ['Quarterly']]
  const every = table => Object.values(table).flatMap(words => typeof words === 'string' ? [words] : typeof words === 'function'
    ? samples.flatMap(values => { try { return [words(...values)] } catch { return [] } }) : every(words))
  assert.deepEqual(every(serverTextEn).filter(hasChinese), [])
})
