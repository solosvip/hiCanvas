import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, realpath, rm, symlink, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fixture } from '../server/test-helpers.mjs'
import { checkBoardFiles } from './data-compat/fetch-files.mjs'
import { checkCopyFolder } from './data-compat/guard.mjs'
import { boardReferences, changedFields, countDifference, movableShapes, recordCounts, snapshotDifference } from './data-compat/inspect.mjs'
import { report } from './data-compat/report.mjs'
import { makeSyntheticData, secrets } from './data-compat/synthetic.mjs'
import { savedAfter, thrownAt } from './data-compat/webkit.mjs'
import { withoutWaiting } from './virtual-time.mjs'

const scratchOf = async t => {
  const scratch = new URL('../.scratch/', import.meta.url).pathname
  await mkdir(scratch, { recursive: true })
  const folder = await mkdtemp(join(scratch, 'data-compat-test-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  return folder
}
const copyIn = async (folder, name = 'copy') => {
  await mkdir(join(folder, name, 'canvas', 'conversations'), { recursive: true })
  return join(folder, name)
}

test('资料副本：只收 .scratch 里、带 canvas 的真实路径', async t => {
  const scratch = await scratchOf(t), home = join(tmpdir(), 'data-compat-no-home'), copy = await copyIn(scratch)
  assert.deepEqual(await checkCopyFolder(copy, { scratch, homes: [home] }), { root: copy, canvas: join(copy, 'canvas') })
  await assert.rejects(checkCopyFolder('copy', { scratch, homes: [home] }), /完整路径/)
  await assert.rejects(checkCopyFolder(scratch, { scratch, homes: [home] }), /\.scratch 里面/)
  const outside = await mkdtemp(join(await realpath(tmpdir()), 'data-compat-outside-'))
  t.after(() => rm(outside, { recursive: true, force: true }))
  await assert.rejects(checkCopyFolder(await copyIn(outside), { scratch, homes: [home] }), /\.scratch 里面/)
  await assert.rejects(checkCopyFolder(await copyIn(scratch, 'empty-no-canvas').then(path => rm(join(path, 'canvas'), { recursive: true }).then(() => path)),
    { scratch, homes: [home] }), /没有 canvas/)
})

test('资料副本：拒绝已安装应用的资料位置、它的子路径和符号链接', async t => {
  const scratch = await scratchOf(t), home = join(scratch, 'home')
  const real = await copyIn(join(home, 'Documents'), 'hiCanvas')
  await assert.rejects(checkCopyFolder(real, { scratch, homes: [home] }), /已安装应用正在用/)
  await assert.rejects(checkCopyFolder(join(real, 'canvas'), { scratch, homes: [home] }), /已安装应用正在用/)
  await assert.rejects(checkCopyFolder(join(home, 'Documents'), { scratch, homes: [home] }), /已安装应用正在用/)
  await assert.rejects(checkCopyFolder(join(home, 'Library', 'Application Support', 'hiCanvas'), { scratch, homes: [home] }), /已安装应用正在用/)
  const pointer = join(scratch, 'pointer')
  await symlink(real, pointer)
  await assert.rejects(checkCopyFolder(pointer, { scratch, homes: [home] }), /已安装应用正在用|符号链接/)
  const other = await copyIn(scratch, 'other'), inner = join(other, 'canvas', 'conversations', 'escape')
  await symlink(real, inner)
  await assert.rejects(checkCopyFolder(other, { scratch, homes: [home] }), /副本里有符号链接/)
  await unlink(inner)
  await symlink(other, join(scratch, 'via'))
  await assert.rejects(checkCopyFolder(join(scratch, 'via'), { scratch, homes: [home] }), /符号链接/)
})

test('页面抛出的错：只记种类和在哪个文件第几行，不记它说了什么', () => {
  const thrown = (name, stack) => Object.assign(new Error(secrets.text), { name, stack })
  // WebKit writes a stack as name@address:line:column; Chromium as "at name (address:line:column)".
  assert.equal(thrownAt(thrown('TypeError', `draw@http://127.0.0.1:5173/assets/index-a1.js?v=2:12:34\nglobal code@http://127.0.0.1:5173/x.js:1:1`)),
    'TypeError @ index-a1.js:12')
  assert.equal(thrownAt(thrown('RangeError', `RangeError: ${secrets.text}\n    at f (http://127.0.0.1:5173/src/main.jsx:7:3)`)), 'RangeError @ main.jsx:7')
  assert.equal(thrownAt(thrown('', `${secrets.text}`)), 'Error')
  assert.equal(thrownAt(undefined), 'Error')
})

test('比较两次读到的画板：数字在容差内算相同，只报字段名不报值', () => {
  const record = (id, x, text) => ({ id, typeName: 'shape', type: 'text', x, props: { richText: { text }, w: 10 } })
  const before = { schema: { v: 1 }, store: { 'shape:a': record('shape:a', 1, secrets.text), 'shape:b': record('shape:b', 2, 'b') } }
  const nudged = { schema: { v: 1 }, store: { 'shape:a': record('shape:a', 1 + 1e-9, secrets.text), 'shape:b': record('shape:b', 2, 'b') } }
  assert.equal(snapshotDifference(before, nudged).same, true)
  const after = { schema: { v: 2 }, store: { 'shape:a': record('shape:a', 1, 'changed'), 'shape:c': { id: 'shape:c', typeName: 'shape', type: 'geo' } } }
  const difference = snapshotDifference(before, after)
  assert.deepEqual(difference.removed, { 'shape:text': 1 })
  assert.deepEqual(difference.added, { 'shape:geo': 1 })
  assert.deepEqual(difference.changed, [{ id: 'shape:a', kind: 'shape:text', fields: ['props.richText.text'] }])
  assert.equal(difference.schema, true)
  assert.deepEqual(changedFields([1, 2], [1, 2 + 1e-9]), [])
  assert.deepEqual(changedFields({ list: [1] }, { list: [1, 2] }), ['list'])
  assert.deepEqual(countDifference({ 'shape:geo': 2, page: 1 }, { 'shape:geo': 1, page: 1, 'asset:image': 1 }), { 'shape:geo': [2, 1], 'asset:image': [0, 1] })
  assert.deepEqual(recordCounts(before), { 'shape:text': 2 })
})

test('能不能用方向键挪动：看记录，锁定的和装在锁定画框里的不算（#857）', () => {
  const shape = (id, parentId, isLocked = false) => ({ id, typeName: 'shape', type: 'geo', parentId, isLocked })
  const store = Object.fromEntries([{ id: 'page:p', typeName: 'page' }, shape('shape:free', 'page:p'), shape('shape:locked', 'page:p', true),
    shape('shape:inside', 'shape:locked'), shape('shape:deeper', 'shape:inside')].map(record => [record.id, record]))
  assert.equal(movableShapes({ store }), 1)
  delete store['shape:free']
  assert.equal(movableShapes({ store }), 0)
})

test('电脑忙、存得慢时照样等到存上；一直没存上就说出来，不当成没东西可动（#857）', async t => {
  let revision = 7
  const read = async () => revision, quick = { every: 5 }
  // Later than the two quiet seconds that used to be taken for "nothing to move".
  const slow = async () => { setTimeout(() => { revision = 8 }, 2300) }
  assert.equal(await withoutWaiting(t, () => savedAfter(slow, read, quick)), 8)
  assert.equal(await withoutWaiting(t, () => savedAfter(async () => {}, read, { ...quick, timeout: 60 })), null)
  const same = snapshotDifference({ store: {} }, { store: {} }), seen = { exceptions: [], consoleErrors: 0, refused: 0, crashed: false }
  const current = { ready: true, shapes: 1, drawn: 1, openWrites: same, roundTrip: { stuck: true }, seen }
  const { problems } = report({ boards: [{ n: 1, id: 'board-1', current }], oldVersion: '0.0.16', skippedOld: '测试' })
  assert.deepEqual(problems, ['画板 #1（board-1）：全选后按方向键，画板没有存上'])
})

test('认出画板指向的文件：本机、内嵌、外部各归各类，指向不存在的资源记录单列', () => {
  const store = {
    'asset:i': { id: 'asset:i', typeName: 'asset', type: 'image', props: { src: '/page-assets/p/a.png' } },
    'asset:v': { id: 'asset:v', typeName: 'asset', type: 'video', props: { src: 'data:video/mp4;base64,AA' } },
    'asset:b': { id: 'asset:b', typeName: 'asset', type: 'bookmark', props: { image: '/c/x/assets/m-media-import-1.png', favicon: 'https://e.invalid/i' } },
    'shape:p': { id: 'shape:p', typeName: 'shape', type: 'embed', meta: { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: '/assets/p.html' }, props: {} },
    'shape:lost': { id: 'shape:lost', typeName: 'shape', type: 'image', props: { assetId: 'asset:gone' } },
  }
  const { references, dangling } = boardReferences({ store }, 'board-1')
  assert.deepEqual(references.map(item => [item.kind, item.where, item.path]), [
    ['image', 'local', '/c/board-1/page-assets/p/a.png'], ['video', 'inline', undefined], ['bookmark-image', 'local', '/c/x/assets/m-media-import-1.png'],
    ['bookmark-icon', 'external', undefined], ['page', 'local', '/c/board-1/assets/p.html'],
  ])
  assert.deepEqual(dangling, [{ recordId: 'shape:lost' }])
})

test('合成资料经本机服务：每个文件都取得到；丢一个文件就报出来，报告里没有画板内容', async t => {
  const { base, root, api } = await fixture(t)
  const made = await makeSyntheticData(base, root)
  const { body } = await api(`/api/canvas?conversation=${made.full}`)
  const files = await checkBoardFiles(base, made.full, body.snapshot)
  assert.deepEqual(files.missing, [])
  assert.deepEqual(files.dangling, [])
  assert.deepEqual([files.local, files.inline, files.external], [5, 2, 0], `本机 ${files.local}、内嵌 ${files.inline}、外部 ${files.external}`)
  const kinds = new Set(Object.keys(recordCounts(body.snapshot)))
  for (const kind of ['shape:geo', 'shape:text', 'shape:arrow', 'shape:group', 'shape:frame', 'shape:image', 'shape:video', 'shape:bookmark',
    'shape:embed', 'asset:image', 'asset:video', 'asset:bookmark', 'binding:arrow']) assert.ok(kinds.has(kind), `合成画板缺 ${kind}`)
  await unlink(join(root, 'conversations', made.full, 'assets', 'synthetic-media-import-preview.png'))
  const broken = await checkBoardFiles(base, made.full, body.snapshot)
  assert.deepEqual(broken.missing.map(item => item.kind), ['bookmark-image'])
  const changed = structuredClone(body.snapshot)
  for (const record of Object.values(changed.store)) if (record.type === 'text') record.props.richText = { type: 'doc', content: [] }
  const seen = { exceptions: ['TypeError @ app.js:1'], consoleErrors: 1, refused: 2, crashed: false }
  const current = { ready: true, shapes: 3, drawn: 2, openWrites: snapshotDifference(body.snapshot, changed),
    roundTrip: { difference: snapshotDifference(changed, body.snapshot) }, seen }
  const boards = [{ n: 1, id: made.full, counts: recordCounts(body.snapshot), files: broken, current }]
  const { lines, problems } = report({ boards, oldVersion: '0.0.16', skippedOld: '测试' })
  const text = JSON.stringify({ lines, problems, boards })
  for (const secret of Object.values(secrets)) assert.ok(!text.includes(secret), `报告里出现了 ${secret}`)
  assert.ok(problems.some(line => line.includes('取不到文件（bookmark-image')))
  assert.ok(problems.some(line => line.includes('只画出 2/3')))
  assert.ok(problems.some(line => line.includes('props.richText')))
  assert.ok(problems.some(line => line.includes('TypeError @ app.js:1')))
  // The old app missing a file the new one has is its own problem; one both miss is reported once.
  const same = snapshotDifference(body.snapshot, body.snapshot), quiet = { exceptions: [], consoleErrors: 0, refused: 0, crashed: false }
  const old = missing => ({ read: same, files: { local: 5, missing }, ready: true, counts: {}, openWrites: same, seen: quiet })
  const lost = [{ kind: 'bookmark-image', recordId: 'asset:bookmark' }], other = [{ kind: 'video', recordId: 'asset:clip-file' }]
  const oldOnly = report({ boards: [{ ...boards[0], current: undefined, old: old(other) }], oldVersion: '0.0.16' }).problems
  assert.ok(oldOnly.some(line => line.includes('0.0.16 取不到文件（video，asset:clip-file）')))
  const both = report({ boards: [{ ...boards[0], current: undefined, old: old(lost) }], oldVersion: '0.0.16' }).problems
  assert.deepEqual(both.filter(line => line.includes('取不到文件')).length, 1)
  // An old app with our own editor is judged by what it draws, not by its editor's records (#857).
  const drew = drawn => report({ boards: [{ n: 1, id: 'board-1', old: { ...old([]), drawn, shapes: 3 } }], oldVersion: '0.0.320' })
  assert.deepEqual(drew(2).problems, ['画板 #1（board-1）：0.0.320 只画出 2/3 个形状'])
  assert.deepEqual(drew(3).problems, [])
  assert.ok(drew(3).lines.some(line => line.includes('0.0.320 打开新版存过的画板：1/1 块')))
})
