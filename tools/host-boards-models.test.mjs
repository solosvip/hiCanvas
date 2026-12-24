import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createBoards } from '../src/conversations/boards.js'
import { createImageModels } from '../src/image-models/models.js'

// The boards and the image models as an interface gets them from the host (#947): the default one's windows
// and the new one's are drawn from the same data and do the same things with it.

// A window and a service that keep what was asked of them, in order; `answers`: what the service says to each path.
function host(t, answers = {}) {
  const asked = [], real = globalThis.fetch
  globalThis.fetch = async (path, { method = 'GET', body } = {}) => {
    asked.push([method, path, ...body ? [JSON.parse(body)] : []])
    const answer = answers[`${method} ${path}`]
    return Response.json(answer ?? { error: '没有这个地址' }, { status: answer ? 200 : 404 })
  }
  t.after(() => { globalThis.fetch = real })
  const page = {
    document: { title: '海报 · hiCanvas' },
    location: { assign: to => asked.push(['打开', to]), replace: to => asked.push(['换成', to]) },
  }
  return { asked, page, saved: async () => { asked.push(['等存好']) } }
}

test('画板清单：按新建的先后、按最近改过的，还有每块的小样，各要各的', async t => {
  const f = host(t, {
    'GET /api/conversations': { conversations: [{ id: 'b' }, { id: 'a' }] }, 'GET /api/conversations/recent': { conversations: [{ id: 'a' }, { id: 'b' }] },
    'GET /api/conversations/a/look': { look: { count: 1, things: [] } },
  })
  const boards = createBoards({ page: f.page })
  assert.deepEqual(await boards.list(), [{ id: 'b' }, { id: 'a' }])
  assert.deepEqual(await boards.recent(), [{ id: 'a' }, { id: 'b' }])
  assert.deepEqual(await boards.look('a'), { count: 1, things: [] })
})

test('换到另一块画板：先等这块存好，存不上就不走', async t => {
  const f = host(t)
  await createBoards({ currentId: 'a', beforeLeaving: f.saved, page: f.page }).open('b 1')
  assert.deepEqual(f.asked, [['等存好'], ['打开', '/?conversation=b%201']])
  f.asked.length = 0
  const stuck = createBoards({ currentId: 'a', beforeLeaving: async () => { throw new Error('还没存上') }, page: f.page })
  await assert.rejects(stuck.open('b'), /还没存上/)
  await assert.rejects(stuck.create('新的'), /还没存上/)
  assert.deepEqual(f.asked, [], '存不上时，不建也不走')
})

test('新建画板：没写名字就用界面语言里的叫法；建好以后再等一次存好才走', async t => {
  const f = host(t, { 'POST /api/conversations/open': { conversation: { id: 'n' } } })
  const boards = createBoards({ currentId: 'a', beforeLeaving: f.saved, language: () => 'en', page: f.page })
  await boards.create('  ')
  await boards.create(' 海报 ')
  const made = title => [['等存好'], ['POST', '/api/conversations/open', { title }], ['等存好'], ['打开', '/?conversation=n']]
  assert.deepEqual(f.asked, [...made('New Board'), ...made('海报')])
})

test('改名：改的是开着的这块，窗口标题和工具条上的名字一起换；改别的不动它们', async t => {
  const names = [], f = host(t, {
    'PUT /api/conversations/a': { conversation: { id: 'a', title: '新名字' } }, 'PUT /api/conversations/b': { conversation: { id: 'b', title: '别的' } },
  })
  const boards = createBoards({ currentId: 'a', onRenamed: name => names.push(name), page: f.page })
  await boards.rename('b', '别的')
  assert.deepEqual([f.page.document.title, names], ['海报 · hiCanvas', []])
  await boards.rename('a', '新名字')
  assert.deepEqual([f.page.document.title, names], ['新名字 · hiCanvas', ['新名字']])
})

test('删画板：照问的那一刻的版本删；删的是开着的这块就换到下一块，没有下一块回首页', async t => {
  const gone = next => ({ ok: true, nextConversationId: next })
  const answers = {
    'GET /api/canvas?conversation=a': { revision: 'r1' }, 'GET /api/canvas?conversation=b': { revision: 'r2' },
    'DELETE /api/conversations/a': gone('c'), 'DELETE /api/conversations/b': gone('a'),
  }
  const f = host(t, answers), boards = createBoards({ currentId: 'a', beforeLeaving: f.saved, page: f.page })
  assert.equal(await boards.remove('b', await boards.revision('b')), false)
  assert.deepEqual(f.asked, [['GET', '/api/canvas?conversation=b'], ['DELETE', '/api/conversations/b', { expectedRevision: 'r2' }]], '别的画板不用等这块存好')
  f.asked.length = 0
  assert.equal(await boards.remove('a', await boards.revision('a')), true)
  assert.deepEqual(f.asked, [
    ['等存好'], ['GET', '/api/canvas?conversation=a'], ['DELETE', '/api/conversations/a', { expectedRevision: 'r1' }], ['换成', '/?conversation=c'],
  ])
  answers['DELETE /api/conversations/a'] = gone(null)
  await boards.remove('a', 'r1')
  assert.deepEqual(f.asked.at(-1), ['换成', '/'])
})

test('模型：读、换、加、改、删都换成服务的答复，听着的人每次都听到', async t => {
  const one = { models: [{ id: 'm', name: '甲' }], activeModelId: 'm' }, two = { models: [...one.models, { id: 'n', name: '乙' }], activeModelId: 'n' }
  const f = host(t, {
    'GET /api/image-models': one, 'PUT /api/image-models/active': two, 'POST /api/image-models': two, 'PUT /api/image-models/m': one,
    'DELETE /api/image-models/n': one,
  })
  const models = createImageModels(), seen = [], stop = models.subscribe(() => seen.push([models.get().models.length, models.get().loading]))
  assert.deepEqual(models.get(), { models: [], activeModelId: null, loading: true, error: null })
  await models.refresh()
  assert.deepEqual(models.get(), { ...one, loading: false, error: null })
  await models.choose('n')
  await models.save({ name: '丙' })
  await models.save({ name: '甲' }, 'm')
  await models.remove('n')
  assert.deepEqual(f.asked, [
    ['GET', '/api/image-models'], ['PUT', '/api/image-models/active', { modelId: 'n' }], ['POST', '/api/image-models', { name: '丙' }],
    ['PUT', '/api/image-models/m', { name: '甲' }], ['DELETE', '/api/image-models/n'],
  ])
  assert.deepEqual(seen, [[0, true], [1, false], [2, false], [2, false], [1, false], [1, false]])
  stop()
  await models.refresh()
  assert.equal(seen.length, 6, '不听了就不再告诉')
})

test('模型：读不出来留着原因，已知的不丢；改不成只告诉改的人', async t => {
  const answers = { 'GET /api/image-models': { models: [{ id: 'm', name: '甲' }], activeModelId: 'm' } }
  host(t, answers)
  const models = createImageModels()
  await models.refresh()
  const known = models.get()
  await assert.rejects(models.save({ name: '' }), /没有这个地址/)
  assert.equal(models.get(), known, '没改成，看到的还是原来的')
  delete answers['GET /api/image-models']
  await models.refresh()
  assert.deepEqual([models.get().models, models.get().loading, models.get().error.message], [known.models, false, '没有这个地址'])
})
