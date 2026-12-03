import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { geo, frame, arrow, both, run, layers } from './layer-order-fixture.mjs'

// Where a copy goes, as the isolated legacy app has it (#309; 2026-12-03, D01-D21,
// AR1-AR8, AL6-AL12). A copy is read as its original's name with a prime.
const five = parent => ['P', 'Q', 'R', 'S', 'T'].map((id, i) => geo(id, 150 + 70 * i, 200 + 40 * i, parent ? { parentId: `shape:${parent}` } : {}))
const page = (...more) => ({ snapshot: run(createCanvasSnapshot(), five(), ...more), names: new Map() })
const framed = () => ({ snapshot: run(createCanvasSnapshot(), geo('A', 40, 640), frame('F', 100, 100, { props: { w: 760, h: 500 } }), five('F'), geo('Z', 900, 640)), names: new Map() })
const idOf = (board, name) => [...board.names].find(([, given]) => given === name)?.[0] ?? `shape:${name}`
const nameOf = (board, id) => board.names.get(id) ?? id.replace('shape:', '')
function copy(board, names, offset) {
  const result = executeCanvasCommands(board.snapshot, [{ type: 'duplicate_shapes', ids: names.map(name => idOf(board, name)), ...(offset && { offset }) }])
  const given = new Map(board.names)
  for (const [from, to] of Object.entries(result.results[0].idMap)) if (to.startsWith('shape:')) given.set(to, nameOf(board, from) + '′')
  return { snapshot: result.snapshot, names: given }
}
const order = board => layers(board.snapshot, board.names)

test('复制：每个副本紧贴在自己的原件正上方，同一层里；组里、画框里、跨层、连续复制都一样', () => {
  for (const [names, expected] of [
    [['R'], 'page: P Q R R′ S T'], [['T'], 'page: P Q R S T T′'], [['P'], 'page: P P′ Q R S T'],
    [['Q', 'R'], 'page: P Q Q′ R R′ S T'], [['P', 'R', 'T'], 'page: P P′ Q R R′ S T T′'], [['T', 'R', 'P'], 'page: P P′ Q R R′ S T T′'],
  ]) assert.equal(order(copy(page(), names)), expected, names.join())
  assert.equal(order(copy(copy(page(), ['R']), ['R′'])), 'page: P Q R R′ R′′ S T', '连着复制两次')
  assert.equal(order(copy(copy(page(), ['P', 'R', 'T']), ['P′', 'R′', 'T′'])), 'page: P P′ P′′ Q R R′ R′′ S T T′ T′′')
  const grouped = page({ type: 'group_shapes', ids: ['shape:Q', 'shape:R', 'shape:S'], groupId: 'shape:H' })
  assert.equal(order(copy(grouped, ['R'])), 'page: P H T | H: Q R R′ S')
  assert.equal(order(copy(grouped, ['Q', 'S'])), 'page: P H T | H: Q Q′ R S S′')
  assert.equal(order(copy(grouped, ['H'])), 'page: P H H′ T | H: Q R S | H′: Q′ R′ S′')
  assert.equal(order(copy(framed(), ['R'])), 'page: A F Z | F: P Q R R′ S T')
  assert.equal(order(copy(framed(), ['P', 'R', 'T'])), 'page: A F Z | F: P P′ Q R R′ S T T′')
  assert.equal(order(copy(framed(), ['A', 'R'])), 'page: A A′ F Z | F: P Q R R′ S T')
  assert.equal(order(copy(framed(), ['F'])), 'page: A F F′ Z | F: P Q R S T | F′: P′ Q′ R′ S′ T′')
  // Pulled out with Option, the copies are made the same way, moved as they are made.
  assert.equal(order(copy(page(), ['P', 'R', 'T'], { x: 500, y: 260 })), 'page: P P′ Q R R′ S T T′')
})

test('复制连着的箭头：副本连着副本，先放在原箭头正上方，再按箭头的规则摆', () => {
  // F B Y C Z D, an arrow from B to C just above C; then C at the top, or B.
  const drawn = (...order) => ({ snapshot: run(createCanvasSnapshot(), order.map(id => id === 'F' ? frame('F', 650, 100) : geo(id, { B: 100, Y: 100, C: 400, Z: 250, D: 400 }[id], { B: 300, Y: 500, C: 300, Z: 250, D: 550 }[id])), arrow('A'), both('A', 'B', 'C')), names: new Map() })
  const legacy = drawn('F', 'B', 'Y', 'C', 'Z', 'D'), cTop = drawn('B', 'Y', 'Z', 'D', 'C'), bTop = drawn('Y', 'Z', 'D', 'C', 'B')
  assert.equal(order(legacy), 'page: F B Y C A Z D')
  for (const [board, names, expected] of [
    [legacy, ['B', 'C', 'A'], 'page: F B B′ Y C C′ A A′ Z D'],
    [legacy, ['B', 'A'], 'page: F B B′ A′ Y C A Z D'],
    [legacy, ['C', 'A'], 'page: F B Y C C′ A A′ Z D'],
    [legacy, ['A'], 'page: F B Y C A A′ Z D'],
    [legacy, ['B', 'C'], 'page: F B B′ Y C C′ A Z D'],
    [cTop, ['B', 'C', 'A'], 'page: B B′ Y Z D C C′ A A′'],
    [cTop, ['B', 'A'], 'page: B B′ A′ Y Z D C A'],
    [cTop, ['C', 'A'], 'page: B Y Z D C C′ A A′'],
    [bTop, ['B', 'A'], 'page: Y Z D C B B′ A A′'],
  ]) assert.equal(order(copy(board, names)), expected, `${order(board)} 复制 ${names.join()}`)
})
