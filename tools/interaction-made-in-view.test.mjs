import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'

const room = { seen: { top: 56, right: 24, bottom: 76, left: 24 }, fit: { top: 146, right: 48, bottom: 96, left: 48 } }
const near = (value, wanted, what) => assert.ok(Math.abs(value - wanted) < 0.5, `${what}：${value}，应当是 ${wanted}`)
// Made, by a press on the toolbar unless told how, and the view's move let run to its end.
async function make(f, toolId, act = () => f.interaction.pressToolbarButton({ toolId })) {
  await act()
  f.frame()
  f.frame(110)
  const halfway = f.interaction.state.get().camera.z
  f.frame(1000)
  const { camera, selectedIds: [id] } = f.interaction.state.get(), { x, y, props: { w, h } } = f.shapes().find(shape => shape.id === id)
  return { camera, halfway, left: (x + camera.x) * camera.z, top: (y + camera.y) * camera.z, w: w * camera.z, h: h * camera.z }
}

test('刚放的 AI 图片框看不全：画面平滑地缩到整个框在留好的地方正中（#949）', async () => {
  const f = await creationFixture()
  try {
    f.interaction.roomForMade(room)
    const { camera, halfway, left, top, w, h } = await make(f, 'ai-image')
    assert.ok(camera.z < 1 && halfway > camera.z && halfway < 1, `半路 ${halfway}，停在 ${camera.z}`)
    near(top, 146, '上边')
    near(top + h, 800 - 96, '下边')
    near(left + w / 2, 640, '左右居中')
  } finally { f.close() }
})

test('看得全的 AI 框、普通画框，和界面没说要留多少时，画面都不动（#949）', async () => {
  const f = await creationFixture()
  try {
    const release = f.interaction.roomForMade(room)
    assert.equal((await make(f, 'ai-draft')).camera.z, 1, '网页框看得全')
    assert.equal((await make(f, 'frame', () => f.interaction.createAt('frame', { x: 10, y: 10 }))).camera.z, 1, '普通画框，露出去也不动')
    release()
    assert.equal((await make(f, 'ai-image')).camera.z, 1, '界面放手以后')
  } finally { f.close() }
})
