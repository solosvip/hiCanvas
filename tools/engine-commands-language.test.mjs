import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import {
  assertRecordBasis, createExternalClipboardContent, decodeClipboardContent, describeEdit, executeCanvasCommands, planUrlInsertion,
} from '../engine/index.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #543: what the editing layer's commands, clipboard and checks of what they are given say, in
// the 界面语言 where it is shown. The local service still answers with the 简体中文 sentence, as
// before, so an Agent reading it sees no change.

// The error `run` throws.
function failure(run) {
  try { run() } catch (error) { return error }
  assert.fail('应当出错')
}
// That `error` says `zh` (its message, as the service answers it) and `en` in English.
function says(error, zh, en) {
  assert.equal(error.message, zh, '中文和以前一字不差')
  assert.equal(describeEdit(error, 'zh-cn'), zh)
  assert.equal(describeEdit(error, 'en'), en)
}

const board = () => executeCanvasCommands(createCanvasSnapshot(), [
  { type: 'create_shape', id: 'shape:one', shapeType: 'geo', props: {} },
  { type: 'create_shape', id: 'shape:two', shapeType: 'geo', x: 300, props: {} },
]).snapshot
const run = commands => failure(() => executeCanvasCommands(board(), commands))

test('一批操作和形状：未知操作、批量上限、编号已用、找不到形状或记录', () => {
  says(run([{ type: 'no_such_operation' }]), '未知的画板操作。', 'Unknown board operation.')
  const empty = failure(() => executeCanvasCommands(board(), []))
  assert.match(empty.message, /^每批需要 1 至 \d+ 个操作。$/)
  assert.match(describeEdit(empty, 'en'), /^Each batch needs 1 to \d+ operations\.$/)
  says(run([{ type: 'create_shape', id: 'shape:one', shapeType: 'geo', props: {} }]), '形状 ID 无效或已存在。', 'The shape id isn’t valid or is already used.')
  says(run([{ type: 'update', id: 'shape:none', changes: { x: 1 } }]), '找不到画板记录：shape:none', 'Board record not found: shape:none')
  says(run([{ type: 'nudge_shapes', ids: ['shape:none'], delta: { x: 1, y: 0 } }]), '找不到形状：shape:none', 'Shape not found: shape:none')
})

test('排版、层级、旋转、画框：说清哪一项要什么', () => {
  says(run([{ type: 'reorder_shapes', ids: ['shape:one'], operation: 'top' }]),
    '层级操作必须是 front、forward、backward 或 back。', 'The order change must be front, forward, backward or back.')
  says(run([{ type: 'rotate_shapes', ids: ['shape:one'], origin: { x: 0, y: 0 } }]),
    '旋转需要角度或刻度，两者只能选一个。', 'Rotating needs an angle or a step, not both.')
  says(run([{ type: 'fit_frame_to_content', ids: ['shape:one'], padding: -1 }]),
    '画框留白必须是非负有限数值。', 'Frame padding must be a finite number, zero or more.')
  says(run([{ type: 'nudge_shapes', ids: ['shape:one'], delta: { x: Infinity, y: 0 } }]),
    '画布位移需要有限的 x、y 数值。', 'The move needs finite x and y values.')
})

test('图片、视频和替代文字：要什么样的图片、视频，替代文字多长', () => {
  says(run([{ type: 'crop_image', id: 'shape:one', operation: 'reset' }]), '需要一张图片。', 'An image is needed.')
  const image = { w: 10, h: 10, src: '/assets/a.png', mimeType: 'image/png' }
  says(run([{ type: 'insert_image', image: { ...image, w: 0 } }]), '图片需要有效的来源、尺寸和类型。', 'An image needs a valid source, size and type.')
  const placed = executeCanvasCommands(board(), [{ type: 'insert_image', image }]).snapshot
  const id = Object.values(placed.store).find(record => record.typeName === 'shape' && record.type === 'image').id
  says(failure(() => executeCanvasCommands(placed, [{ type: 'set_image_alt_text', id, altText: 'a'.repeat(10001) }])),
    '替代文字需要不超过 10000 字的文字。', 'Alt text must be text of up to 10000 characters.')
})

test('预留生图框（本机服务经它放图）：每行几张、比例怎么写', () => {
  const reserve = args => run([{ type: 'reserve_image_batch', jobId: 'job', items: [{ id: 'item', holderId: 'shape:holder' }], args }])
  says(reserve({ pageId: 'page:page', columns: 99 }), '每行数量需要 1 至 16。', 'Images per row must be from 1 to 16.')
  // A frame it makes is named in the language the command carries (#573), 简体中文 without one.
  const named = language => executeCanvasCommands(board(), [{ type: 'reserve_image_batch', jobId: 'job',
    items: [{ id: 'item', holderId: 'shape:holder' }], ...language && { language } }]).snapshot.store['shape:holder'].props.name
  assert.deepEqual([named(), named('zh-cn'), named('en')], ['AI 图片', 'AI 图片', 'AI Image'])
})

test('网址和链接：要什么样的网址', () => {
  says(failure(() => planUrlInsertion('ftp://example.com')),
    '请输入不带凭据的完整 HTTP(S) 网址。', 'Enter a full HTTP(S) address without a user name or password.')
  says(run([{ type: 'set_shape_link', id: 'shape:one', url: 3 }]), '链接需要文字网址，清除请传空串。', 'A link needs a text address; send an empty one to clear it.')
})

test('粘贴：内部剪贴板和外部内容出错时说清是哪种', () => {
  says(failure(() => decodeClipboardContent({ 'text/html': '<div data-hicanvas-clipboard="***"></div>' })),
    '内部剪贴板HTML封装无效。', 'The copied board content isn’t valid (HTML).')
  says(failure(() => createExternalClipboardContent({ type: 'url', url: 'https://example.com', source: 'url', extra: true })),
    '外部内容包含不支持的字段。', 'The pasted content has fields that aren’t supported.')
})

test('窗口发来的前置条件：版本不对、目标已变', () => {
  says(failure(() => assertRecordBasis(board(), { version: 2, records: [], memberships: [] }, { ids: [], memberships: [] })),
    '记录前置条件版本或格式无效。', 'The record preconditions’ version or format isn’t valid.')
})

test('选中对象能做的事，名字按界面语言说', async () => {
  const f = await creationFixture()
  try {
    const name = id => f.interaction.getActions().find(action => action.id === id).label
    assert.deepEqual(['copy', 'export-all-as-png', 'rotate-clockwise-fine', 'nudge-left'].map(name), ['复制', '全部导出为 PNG', '顺时针细转', '向左微移'])
    f.interaction.setPreferences({ language: 'en' })
    assert.deepEqual(['copy', 'export-all-as-png', 'rotate-clockwise-fine', 'nudge-left'].map(name),
      ['Copy', 'Export All as PNG', 'Rotate Clockwise Slightly', 'Nudge Left'])
  } finally { f.close() }
})

test('视频、书签、嵌入、扁平化和外部文字：各说一句', () => {
  says(run([{ type: 'insert_video', video: { w: 0, h: 10, src: '/assets/a.mp4', mimeType: 'video/mp4' } }]),
    '视频需要有效尺寸和支持的类型。', 'A video needs a valid size and a supported type.')
  says(run([{ type: 'set_bookmark_url', id: 'shape:one', url: 'https://example.com' }]), '请选择一个可编辑的书签。', 'Select a bookmark that can be edited.')
  says(failure(() => planUrlInsertion('https://example.com', { source: 'drop' })), '未知网址插入来源。', 'Unknown source for adding an address.')
  says(run([{ type: 'flatten_shapes', ids: [] }]), '请选择需要扁平化的对象。', 'Select what to flatten.')
  says(failure(() => createExternalClipboardContent({ type: 'text', richText: { type: 'doc', content: [] } })),
    '外部文字结构无效。', 'The pasted text’s structure isn’t valid.')
})

test('画板快照、媒体放置和粘贴的书签提示：各说一句', () => {
  says(failure(() => executeCanvasCommands({ nope: 1 }, [{ type: 'unlock_all' }])), '无效的画板快照。', 'This isn’t a valid board.')
  const image = { w: 10, h: 10, src: '/assets/a.png', mimeType: 'image/png' }
  says(run([{ type: 'insert_image', args: { pageId: 'page:nope' }, image }]),
    '目标画布无效或与选中对象不一致。', 'The target board isn’t valid or doesn’t match what’s chosen.')
  // A notice, not a failure: the page pasted from an embed became a bookmark.
  const { notice } = planUrlInsertion('https://example.com/a', { source: 'iframe' })
  says(notice, '此网址已作为书签插入；只有支持的 HTTPS 服务可以嵌入。',
    'This address was added as a bookmark; only supported HTTPS services can be embedded.')
})
