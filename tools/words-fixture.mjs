import { creationFixture } from './creation-test-fixture.mjs'

// Boards of objects with words, and clicks on them that are not double clicks of the
// ones before. Import renderer-test-fonts.mjs first.
export const doc = text => ({ type: 'doc', content: [{ type: 'paragraph', ...(text && { content: [{ type: 'text', text }] }) }] })
export const create = (id, shapeType, x, y, props = {}, extra = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, props, ...extra })
export const geo = (id, x, y, w = 200, h = 160, props, extra) => create(id, 'geo', x, y, { w, h, fill: 'solid', ...props }, extra)
export const frame = (id, x, y, w = 300, h = 200, extra) => create(id, 'frame', x, y, { w, h, name: id }, extra)
export const arrow = (id, x, y, w, h = 0, props) => create(id, 'arrow', x, y, { start: { x: 0, y: 0 }, end: { x: w, y: h }, richText: doc('Lab'), ...props })
export const line = (id, x, y) => create(id, 'line', x, y, { points: { a1: { id: 'a1', index: 'a1', x: 0, y: 0 }, a2: { id: 'a2', index: 'a2', x: 200, y: 0 } } })
export const card = { type: 'put', record: { id: 'shape:a', typeName: 'shape', type: 'bookmark', parentId: 'page:page', index: 'a1', x: 300, y: 200, rotation: 0, isLocked: false, opacity: 1, meta: {}, props: { w: 300, h: 320, assetId: null, url: 'https://example.invalid' } } }
export const group = (id, ...ids) => ({ type: 'group_shapes', ids: ids.map(value => `shape:${value}`), groupId: `shape:${id}` })
export const name = id => id && id.replace('shape:', '')

export async function board(commands, run, options = {}) {
  const f = await creationFixture({ commands, measureFrameTitle: text => text.length * 7 + 12, ...options }), state = () => f.interaction.state.get()
  const click = async (x, y, extra) => { f.wait(); f.pointer('move', x, y, { buttons: 0 }); return f.click(x, y, extra) }
  const double = async (x, y, extra) => { await click(x, y, extra); await f.click(x, y, extra) }
  const press = (x, y, extra) => { f.wait(); f.pointer('down', x, y, extra) }, drag = (x, y, extra) => f.pointer('move', x, y, extra)
  const seen = () => [state().selectedIds.map(name), name(state().focusedGroupId)], editing = () => name(state().textEditing?.id) || null
  try { return await run({ ...f, f, state, click, double, press, drag, seen, editing, calm: () => f.interaction.editText({ type: 'finish' }), shape: id => f.shapes().find(shape => shape.id === `shape:${id}`), now: id => f.session.store.get(`shape:${id}`), hover: (x, y) => { f.pointer('move', x, y, { buttons: 0 }); return name(state().hoveredId) } }) } finally { f.close() }
}
