import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { compositedLayers } from './webkit-inspect.mjs'

const gone = 'Protocol error (LayerTree.reasonsForCompositingLayer): Missing render layer for given layerId'

// A page whose inspector answers as `answer` says when asked why a layer of the `round`th list is one, and as `node`
// says when asked for a layer's node.
function pageAnswering(answer, node = () => {}) {
  let round = 0
  const sent = []
  const session = { send: async (method, given) => {
    sent.push(method)
    if (method === 'DOM.getDocument') return { root: { nodeId: 1 } }
    if (method === 'LayerTree.layersForNode') {
      round++
      return { layers: [{ layerId: `${round}-a`, nodeId: 2 }, { layerId: `${round}-b`, nodeId: 3 }] }
    }
    if (method === 'DOM.resolveNode') {
      node(round)
      return { object: { objectId: String(given.nodeId) } }
    }
    if (method === 'Runtime.callFunctionOn') return { result: { value: { tag: 'DIV' } } }
    if (method === 'LayerTree.reasonsForCompositingLayer') answer(round, given.layerId)
    return { compositingReasons: {} }
  } }
  const delegate = { _session: session, _updateViewport: () => {} }
  const page = { _connection: { toImpl: () => ({ delegate, browserContext: { _options: {} } }) } }
  return { page, sent, rounds: () => round }
}
const fail = message => { throw new Error(message) }

test('问图层：中间页面又画了一次、有的图层没了，整份重新问，读出来的是后一份（#921）', async () => {
  const { page, sent, rounds } = pageAnswering((round, id) => { if (round === 1 && id === '1-b') fail(gone) })
  assert.deepEqual((await compositedLayers(page)).map(layer => layer.layerId), ['2-a', '2-b'])
  assert.equal(rounds(), 2)
  assert.equal(sent.filter(method => method === 'LayerTree.disable').length, 1)
  assert.equal(sent.at(-1), 'LayerTree.disable')
})

test('问图层：图层对应的那个节点中间没了，也整份重新问', async () => {
  const { page, rounds } = pageAnswering(() => {}, round => { if (round === 1) fail('Missing node for given nodeId') })
  assert.equal((await compositedLayers(page)).length, 2)
  assert.equal(rounds(), 2)
})

test('问图层：一直问不齐就报错，说是图层一直在变', async () => {
  const { page, sent, rounds } = pageAnswering(() => fail(gone))
  await assert.rejects(compositedLayers(page), /图层一直在变.*Missing render layer/)
  assert.equal(rounds(), 5)
  assert.equal(sent.at(-1), 'LayerTree.disable')
})

test('问图层：别的错照样立刻报，不重问', async () => {
  const { page, rounds } = pageAnswering((round, id) => fail(id.endsWith('a') ? gone : 'Target closed'))
  await assert.rejects(compositedLayers(page), /^Error: Target closed$/)
  assert.equal(rounds(), 1)
})
