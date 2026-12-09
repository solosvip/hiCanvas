import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { parseOptions, playingVideos, repositoryRoot } from './perf/config.mjs'
import { isFormalComparison } from './perf/comparison.mjs'
import { createFixture } from './perf/fixture.mjs'
import { holdVideos, readVideos } from './perf/video-playback.mjs'
import { addVideoLoad } from './renderer-preview/video-fixtures.js'
import { createConversations } from '../server/conversations.mjs'

// #181: 5000 elements with three videos; only the new editor is measured since the old one went (#587).
const base = ['--port', '43326', '--renderer', 'preview', '--preview-port', '43328', '--sizes', '5000']

test('视频对照只在5000档、平移缩放拖动下开，参数写错就拒绝', () => {
  const plain = parseOptions(['--port', '43326', '--preview-port', '43328'], {})
  assert.equal(plain.videos, 0); assert.equal(plain.videoPlayback, 'one')
  const options = parseOptions([...base, '--videos', '3'], {})
  assert.equal(options.videos, 3)
  for (const args of [['--videos', '2'], ['--videos', '3', '--video-playback', 'all'], ['--videos', '3', '--workload', 'handles']]) {
    assert.throws(() => parseOptions([...base, ...args], {}))
  }
  assert.throws(() => parseOptions(['--port', '43326', '--preview-port', '43328', '--videos', '3'], {}), /5000/)
})

test('新版只播一条；正式对照要新旧两版，只量新版时不算正式对照（#587）', () => {
  const one = parseOptions([...base, '--videos', '3'], {}), own = parseOptions([...base, '--videos', '3', '--video-playback', 'default'], {})
  assert.deepEqual([one, own].map(options => playingVideos(options, 'preview')), [1, 1])
  assert.equal(playingVideos(parseOptions(base, {}), 'preview'), 0)
  assert.equal(isFormalComparison({ ...one, renderer: 'both' }, false, true), true, '成对的判定规则还在，等切换后怎么对照定下来')
  assert.equal(isFormalComparison(one, false, true), false)
  assert.equal(isFormalComparison(own, false, true), false)
})

test('两边换成视频的是同一批图片，旧版服务收得下这块画板', async t => {
  await mkdir(join(repositoryRoot, '.scratch'), { recursive: true })
  const root = await mkdtemp(join(repositoryRoot, '.scratch/video-perf-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const workspace = createConversations(root), { id } = await workspace.open()
  const current = await workspace.read(id)
  const videos = fixture => Object.values(fixture.snapshot.store).filter(r => r.typeName === 'shape' && r.type === 'video')
    .map(r => [r.id, r.x, r.y, r.props.w]).sort()
  const preview = addVideoLoad(createFixture(5000)), legacy = addVideoLoad(createFixture(5000, current.snapshot))
  assert.equal(videos(preview).length, 3)
  assert.deepEqual(videos(legacy), videos(preview))
  assert.deepEqual(legacy.counts, preview.counts)
  const { prepareFixture } = await import('./perf/prepare.mjs')
  await prepareFixture(workspace, id, current, legacy.snapshot)
  const saved = (await workspace.read(id)).snapshot.store
  assert.deepEqual(videos({ snapshot: { store: saved } }), videos(legacy))
  assert.equal(saved['asset:video-perf'].props.src, legacy.snapshot.store['asset:video-perf'].props.src)
})

// A page of fake videos: playing ones move on unless `stalled`.
function page(t, videos) {
  const list = videos.map(({ playing = false, readyState = 4, stalled = false }) => {
    const video = { readyState, paused: !playing, ended: false, currentTime: 0, pause() { this.paused = true }, async play() { this.paused = false } }
    video.stalled = stalled
    return video
  })
  const tick = setInterval(() => { for (const video of list) if (!video.paused && !video.stalled) video.currentTime += .05 }, 10)
  const saved = globalThis.document
  globalThis.document = { querySelectorAll: () => list }
  t.after(() => { clearInterval(tick); globalThis.document = saved })
  return list
}

test('旧版三条都在播时停掉两条；新版选中的那条不管排第几都留着', async t => {
  const legacy = page(t, [{ playing: true }, { playing: true }, { playing: true }])
  assert.deepEqual(await holdVideos({ expected: 3, playing: 1 }), { total: 3, playing: 1 })
  assert.deepEqual(legacy.map(video => video.paused), [false, true, true])
  assert.deepEqual(readVideos(), { total: 3, decoded: 3, playing: 1 })
})

test('新版在播的排在最后也不被停掉；一条都没播时补播一条', async t => {
  const chosen = page(t, [{}, {}, { playing: true }])
  await holdVideos({ expected: 3, playing: 1 })
  assert.deepEqual(chosen.map(video => video.paused), [true, true, false])
  const idle = page(t, [{}, {}, {}])
  await holdVideos({ expected: 3, playing: 1 })
  assert.deepEqual(idle.map(video => video.paused), [false, true, true])
})

test('参考组不停视频，按页面自己在播的条数记录', async t => {
  const own = page(t, [{ playing: true }, { playing: true }, { playing: true }])
  assert.deepEqual(await holdVideos({ expected: 3, playing: null }), { total: 3, playing: 3 })
  assert.equal(own.filter(video => video.paused).length, 0)
})

test('没解出画面、条数不对、卡住不走的视频都拒绝这个样本', async t => {
  page(t, [{ playing: true }, { readyState: 1 }, {}])
  await assert.rejects(holdVideos({ expected: 3, playing: 1, timeoutMs: 100 }), /没有全部解出画面/)
  await assert.rejects(holdVideos({ expected: 4, playing: 1, timeoutMs: 100 }), /应有 4 条/)
  page(t, [{ playing: true, stalled: true }, {}, {}])
  await assert.rejects(holdVideos({ expected: 3, playing: 1, timeoutMs: 400 }), /0 条在走/)
})
