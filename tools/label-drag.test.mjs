import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { arrow, board, geo, group } from './words-fixture.mjs'

// Pressing an arrow's label without Option (#312). Every expectation was read from the isolated
// legacy editor with native input, 2026-12-03 (N34): pressed on the label at (200, 230), moved
// to (206, 233), let go at (260, 232). One difference is chosen, not read: legacy counts the
// label's move from where the drag began, 54 along (0.77); ours from the press, 60 (0.8), so the
// label stays under the pointer (the user's decision, 2026-12-03).
const B = geo('B', 400, 200, 200, 160), X = arrow('X', 100, 230, 200, 0), G = geo('G', 100, 400, 80, 60)
const plain = [B, X, G], grouped = [...plain, group('grp', 'X', 'G')]

// Pressed on the label, past the drag distance, then on to where it is let go.
async function pullLabel({ f, press, drag }) {
  press(200, 230)
  drag(206, 233)
  drag(260, 232)
  await f.pointer('up', 260, 232)
}

async function pressLabel(commands, clicks) {
  return board(commands, async found => {
    const { f, shape, seen } = found
    for (const at of clicks) {
      f.wait()
      await f.click(...at)
    }
    await pullLabel(found)
    const { props } = shape('X')
    return { at: Math.round(props.labelPosition * 100) / 100, bend: props.bend, seen: seen(), commits: f.commits.length }
  })
}

test('没选中的箭头、组里的箭头（组选没选中都一样）：按在字上拖是拖字，字从按下的点起跟着指针走；松手只选中这条箭头', async () => {
  for (const [what, commands, clicks, focus] of [
    ['没选中', plain, [], 'page:page'],
    ['组没选中', grouped, [], 'grp'],
    ['组选中', grouped, [[150, 230]], 'grp'],
  ]) {
    assert.deepEqual(await pressLabel(commands, clicks), { at: .8, bend: 0, seen: [['X'], focus], commits: 1 }, what)
  }
})

test('选中的箭头（页面上或组里）：字压在中间那个弯曲用的点上，按下去拖的是这个点，字不动', async () => {
  for (const [what, commands, clicks, focus] of [
    ['页面上选中', plain, [[150, 230]], 'page:page'],
    ['组里选中', grouped, [[150, 230], [150, 230]], 'grp'],
  ]) {
    assert.deepEqual(await pressLabel(commands, clicks), { at: .5, bend: 2, seen: [['X'], focus], commits: 1 }, what)
  }
})

test('双击箭头就在改字；过一会儿再按在字上拖，还在改这段字，字和箭头都不动', async () => {
  for (const [what, commands] of [['页面上', plain], ['组里', grouped]]) {
    await board(commands, async found => {
      const { f, shape, double, editing } = found
      f.wait()
      await double(150, 230)
      assert.equal(editing(), 'X', what)
      f.wait(2000)
      await pullLabel(found)
      const { props } = shape('X')
      assert.deepEqual([editing(), props.labelPosition, props.bend], ['X', .5, 0], what)
    })
  }
})
