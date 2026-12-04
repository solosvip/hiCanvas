import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creationFixture } from './creation-test-fixture.mjs'

// The channel says the request got no answer: the work stays on screen and the tools go
// on as after a save; the next write takes it along (#394, ADR 0018).
const unreachable = () => Object.assign(new Error('本机服务没有回应'), { code: 'unreachable' })
async function offline() {
  const link = { down: true }
  const f = await creationFixture({ beforeCommit: () => { if (link.down) throw unreachable() } })
  f.interaction.setTool('geo')
  const reply = await f.click(300, 300)
  return { f, link, reply, id: f.interaction.state.get().selectedIds[0] }
}

test('服务没回应时新建的形状留在画面上、照常选中回到选择工具，下一次新建连同它一起存上', async () => {
  const { f, link, reply, id } = await offline()
  try {
    assert.equal(reply.unsaved.code, 'unreachable')
    assert.ok(f.session.store.has(id))
    assert.equal(f.current().store[id], undefined)
    assert.equal(f.interaction.state.get().toolId, 'select')
    assert.equal(f.session.state.get().pending.reason, 'unsaved')
    link.down = false
    f.interaction.setTool('geo'); await f.click(800, 500)
    assert.equal(f.shapes().length, 2)
    assert.ok(f.current().store[id])
    assert.equal(f.session.state.get().pending, null)
    assert.ok(f.commits.at(-1).commands.some(command => command.record?.id === id))
  } finally { f.close() }
})

test('没保存时撤销：先把它存上，再撤掉这一笔', async () => {
  const { f, link, id } = await offline()
  try {
    link.down = false
    await f.key('z', { metaKey: true })
    assert.equal(f.session.store.has(id), false)
    assert.equal(f.shapes().length, 0)
    assert.equal(f.session.state.get().pending, null)
    assert.equal(f.commits.filter(request => !request.recordBasis).length, 2)
  } finally { f.close() }
})

test('服务一直没回应时撤销不动画面，没保存的照样留着', async () => {
  const { f, id } = await offline()
  try {
    await assert.rejects(f.session.undo(), /没有回应/)
    assert.ok(f.session.store.has(id))
    assert.equal(f.session.state.get().pending.reason, 'unsaved')
    assert.equal(f.session.state.get().isSubmitting, false)
  } finally { f.close() }
})
