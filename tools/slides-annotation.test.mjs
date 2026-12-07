import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands, revisedSlidesCommand } from '../engine/index.js'
import { preflightCanvasExport } from '../renderer/index.js'
import { createAnnotationSend } from '../src/new-editor/annotation-send.js'
import { AI_SLIDES_ANNOTATION_EDIT_PROMPT, aiSlidesAnnotationScreenshotFileName, buildAiSlidesAnnotationEditPrompt } from '../src/agent-prompts.js'
import { creationFixture } from './creation-test-fixture.mjs'

// #443 part 5b: a slide set's 按标注修改, as the old app on 2026-12-06 (src/editor/htmlAnnotations.jsx,
// read on synthetic boards): where the new set goes, the words the Agent reads, and what the new
// editor's host hands the local service, played here by a stand-in. The native check slides-toolbar
// holds the button and the requests to the old one's readings.
const slides = { cowartAiSlides: true, cowartAiSlidesVersion: 1, cowartAiSlidesFlow: 'horizontal', cowartAiSlidesGap: 32, cowartAiSlidesPadding: 12 }
const deck = (id, x, y, w, h, parentId) => ({ type: 'create_shape', id, shapeType: 'frame', x, y, props: { w, h, name: 'AI 幻灯片' }, meta: slides, parentId })
const picture = (parentId, x = 12) => ({
  type: 'create_shape', id: `shape:${parentId.slice(6)}-page`, shapeType: 'image', parentId, x, y: 12, props: { w: 256, h: 144 },
})
const box = (id, x, y, w, h, parentId) => ({ type: 'create_shape', id, shapeType: 'geo', x, y, props: { w, h }, parentId })
const board = commands => executeCanvasCommands(createCanvasSnapshot(), commands).snapshot
const page = snapshot => Object.values(snapshot.store).find(record => record.typeName === 'page').id
const placed = command => [command.x, command.y, command.props.w, command.props.h]

// A set is laid out once a page goes in (1048 × 600 for one small page), as on the old app's board.
test('新幻灯片放在原幻灯片下方 80、左边对齐，至少有新建幻灯片那么大，名字、颜色和标记同旧版', () => {
  const small = board([deck('shape:deck', 120, 560, 560, 200), picture('shape:deck')])
  const command = revisedSlidesCommand(small, 'shape:deck', 'shape:new')
  assert.deepEqual(command, {
    type: 'create_shape', id: 'shape:new', shapeType: 'frame', parentId: page(small), x: 120, y: 1240,
    props: { name: 'AI 幻灯片', color: 'blue', w: 1048, h: 600 },
    meta: { ...slides, cowartGeneratedFromAiSlidesAnnotation: true, cowartSourceAiSlidesShapeId: 'shape:deck' },
  })
  const wide = { type: 'create_shape', shapeType: 'image', parentId: 'shape:deck', y: 12, props: { w: 1024, h: 576 } }
  const big = board([deck('shape:deck', -40, 10, 560, 200), { ...wide, id: 'shape:one', x: 12 }, { ...wide, id: 'shape:two', x: 1068 }])
  assert.deepEqual(placed(revisedSlidesCommand(big, 'shape:deck', 'shape:new')), [-40, 690, 2104, 600], '比新建的宽就照原来的宽')
})

test('那里有东西（碰到边也算）就再往下挪一个高度加 80，最多 60 次；只看画板上最外层的东西，原幻灯片自己不算', () => {
  const at = commands => {
    const snapshot = board([deck('shape:deck', 120, 560, 560, 200), picture('shape:deck'), ...commands])
    return placed(revisedSlidesCommand(snapshot, 'shape:deck', 'shape:new'))
  }
  assert.deepEqual(at([box('shape:touch', 300, 1190, 100, 50)]), [120, 1920, 1048, 600], '下边正好碰到（旧版实测）')
  assert.deepEqual(at([box('shape:side', 1168, 1300, 100, 50)]), [120, 1920, 1048, 600], '左边正好碰到右边（旧版实测）')
  assert.deepEqual(at([box('shape:short', 300, 1189, 100, 50.5)]), [120, 1240, 1048, 600], '差半个点没碰到（旧版实测）')
  assert.deepEqual(at([box('shape:touch', 300, 1190, 100, 50), box('shape:next', 300, 2500, 100, 10)]), [120, 2600, 1048, 600], '挪到的地方又有，再挪')
  assert.deepEqual(at([box('shape:wall', 0, 1200, 2000, 100000)]), [120, 1240 + 60 * 680, 1048, 600], '挪满 60 次就停在那里')
  const frame = { type: 'create_shape', id: 'shape:frame', shapeType: 'frame', x: 0, y: 1200, props: { w: 2000, h: 100 } }
  assert.deepEqual(at([frame, box('shape:inner', 10, 700, 50, 50, 'shape:frame')]), [120, 1920, 1048, 600], '画框本身算，画框里的东西不另算')
})

test('幻灯片在画框里：新幻灯片按画板上的位置放在最外层，那个画框也挡路，同旧版', () => {
  const frame = { type: 'create_shape', id: 'shape:frame', shapeType: 'frame', x: 1000, y: 1000, props: { w: 2000, h: 1500 } }
  const snapshot = board([frame, deck('shape:deck', 100, 50, 560, 200, 'shape:frame'), picture('shape:deck')])
  const command = revisedSlidesCommand(snapshot, 'shape:deck', 'shape:new')
  assert.deepEqual([command.parentId, ...placed(command)], [page(snapshot), 1100, 1730 + 2 * 680, 1048, 600])
})

test('不是幻灯片、或者幻灯片里还没有页：不放新幻灯片，说旧版那句', () => {
  const snapshot = board([deck('shape:empty', 0, 0, 560, 200), box('shape:box', 900, 0, 100, 100)])
  for (const id of ['shape:empty', 'shape:box', 'shape:gone']) {
    assert.throws(() => revisedSlidesCommand(snapshot, id, 'shape:new'), { message: '请选择一个已有内容的 AI 幻灯片。', code: 'interaction' }, id)
  }
})

// What the old app wrote on 2026-12-06 for a set of two pages (a web page hiCanvas made, then a picture)
// with one annotation, word for word; both editors now write it with buildAiSlidesAnnotationEditPrompt.
const oldWords = `[@Cowart](plugin://cowart@cowart-github) 按标注修改 AI Slides
本请求来自已经打开的 Cowart 画布；请复用当前画布，不要调用 render_cowart_canvas_widget，除非用户明确要求重新打开或刷新。

请根据 Cowart 截图中的原 AI Slides 和周围标注，生成一套修改后的新 Slides。
原 AI Slides 和标注必须保持不动；新的目标 AI Slides 已经创建在原 Slides 下方，请只把修改后的页面加入新 Slides。
每一页都必须是完整、独立、可运行的单文件 HTML；CSS 和 JS 尽量内联。
- HTML 中不要引用 http:// 或 https:// 远程图片；Cowart widget 的 CSP 不允许 HTML iframe 直接加载这些资源。
- 如果 HTML 需要图片，先确定目标 shape 所在的 page，再把图片下载到当前项目的 canvas/pages/<page-id-without-page-prefix>/assets/ 目录。
- HTML 内必须使用 /page-assets/<page-id-without-page-prefix>/<filename> 引用这些本地图片；不要使用 file:// URL 或绝对文件路径。
- Cowart 会在将 HTML 放入 iframe 前，通过 read_cowart_page_asset 把 /page-assets/ 图片转换为 data: URL。
每页画布固定为 1024 x 576（16:9），不要生成 bitmap，不要调用 insert_cowart_image。

Cowart source AI Slides frame: shape:src
Cowart target AI Slides frame below source: shape:dst
Required page count: exactly 2.
Included annotation shapes: 1
Screenshot size: 1668x996
Annotation screenshot local path: assets/reference.png
Use this screenshot as the authoritative visual reference and annotation brief.
Source pages in order:
1. HTML shape shape:one
2. Image shape shape:two

Required tool calls after generating the revised HTML pages:
- Call insert_cowart_html_draft exactly 2 times, once per page, in page order.
- For every call set draftShapeId to "shape:dst".
- Set replaceDraftHolder: false, updateExistingDraft: false, matchAnchor: false, displayWidth: 1024, and displayHeight: 576.
- Set shapeMeta.cowartAiSlidesParentShapeId to "shape:dst".
- Set shapeMeta.cowartAiSlidesGeneratedFromAnnotation to true and shapeMeta.cowartAiSlidesSourceShapeId to "shape:src".
- Set shapeMeta.cowartAiSlidesGeneratedPageCount to 2, and shapeMeta.cowartAiSlidesGeneratedPage to the 1-based page number.
- Use unique ordered file names such as revised-slide-01.html, revised-slide-02.html, and so on.
- Keep the source Slides, source page assets, and annotations unchanged.
- The target Slides already exists below the source; do not create another frame and do not place pages beside the source.`

test('交给 Agent 的话一字不差同旧版；网页知道在本机哪里时写在后面；截图的名字按到秒的时间', () => {
  const words = {
    sourceSlidesShapeId: 'shape:src', targetSlidesShapeId: 'shape:dst', pages: [{ id: 'shape:one', html: true }, { id: 'shape:two' }],
    shapeIds: ['shape:src', 'shape:note'], exportWidth: 1668, exportHeight: 996, screenshotAsset: { assetPath: 'assets/reference.png' },
  }
  assert.equal(buildAiSlidesAnnotationEditPrompt(words), oldWords)
  assert.ok(oldWords.startsWith(`${AI_SLIDES_ANNOTATION_EDIT_PROMPT}\n\n`))
  const located = buildAiSlidesAnnotationEditPrompt({ ...words, pages: [{ id: 'shape:one', html: true, path: '/p/one.html' }], screenshotAsset: {} })
  assert.match(located, /^1\. HTML shape shape:one — \/p\/one\.html$/m)
  assert.doesNotMatch(located, /Annotation screenshot local path/, '截图没存下地址时不提')
  assert.equal(aiSlidesAnnotationScreenshotFileName(new Date('2026-12-06T01:02:03.456Z')), 'ai-slides-annotation-edit-20261206T010203Z.png')
})

// The host, on a set of a web page and a picture with a red note beside it.
const web = {
  type: 'create_shape', id: 'shape:web', shapeType: 'embed', parentId: 'shape:deck', x: 12, y: 12,
  props: { w: 256, h: 144, url: 'http://cowart.local/page-assets/p1/slide.html' },
  meta: { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: '/page-assets/p1/slide.html' },
}
const note = { type: 'create_shape', id: 'shape:note', shapeType: 'arrow', x: 700, y: 600, props: { end: { x: 100, y: 0 }, bend: 0, color: 'red' } }
const png = (snapshot, options) => ({
  ...preflightCanvasExport(snapshot, options), status: 'complete', mime: 'image/png', bytes: new Uint8Array([137, 80, 78, 71]),
})
async function setup(refuse = {}) {
  const f = await creationFixture({ commands: [deck('shape:deck', 120, 560, 600, 200), web, picture('shape:deck', 300), note] }), calls = []
  const asked = (name, answer) => async body => { calls.push([name, body]); if (refuse[name]) throw refuse[name]; return answer }
  const channel = { saveReference: asked('saveReference', { assetPath: 'assets/reference.png', fileName: 'reference.png' }), askAgent: asked('askAgent', {}) }
  const send = createAnnotationSend({
    session: f.session, interaction: f.interaction, channel, pageId: page(f.current()), toasts: { show: () => assert.fail('不弹提示，同旧版') }, render: png,
    now: () => new Date('2026-12-06T01:02:03.456Z'), requestId: () => 'request-1',
  })
  const made = () => Object.values(f.current().store).filter(record => record.meta?.cowartGeneratedFromAiSlidesAnnotation)
  return { f, calls, send, made, close: () => { send.dispose(); f.close() } }
}

test('按标注修改：截图存进画板的资料，下方放好新幻灯片，再把话和截图交给 Agent；请求点名原幻灯片（画板标出它在等），同旧版', async () => {
  const s = await setup()
  try {
    assert.equal(await s.send['slides-edit']('shape:deck'), 'sent')
    assert.deepEqual(s.calls.map(([name]) => name), ['saveReference', 'askAgent'])
    assert.deepEqual(s.calls[0][1], {
      anchorShapeId: 'shape:deck', fileName: 'ai-slides-annotation-edit-20261206T010203Z.png', dataUrl: 'data:image/png;base64,iVBORw==', mimeType: 'image/png',
    })
    const [made] = s.made()
    assert.deepEqual([s.made().length, made.parentId, made.x, made.y, made.props.w, made.props.h], [1, page(s.f.current()), 120, 1240, 1048, 600])
    const { prompt, ...rest } = s.calls[1][1], size = /^Screenshot size: (\d+)x(\d+)$/m.exec(prompt)
    assert.equal(prompt, buildAiSlidesAnnotationEditPrompt({
      sourceSlidesShapeId: 'shape:deck', targetSlidesShapeId: made.id, pages: [{ id: 'shape:web', html: true }, { id: 'shape:deck-page' }],
      shapeIds: ['shape:deck', 'shape:note'], exportWidth: Number(size[1]), exportHeight: Number(size[2]),
      screenshotAsset: { assetPath: 'assets/reference.png' },
    }))
    assert.deepEqual(rest, {
      clientRequestId: 'request-1',
      context: { promptType: 'slides_annotation_edit', targetShapeId: 'shape:deck', aiType: 'slides', hasReference: true, pageCount: 2 },
      content: [{ type: 'text', text: prompt }, { type: 'image', data: 'iVBORw==', mimeType: 'image/png', _meta: {
        cowartAiSlidesAnnotation: true, cowartSourceAiSlidesShapeId: 'shape:deck', cowartTargetAiSlidesShapeId: made.id,
        cowartIncludedShapeIds: ['shape:deck', 'shape:note'], cowartAnnotationScreenshotPath: 'assets/reference.png',
        cowartAnnotationScreenshotFileName: 'reference.png',
      } }],
    })
  } finally { s.close() }
})

test('Agent 那边没收下（比如原幻灯片已有一个在等）：按钮说没发成，新放的幻灯片拿走', async () => {
  const refused = Object.assign(new Error('这个目标已有待处理任务，请等待完成。'), { status: 409 })
  const s = await setup({ askAgent: refused })
  try {
    await assert.rejects(s.send['slides-edit']('shape:deck'), refused)
    assert.deepEqual(s.made(), [], '服务那边没有了')
    const shown = Object.values(s.f.session.store.getStoreSnapshot().store)
    assert.equal(shown.filter(record => record.meta?.cowartGeneratedFromAiSlidesAnnotation).length, 0, '画面上也没有了')
  } finally { s.close() }
})

test('幻灯片里没有页：什么都不发、不放', async () => {
  const s = await setup()
  try {
    await s.f.session.commitCommands([{ type: 'delete', ids: ['shape:web', 'shape:deck-page'] }])
    await assert.rejects(s.send['slides-edit']('shape:deck'), /请选择一个已有内容的 AI 幻灯片。/)
    assert.deepEqual([s.calls, s.made()], [[], []])
  } finally { s.close() }
})
