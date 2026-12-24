import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { react } from '@tldraw/state'
import { createExportJobs } from '../src/new-editor/export-jobs.js'
import { appWords, say } from '../src/app-language.js'

// #907: an export goes on whether or not its button shows. While one shows, it is told how it goes; when
// none does at the end, a short notice says it instead. Only leaving the board stops one.
const settle = () => new Promise(resolve => setImmediate(resolve))
const web = { id: 'shape:web', typeName: 'shape', type: 'embed', props: {}, meta: { cowartHtmlDraft: true } }
const film = { id: 'shape:film', typeName: 'shape', type: 'embed', props: {}, meta: { cowartHtmlDraft: true, cowartFilm: true } }
const deck = { id: 'shape:deck', typeName: 'shape', type: 'frame', props: {}, meta: { cowartAiSlides: true } }

// Each export waits until the test ends it.
function setup() {
  const records = new Map([web, film, deck].map(shape => [shape.id, shape])), shown = [], runs = []
  const held = kind => (id, format, { signal, onProgress }) => new Promise((resolve, reject) => {
    runs.push({ kind, id, format, signal, onProgress, resolve, reject })
  })
  const jobs = createExportJobs({
    session: { store: { get: id => records.get(id) } }, page: held('page'), slides: held('slides'),
    toasts: { show: notice => shown.push(notice) },
  })
  // What a notice says, in a language.
  const said = (notice, language = 'zh-cn') => ({
    title: say(notice.title, language), description: say(notice.description, language),
    severity: notice.severity ?? 'info', keepOpen: notice.keepOpen,
  })
  return { jobs, runs, shown, said }
}

test('按钮在：进度和结果都记在按钮读的地方，不另弹提示条；读过就清掉', async () => {
  const f = setup(), seen = []
  const release = f.jobs.watch('shape:film')
  const stop = react('seen', () => seen.push(f.jobs.of('shape:film')))
  f.jobs.start('shape:film', 'film')
  assert.deepEqual([f.runs[0].kind, f.runs[0].format, f.jobs.running()], ['page', 'film', 1])
  f.runs[0].onProgress(0.4)
  f.runs[0].resolve({ fileName: 'a.mp4' })
  await settle()
  assert.deepEqual(seen, [
    null, { status: 'sending', progress: null }, { status: 'sending', progress: 0.4 }, { status: 'sent', online: [] },
  ])
  assert.deepEqual([f.shown, f.jobs.running()], [[], 0])
  f.jobs.clear('shape:film')
  assert.equal(f.jobs.of('shape:film'), null)
  stop()
  release()
})

test('按钮不在了：导出照样做完，提示条说成了，带上文件名或文件夹名；按钮那边什么都不留', async () => {
  const f = setup()
  const release = f.jobs.watch('shape:deck')
  f.jobs.start('shape:deck', 'html')
  release()
  assert.equal(f.runs[0].signal.aborted, false, '按钮收起不再停导出')
  assert.equal(f.runs[0].kind, 'slides')
  f.runs[0].resolve({ directoryName: 'AI 幻灯片', online: [] })
  await settle()
  assert.deepEqual(f.said(f.shown[0]), { title: '幻灯片导出完成', description: 'AI 幻灯片', severity: 'info', keepOpen: false })
  assert.deepEqual(f.said(f.shown[0], 'en'), { title: 'Slides exported', description: 'AI 幻灯片', severity: 'info', keepOpen: false })
  assert.equal(f.shown[0].id, 'export:shape:deck')
  assert.equal(f.jobs.of('shape:deck'), null)
})

test('按钮不在时还要联网的地址：提示条列出来，关掉前一直在', async () => {
  const f = setup()
  f.jobs.start('shape:deck', 'html')
  f.runs[0].resolve({ directoryName: '一套', online: ['https://a.invalid/x', 'https://b.invalid/y'] })
  await settle()
  assert.deepEqual(f.said(f.shown[0]), {
    title: '幻灯片导出完成', description: '一套；2 项在线资源需要联网：https://a.invalid/x，https://b.invalid/y', severity: 'info', keepOpen: true,
  })
})

test('按钮不在时失败：提示条说清原因，关掉前一直在；网页和影片各叫各的名字', async () => {
  const f = setup()
  f.jobs.start('shape:web', 'html')
  f.runs[0].reject(new Error('磁盘满了'))
  f.jobs.start('shape:film', 'film')
  f.runs[1].reject(undefined)
  await settle()
  assert.deepEqual(f.said(f.shown[0]), { title: '网页导出失败', description: '磁盘满了', severity: 'error', keepOpen: true })
  assert.deepEqual(f.said(f.shown[1]), { title: '影片导出失败', description: appWords('zh-cn').exports.unexplained, severity: 'error', keepOpen: true })
})

test('正在导出的那一个不能再开一次；别的可以同时开', async () => {
  const f = setup()
  f.jobs.start('shape:web', 'html')
  f.jobs.start('shape:web', 'image')
  f.jobs.start('shape:film', 'html')
  assert.deepEqual(f.runs.map(run => `${run.id} ${run.format}`), ['shape:web html', 'shape:film html'])
  assert.equal(f.jobs.running(), 2)
  f.runs[0].resolve({ fileName: 'a.html' })
  await settle()
  f.jobs.start('shape:web', 'image')
  assert.equal(f.runs.length, 3)
})

test('结束后按钮收起：记着的结果丢掉，再选中时是干净的；还有另一颗按钮在就留着', async () => {
  const f = setup()
  const one = f.jobs.watch('shape:web'), two = f.jobs.watch('shape:web')
  f.jobs.start('shape:web', 'html')
  f.runs[0].reject(new Error('不行'))
  await settle()
  one()
  assert.equal(f.jobs.of('shape:web').status, 'error')
  two()
  assert.equal(f.jobs.of('shape:web'), null)
  assert.deepEqual(f.shown, [])
})

test('离开画板：正在导出的都叫停，之后什么都不记、不说，也不再开新的', async () => {
  const f = setup()
  f.jobs.watch('shape:web')
  f.jobs.start('shape:web', 'html')
  f.jobs.stop()
  assert.equal(f.runs[0].signal.aborted, true)
  f.runs[0].reject(f.runs[0].signal.reason)
  await settle()
  assert.deepEqual([f.shown, f.jobs.running()], [[], 0])
  f.jobs.start('shape:deck', 'html')
  assert.equal(f.runs.length, 1)
})

test('答应离开：正在导出的中断、什么都不说；页面要是留了下来，还能再导，旧的收尾不会把新的顶掉', async () => {
  const f = setup()
  f.jobs.watch('shape:web')
  f.jobs.start('shape:web', 'html')
  f.jobs.breakOff()
  assert.deepEqual([f.runs[0].signal.aborted, f.jobs.running(), f.jobs.of('shape:web')], [true, 0, null])
  f.jobs.start('shape:web', 'image')
  f.runs[0].reject(f.runs[0].signal.reason)
  await settle()
  assert.deepEqual([f.runs.length, f.jobs.running(), f.jobs.of('shape:web').status, f.shown], [2, 1, 'sending', []])
})

