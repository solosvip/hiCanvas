import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { cowartImageSlideHtml, cowartSlidesPlayerHtml } from '../src/slides-export-html.js'
import { createSlidesExport } from '../src/new-editor/slides-export.js'

// #443 part 5: 导出 on a slide set's toolbar, as the old app's on 2026-12-05: its pages in their order,
// each saved by the local service in a folder of the set's name; pictures or HTML with Play.html.
const picture = 'data:image/png;base64,iVBORw0K'
const deck = { id: 'shape:deck', typeName: 'shape', type: 'frame', props: { w: 900, h: 300, name: ' 发布会 ' }, meta: { cowartAiSlides: true } }
const child = (id, type, x, props, meta = {}) => ({ id, typeName: 'shape', type, parentId: 'shape:deck', x, y: 20, index: 'a1', props, meta })
const records = [
  deck,
  child('shape:page', 'embed', 400, { w: 1200, h: 675, url: 'http://cowart.local/c/b1/assets/7-page.html' },
    { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: 'http://cowart.local/c/b1/assets/7-page.html' }),
  child('shape:image', 'image', 20, { w: 300, h: 200, assetId: 'asset:photo' }),
  child('shape:note', 'geo', 700, { w: 100, h: 100 }),
  { id: 'asset:photo', typeName: 'asset', type: 'image', props: { src: '/c/b1/assets/photo.png' } },
  { id: 'shape:empty', typeName: 'shape', type: 'frame', props: { w: 200, h: 120, name: '' }, meta: { cowartAiSlides: true } },
]
function setup({ online = [], fails = () => {}, more = [], html = shape => `<html>${shape.id}</html>` } = {}) {
  const store = new Map([...records, ...more].map(record => [record.id, record])), calls = [], saved = []
  const channel = {
    saveExport: async file => {
      calls.push(['save', file.fileName])
      fails('save', file.fileName)
      saved.push(file)
      return { ok: true, directoryName: file.uniqueDirectory ? `${file.directoryName}-2` : file.directoryName }
    },
    prepareSlide: async page => {
      calls.push(['prepare', page])
      const number = calls.filter(([call]) => call === 'prepare').length
      fails('prepare', number)
      return { page: `<p>${number}</p>`, playerScript: 'function hiCanvasOfflineSlides(){}', externalResources: online }
    },
  }
  const exportSlides = createSlidesExport({
    session: { store: { get: id => store.get(id), allRecords: () => [...store.values()], getStoreSnapshot: () => ({ store: 'board' }) } },
    channel, document: 'window', host: 'board', theme: () => 'dark',
    render: async (snapshot, options) => { calls.push(['render', snapshot.store, options]); return { status: 'complete', bytes: new Uint8Array([1, 2, 3]) } },
    capture: async (shape, options) => { calls.push(['capture', shape.id, options.scale, options.host]); return picture },
    read: async (shape, options) => { calls.push(['read', shape.id, options.pictures]); return html(shape) },
    fetch: async address => { calls.push(['fetch', address]); return new Response(new Blob(['png'], { type: 'image/png' })) },
  })
  return { exportSlides, calls, saved, store }
}
const text = dataUrl => Buffer.from(dataUrl.split(',')[1], 'base64').toString()

test('导出为图片：按页序（左到右）一页一张 PNG，存进以幻灯片名字命名、不重名的文件夹', async () => {
  const f = setup()
  assert.deepEqual(await f.exportSlides('shape:deck', 'image'), { directoryName: '发布会-2' }, '服务放进的文件夹')
  const [render, capture] = f.calls.filter(([call]) => call !== 'save')
  assert.deepEqual(render.slice(0, 2), ['render', 'board'])
  const { signal, ...options } = render[2]
  assert.deepEqual(options, {
    theme: 'dark', background: 'board', format: 'png', scale: 1, padding: 0, ids: ['shape:image'], document: 'window', host: 'board',
  })
  assert.deepEqual(capture, ['capture', 'shape:page', 1.5, 'board'], '生成的网页照它自己的导出为图片，宽过 1000 点一个点 1.5 个像素')
  assert.deepEqual(f.saved.map(({ dataUrl, ...file }) => [dataUrl.slice(0, 22), file]), [
    ['data:image/png;base64,', { fileName: 'page-01.png', mimeType: 'image/png', directoryName: '发布会', overwrite: true, uniqueDirectory: true }],
    ['data:image/png;base64,', { fileName: 'page-02.png', mimeType: 'image/png', directoryName: '发布会-2', overwrite: true, uniqueDirectory: false }],
  ])
  assert.equal(f.saved[1].dataUrl, picture)
})

test('导出为 HTML：网页照存着的原样、图片做成单独一页一页一页交给本机服务打包、存 pages/page-NN.html，最后存 Play.html，说出要联网的资源（#874）', async () => {
  const f = setup({ online: ['https://fonts.example/a.css'] })
  assert.deepEqual(await f.exportSlides('shape:deck', 'html'), { directoryName: '发布会-2', online: ['https://fonts.example/a.css'] })
  assert.deepEqual(f.calls, [
    ['fetch', '/c/b1/assets/photo.png'],
    ['prepare', { html: cowartImageSlideHtml('data:image/png;base64,cG5n', '发布会 · 1'), sourceUrl: undefined }], ['save', 'page-01.html'],
    ['read', 'shape:page', undefined], ['prepare', { html: '<html>shape:page</html>', sourceUrl: '/c/b1/assets/7-page.html' }], ['save', 'page-02.html'],
    ['save', 'Play.html'],
  ], '前一页存好了才读下一页')
  assert.deepEqual(f.saved.map(({ dataUrl, ...file }) => [text(dataUrl), file]), [
    ['<p>1</p>', { subdirectory: 'pages', fileName: 'page-01.html', mimeType: 'text/html', directoryName: '发布会', overwrite: true, uniqueDirectory: true }],
    ['<p>2</p>', { subdirectory: 'pages', fileName: 'page-02.html', mimeType: 'text/html', directoryName: '发布会-2', overwrite: true, uniqueDirectory: false }],
    [cowartSlidesPlayerHtml('发布会-2', ['pages/page-01.html', 'pages/page-02.html'], 'function hiCanvasOfflineSlides(){}'),
      { fileName: 'Play.html', mimeType: 'text/html', directoryName: '发布会-2', overwrite: true }],
  ])
  assert.deepEqual(await setup().exportSlides('shape:deck', 'html'), { directoryName: '发布会-2', online: [] }, '没有要联网的')
})

const manyPages = (count, prefix = 'shape:more') => Array.from({ length: count }, (_, i) =>
  child(`${prefix}-${i}`, 'embed', 1000 + i * 10, { w: 1200, h: 675, url: `http://cowart.local/c/b1/assets/${i}.html` },
    { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: `http://cowart.local/c/b1/assets/${i}.html` }))

test('页数多、图大也导得出：整套不限大小，只限 200 页、每页 32 MiB（#874）', async () => {
  const f = setup({ more: manyPages(18), html: () => 'x'.repeat(3 * 1024 * 1024) })
  await f.exportSlides('shape:deck', 'html')
  assert.deepEqual(f.saved.map(file => file.fileName), [...Array.from({ length: 20 }, (_, i) => `page-${String(i + 1).padStart(2, '0')}.html`), 'Play.html'])
  const crowded = setup({ more: manyPages(199) })
  await assert.rejects(crowded.exportSlides('shape:deck', 'html'), /最多导出 200 页/)
  assert.deepEqual(crowded.calls, [])
  await assert.rejects(setup({ html: () => 'x'.repeat(32 * 1024 * 1024 + 1) }).exportSlides('shape:deck', 'html'), /^Error: 第 2 页没有导出来.*这一页超过 32 MiB/)
})

test('中途有一页不行：说清是第几页、为什么、文件夹里有什么，不存 Play.html（#874）', async () => {
  const at = (what, which) => (call, value) => { if (call === what && value === which) throw new Error('磁盘满了。') }
  const first = setup({ fails: at('prepare', 1) })
  await assert.rejects(first.exportSlides('shape:deck', 'html'), { message: '第 1 页没有导出来：磁盘满了。' })
  assert.deepEqual(first.saved, [])
  for (const fails of [at('prepare', 2), at('save', 'page-02.html')]) {
    const second = setup({ fails })
    await assert.rejects(second.exportSlides('shape:deck', 'html'), { message: '第 2 页没有导出来，「发布会-2」文件夹里只有前 1 页，不是完整的一套。原因：磁盘满了。' })
    assert.deepEqual(second.saved.map(file => file.fileName), ['page-01.html'])
  }
  await assert.rejects(setup({ fails: at('save', 'Play.html') }).exportSlides('shape:deck', 'html'), { message: '每一页都存进「发布会-2」文件夹了，翻页用的 Play.html 没有存下：磁盘满了。' })
})

test('导出途中画板照样能改：导出的是按下那一刻的几页；中途停掉的不当成出错（#874）', async () => {
  const f = setup({ fails: call => { if (call === 'prepare') for (const id of ['shape:page', 'asset:photo']) f.store.delete(id) } })
  await f.exportSlides('shape:deck', 'html')
  assert.deepEqual(f.saved.map(file => file.fileName), ['page-01.html', 'page-02.html', 'Play.html'])
  const stop = new AbortController()
  const stopped = setup({ fails: (call, value) => { if (call === 'save' && value === 'page-01.html') stop.abort(new Error('停')) } })
  await assert.rejects(stopped.exportSlides('shape:deck', 'html', { signal: stop.signal }), { message: '停' })
  assert.deepEqual(stopped.saved.map(file => file.fileName), ['page-01.html'])
})

test('没有页的幻灯片、不是幻灯片、中途停掉的，都不导出', async () => {
  const f = setup()
  await assert.rejects(f.exportSlides('shape:empty', 'image'), /还没有可导出的页面/)
  await assert.rejects(f.exportSlides('shape:page', 'image'), /请选择一个 AI 幻灯片/)
  const stopped = new AbortController()
  stopped.abort(new Error('停'))
  await assert.rejects(f.exportSlides('shape:deck', 'image', { signal: stopped.signal }), /停/)
  assert.deepEqual(f.saved, [])
})
