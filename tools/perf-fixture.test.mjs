import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { createCanvasSnapshot, sanitizeCanvasSnapshot } from '../model/index.js'
import { median, repositoryRoot, scratchPath, summarizeFrames } from './perf/config.mjs'
import { createFixture, syntheticPng } from './perf/fixture.mjs'
import { createConversations } from '../server/conversations.mjs'
import { executeCanvasCommands } from '../engine/index.js'

test('性能预置分批提交命令，先写资源与父形状，记录一致且版本按批数前进', async t => {
  const { prepareFixture, fixtureBatchSize } = await import('./perf/prepare.mjs')
  await mkdir(join(repositoryRoot, '.scratch'), { recursive: true })
  const root = await mkdtemp(join(repositoryRoot, '.scratch/perf-prepare-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const workspace = createConversations(root), { id } = await workspace.open()
  const current = await workspace.read(id)
  const framed = executeCanvasCommands(current.snapshot, [{ type: 'create_shape', id: 'shape:perf-parent', shapeType: 'frame' }]).snapshot
  const fixture = createFixture(500, framed)
  // Deliberately put children and images ahead of parents and assets, across a batch boundary.
  const moved = (key, record) => key === 'shape:perf-1' ? { ...record, parentId: 'shape:perf-parent' } : record
  const store = Object.fromEntries(Object.entries(fixture.snapshot.store).reverse().map(([key, record]) => [key, moved(key, record)]))
  const snapshot = { ...fixture.snapshot, store }
  const original = structuredClone(snapshot), batches = []
  const observed = { submitCommands: (canvasId, revision, actor, factory) => workspace.submitCommands(canvasId, revision, actor, async source => {
    const commands = await factory(source)
    batches.push({ revision, actor, count: commands.length })
    return commands
  }).then(result => { batches.at(-1).nextRevision = result.revision; return result }) }
  const saved = await prepareFixture(observed, id, current, snapshot)
  assert.ok(fixtureBatchSize <= 500)
  assert.equal(batches.length, Math.ceil(Object.keys(snapshot.store).length / fixtureBatchSize))
  assert.equal(batches[0].revision, current.revision)
  for (const [index, batch] of batches.entries()) {
    assert.equal(batch.actor, 'perf-fixture')
    assert.ok(batch.count > 0 && batch.count <= fixtureBatchSize)
    assert.notEqual(batch.revision, batch.nextRevision)
    if (index) assert.equal(batch.revision, batches[index - 1].nextRevision)
  }
  assert.equal(new Set(batches.map(batch => batch.nextRevision)).size, batches.length)
  assert.equal(saved.revision, batches.at(-1).nextRevision)
  assert.equal((await workspace.read(id)).revision, saved.revision)
  assert.deepEqual(saved.snapshot.store, snapshot.store)
  assert.deepEqual((await workspace.read(id)).snapshot.store, snapshot.store)
  assert.deepEqual(snapshot, original)
})

test('隔离目录只认本工作区 .scratch 里面的，外面的和经符号链接绕出去的都拒绝，什么都不先建', async t => {
  const root = await mkdtemp(join(repositoryRoot, '.scratch/perf-path-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  assert.equal(await scratchPath(join(root, 'board')), join(root, 'board'))
  await assert.rejects(scratchPath('/tmp/hiCanvas-real-data'), /worktree .scratch/)
  await symlink('/tmp', join(root, 'redirect'))
  await assert.rejects(scratchPath(join(root, 'redirect/not-created')), /符号链接/)
  assert.deepEqual(await readdir(root), ['redirect'])
})

test('独立预览与新建服务画板生成同一图鉴，层序键也必须逐字相同', async t => {
  const dir = await mkdtemp(join(repositoryRoot, '.scratch/perf-identical-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const workspace = createConversations(dir), board = await workspace.open({ createNew: true, title: 'synthetic identity' })
  const current = await workspace.read(board.id)
  const legacy = createFixture(500, current.snapshot), preview = createFixture(500)
  const drawn = store => Object.entries(store).filter(([, record]) => ['shape', 'asset'].includes(record.typeName))
  const identity = fixture => createHash('sha256').update(JSON.stringify(drawn(fixture.snapshot.store).sort(([a], [b]) => a.localeCompare(b)))).digest('hex')
  assert.equal(identity(legacy), identity(preview), '两版合成记录不能只保证顺序相同而层序键随机')
  const indices = Object.values(preview.snapshot.store).filter(record => record.typeName === 'shape').map(record => record.index)
  assert.equal(new Set(indices).size, 500)
  assert.deepEqual(indices, [...indices].sort())
  assert.deepEqual(sanitizeCanvasSnapshot(preview.snapshot).skippedRecords, [])
})

test('three benchmark scales are valid mixed snapshots with local raster assets', () => {
  const initial = createCanvasSnapshot()
  const pageId = Object.values(initial.store).find(r => r.typeName === 'page').id
  for (const count of [500, 2000, 5000]) {
    const fixture = createFixture(count, initial)
    const { snapshot, skippedRecords } = sanitizeCanvasSnapshot(fixture.snapshot)
    assert.deepEqual(skippedRecords, [])
    const shapes = Object.values(snapshot.store).filter(r => r.typeName === 'shape')
    const counts = Object.fromEntries(['image', 'text', 'geo'].map(type => [type, shapes.filter(s => s.type === type).length]))
    assert.equal(shapes.length, count)
    assert.deepEqual(counts, { image: count / 5, text: count / 5, geo: count * 3 / 5 })
    assert.deepEqual(fixture.counts, counts)
    assert.ok(shapes.every(s => s.parentId === pageId))
    assert.ok(snapshot.store[fixture.targetId])
    assert.equal(new Set(shapes.map(s => s.index)).size, count)
    const assets = Object.values(snapshot.store).filter(r => r.typeName === 'asset')
    assert.equal(assets.length, 16)
    assert.ok(assets.every(a => a.props.src.startsWith('data:image/png;base64,')))
    assert.ok(shapes.filter(s => s.type === 'image').every(s => snapshot.store[s.props.assetId]))
    assert.ok(fixture.viewState.camera.z > 0)
  }
  assert.deepEqual(syntheticPng(7), syntheticPng(7))
  assert.notDeepEqual(syntheticPng(7), syntheticPng(8))
  assert.equal(Object.values(initial.store).filter(r => r.typeName === 'shape').length, 0)
})

test('statistics preserve slow frames and use medians instead of fastest samples', () => {
  assert.equal(median([200, 1, 100]), 100)
  assert.equal(median([1, 3, 100, 9]), 6)
  assert.throws(() => median([NaN]), /有限/)
  const summary = summarizeFrames([-10, 10, 20, 30, 200], 0, 100)
  assert.equal(summary.frames, 3)
  assert.equal(summary.fps, 30)
  assert.equal(summary.maxFrameMs, 70)
  assert.equal(summary.p95FrameMs, 70)
  assert.equal(summarizeFrames([], 0, 100).fps, 0)
})

test('合成资料的线型只允许实线或手绘，默认实线；画板内容和统计不被改写', () => {
  const solid = createFixture(500), drawn = createFixture(500, solid.snapshot, undefined, { dash: 'draw' })
  assert.deepEqual(drawn.viewState, solid.viewState)
  assert.deepEqual(drawn.counts, solid.counts)
  assert.equal(drawn.assetCount, solid.assetCount)
  assert.equal(drawn.targetId, solid.targetId)
  const source = Object.values(solid.snapshot.store).filter(record => record.typeName === 'shape')
  for (const record of source) {
    const actual = drawn.snapshot.store[record.id]
    assert.deepEqual({ ...actual, index: record.index, props: actual.type === 'geo' ? { ...actual.props, dash: 'solid' } : actual.props }, record)
    if (actual.type === 'geo') assert.equal(actual.props.dash, 'draw')
  }
  assert.throws(() => createFixture(500, undefined, undefined, { dash: 'wrong' }), /线型/)
})
