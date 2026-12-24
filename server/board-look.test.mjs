import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, stat, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { boardLook } from './board-look.mjs'
import { prepareNodeTextLayout } from './text-layout.mjs'
import { fixture } from './test-helpers.mjs'

// What a board looks like, small (#957): the menu of boards draws it without opening the board.
prepareNodeTextLayout()
const board = commands => executeCanvasCommands(createCanvasSnapshot(), commands).snapshot
const make = (id, shapeType, x, y, props, rest) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props, ...rest })
const block = (id, x, y, w, h, rest) => make(id, 'geo', x, y, { w, h }, rest)
const boxes = look => look.things.map(({ type, x, y, w, h }) => [type, x, y, w, h])

test('小样：东西照画的先后排，画框里的按画板上的位置，转过的按占的地方；看不见的只算件数，组本身不算', () => {
  const look = boardLook(board([
    make('frame', 'frame', 100, 50, { w: 400, h: 300 }),
    make('inside', 'geo', 20, 30, { w: 60, h: 40, geo: 'ellipse', color: 'red', fill: 'solid' }, { parentId: 'shape:frame' }),
    block('turned', 700, 0, 100, 50, { rotation: Math.PI / 2 }),
    block('unseen', 0, 0, 10, 10),
    { type: 'update', id: 'shape:unseen', changes: { opacity: 0 } },
    block('one', 800, 0, 10, 10),
    block('two', 820, 0, 10, 10),
    { type: 'group_shapes', ids: ['shape:one', 'shape:two'], groupId: 'shape:pair' },
    make('note', 'note', 0, 500, { color: 'yellow' }),
    make('words', 'text', 0, 900, {}, { text: '一句话' }),
  ]))
  assert.equal(look.count, 8, '画框、画框里的、转过的、看不见的、组里两个、便签、文字；组本身不算')
  const [words, ...rest] = boxes(look).toReversed(), [, inside] = look.things
  assert.deepEqual(rest.toReversed(), [
    ['frame', 100, 50, 400, 300], ['geo', 120, 80, 60, 40], ['geo', 650, 0, 50, 100], ['geo', 800, 0, 10, 10], ['geo', 820, 0, 10, 10],
    ['note', 0, 500, 200, 200],
  ], '转了九十度的，横竖对调')
  assert.deepEqual([inside.geo, inside.color, inside.fill], ['ellipse', 'red', 'solid'])
  assert.ok(words[0] === 'text' && words[3] > 0, '文字量过才知道多宽')
  assert.ok(!JSON.stringify(look).includes('一句话'), '不带画板上的字')
  assert.deepEqual(boardLook(createCanvasSnapshot()), { count: 0, things: [] })
})

test('小样：图只给画板自己存着的那些的地址，别的网站的不去要', () => {
  const file = { name: '', w: 10, h: 10, mimeType: 'image/png', isAnimated: false }
  const picture = (id, src) => [
    { type: 'put', record: { id: `asset:${id}`, typeName: 'asset', type: 'image', meta: {}, props: { ...file, src } } },
    make(id, 'image', 0, 0, { w: 10, h: 10, assetId: `asset:${id}` }),
  ]
  const look = boardLook(board([...picture('own', '/c/legacy/assets/a.png'), ...picture('far', 'https://example.com/a.png')]))
  assert.deepEqual(look.things.map(thing => thing.src), ['/c/legacy/assets/a.png', undefined])
})

test('小样：东西太多时只留最大的六十样，先后不变；件数照实', () => {
  const small = Array.from({ length: 200 }, (_, i) => block(`small-${i}`, i * 20, 0, 10, 10))
  const large = Array.from({ length: 60 }, (_, i) => block(`large-${i}`, i * 200, 100 + i, 100 + i, 100))
  const look = boardLook(board(small.flatMap((one, i) => i % 4 ? [one] : [one, ...large.slice(i / 4, i / 4 + 1)]).concat(large.slice(50))))
  assert.equal(look.count, 260)
  assert.deepEqual(look.things.map(thing => thing.y), large.map(one => one.y))
})

test('本机服务：小样只读不写，画板改了才重算；没打开过的、删掉的、不存在的各有说法', async t => {
  const { api, workspace, root } = await fixture(t)
  const { id } = (await api('/api/conversations/open', 'POST', { title: '海报' })).body.conversation
  const file = join(root, 'conversations', id, 'state.json'), look = async () => (await api(`/api/conversations/${id}/look`)).body.look
  assert.deepEqual(await look(), { count: 0, things: [] })
  const { revision } = await workspace.read(id)
  await workspace.submitCommands(id, revision, '测试', () => [block('one', 10, 20, 30, 40)])
  const kept = await readFile(file, 'utf8'), { mtimeMs } = await stat(file)
  assert.deepEqual(boxes(await look()), [['geo', 10, 20, 30, 40]])
  assert.deepEqual([await readFile(file, 'utf8'), (await stat(file)).mtimeMs], [kept, mtimeMs])
  assert.equal(await workspace.look(id), await workspace.look(id), '画板没变，不重算')
  const { id: unopened } = await workspace.open({ title: '还没打开过' })
  assert.deepEqual((await api(`/api/conversations/${unopened}/look`)).body.look, { count: 0, things: [] })
  await assert.rejects(stat(join(root, 'conversations', unopened, 'state.json')), { code: 'ENOENT' }, '看一眼不替它建文件')
  await api(`/api/conversations/${id}`, 'DELETE', { expectedRevision: (await workspace.read(id)).revision })
  assert.equal((await api(`/api/conversations/${id}/look`)).status, 410)
  assert.equal((await api('/api/conversations/00000000-0000-0000-0000-000000000000/look')).status, 404)
})

test('本机服务：旧的多页画板按合成一张以后的样子给，存着的那份不动', async t => {
  const { workspace, root } = await fixture(t), { id } = await workspace.open()
  const { revision, snapshot } = structuredClone(await workspace.read(id))
  const { store } = executeCanvasCommands(snapshot, [block('left', 0, 0, 100, 100), block('right', 0, 0, 100, 100)]).snapshot
  const page = Object.values(store).find(record => record.typeName === 'page'), second = { ...page, id: 'page:two', index: 'a2' }
  const two = { ...store, 'page:two': second, 'shape:right': { ...store['shape:right'], parentId: 'page:two' } }
  const file = join(root, 'conversations', id, 'state.json'), text = JSON.stringify({ revision, snapshot: { ...snapshot, store: two } })
  await writeFile(file, text)
  const { count, things: [left, right] } = await workspace.look(id)
  assert.equal(count, 2)
  assert.ok(right.x >= left.x + left.w, '两页并排，不叠在一起')
  assert.equal(await readFile(file, 'utf8'), text)
})

test('本机服务：最近改过的画板排最前；给外面 AI 的那份清单照旧按新建的先后，不多出东西', async t => {
  const { api, root } = await fixture(t), ids = []
  for (const title of ['先建的', '后建的']) ids.push((await api('/api/conversations/open', 'POST', { title })).body.conversation.id)
  const at = '2026-01-02T03:04:05.000Z', later = '2026-01-03T03:04:05.000Z'
  for (const [id, time] of [[ids[0], later], [ids[1], at]]) await utimes(join(root, 'conversations', id, 'state.json'), new Date(time), new Date(time))
  const recent = (await api('/api/conversations/recent')).body.conversations.filter(one => ids.includes(one.id))
  assert.deepEqual(recent.map(({ title, changedAt }) => [title, changedAt]), [['先建的', later], ['后建的', at]])
  const listed = (await api('/api/conversations')).body.conversations.filter(one => ids.includes(one.id))
  assert.deepEqual(listed.map(one => Object.keys(one).sort()), [['createdAt', 'id', 'title'], ['createdAt', 'id', 'title']])
})
