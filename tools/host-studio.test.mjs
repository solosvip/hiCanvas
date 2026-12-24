import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { openingOptions } from '../src/new-editor/opening.js'
import { createStudioBoards } from '../src/new-editor/studio-boards.js'

// The host's side of the studio interface (#947): the boards as its menu and window show them, and the switch that opens
// it, which stays with the window. What is done with a board is boards.js' (host-boards-models.test.mjs).
const board = (id, changedAt, title = `画板 ${id}`) => ({ id, title, changedAt })
function boards(list) {
  const asked = [], source = {
    currentId: 'a', list, recent: async () => source.list, revision: async () => 'r1', open: async () => {}, create: async () => {},
    look: async id => { asked.push(id); return { count: asked.length, things: [] } },
    rename: async (id, title) => ({ id, title: title.trim() }),
    remove: async id => { source.list = source.list.filter(one => one.id !== id); return id === 'a' },
  }
  return { asked, source }
}

test('画板列表：先出名字和时间，再一块块出小样；没改过的不重读小样，重读时原来的小样还在', async () => {
  const { asked, source } = boards([board('b', 3), board('a', 2), board('c', 1)]), studio = createStudioBoards(source, { name: '打开时的名字' })
  assert.deepEqual([studio.get().name, studio.get().boards, studio.get().loading], ['打开时的名字', [], true])
  const seen = []
  studio.subscribe(() => seen.push(studio.get().boards.map(one => one.look?.count ?? 0).join('')))
  await studio.refresh({ looks: 2 })
  assert.deepEqual(asked, ['b', 'a'], '只要前两块的')
  assert.deepEqual(seen, ['', '000', '100', '120'])
  assert.equal(studio.get().name, '画板 a', '名字照清单里开着的那块')
  source.list = [board('c', 9), board('b', 3), board('a', 2)]
  await studio.refresh({ looks: Infinity })
  assert.deepEqual(asked, ['b', 'a', 'c'], '改过的才再读')
  assert.deepEqual(seen.slice(4), ['120', '012', '312'], '读着的时候，看过的小样一直在')
})

test('画板列表：读不到时留着原因和已知的；小样读不到只空着那一块；后一次刷新作数', async () => {
  const { source } = boards([board('a', 1), board('b', 1)]), studio = createStudioBoards(source)
  const look = source.look
  source.look = async id => { if (id === 'a') throw new Error('打不开'); return look(id) }
  await studio.refresh({ looks: 5 })
  assert.deepEqual(studio.get().boards.map(one => Boolean(one.look)), [false, true])
  const recent = source.recent
  source.recent = async () => { throw new Error('服务没答复') }
  await studio.refresh()
  assert.deepEqual([studio.get().error.message, studio.get().boards.length, studio.get().loading], ['服务没答复', 2, false])
  let late
  source.recent = () => new Promise(resolve => { late = resolve })
  const slow = studio.refresh()
  source.recent = recent
  await studio.refresh()
  late([board('z', 1)])
  await slow
  assert.deepEqual([studio.get().boards.map(one => one.id), studio.get().error], [['a', 'b'], null])
})

test('改名：清单里的跟着换，改的是开着的这块时左上角的名字也换；删掉别的就从清单拿掉，删的是开着的这块由宿主带走', async () => {
  const { source } = boards([board('a', 1), board('b', 1)]), studio = createStudioBoards(source)
  await studio.refresh()
  await studio.rename('b', ' 乙 ')
  assert.deepEqual([studio.get().name, studio.get().boards.map(one => one.title)], ['画板 a', ['画板 a', '乙']])
  await studio.rename('a', '甲')
  assert.deepEqual([studio.get().name, studio.get().boards.map(one => one.title)], ['甲', ['甲', '乙']])
  await studio.remove('b', 'r1')
  assert.deepEqual(studio.get().boards.map(one => one.id), ['a'])
  await studio.remove('a', 'r1')
  assert.deepEqual(studio.get().boards.map(one => one.id), ['a'], '页面正在换到下一块，清单不先空掉')
})

test('?ui=studio 打开过，这个窗口接着打开的画板也用它；写了别的 ?ui= 就不再用；窗口不给存就只管这一次', () => {
  const kept = new Map(), storage = {
    getItem: key => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value) }, removeItem: key => { kept.delete(key) },
  }
  const studio = search => openingOptions({ search, storage }).studioUi
  assert.equal(studio('?conversation=a'), false)
  assert.equal(studio('?conversation=a&ui=studio'), true)
  assert.equal(studio('?conversation=b'), true, '从菜单换到另一块画板')
  assert.equal(openingOptions({ search: '?conversation=b&ui=minimal', storage }).minimalUi, true)
  assert.equal(studio('?conversation=b'), false)
  studio('?ui=studio')
  assert.equal(studio('?ui=default'), false)
  assert.equal(kept.size, 0)
  const shut = { getItem() { throw new Error('不给读') }, setItem() { throw new Error('不给写') }, removeItem() { throw new Error('不给删') } }
  assert.equal(openingOptions({ search: '?ui=studio', storage: shut }).studioUi, true)
  assert.equal(openingOptions({ search: '', storage: shut }).studioUi, false)
})
