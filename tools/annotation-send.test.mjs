import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { preflightCanvasExport } from '../renderer/index.js'
import { createAnnotationSend } from '../src/new-editor/annotation-send.js'
import {
  ANNOTATION_HTML_PROMPT, ANNOTATION_IMAGE_EDIT_PROMPT, HTML_DRAFT_ANNOTATION_EDIT_PROMPT, HTML_DRAFT_ANNOTATION_IMAGE_PROMPT, buildAnnotationHtmlPrompt,
  buildHtmlDraftAnnotationEditPrompt, buildHtmlDraftAnnotationImagePrompt,
} from '../src/agent-prompts.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { sayNotice, sayNotices } from './app-notices.mjs'

// #443: the image toolbar's 按标注修改 and 按标注生成网页, as the old app sends them (src/editor/annotationSend.jsx),
// on a synthetic board with the service played by a stand-in; the real service takes the same requests
// in tools/new-editor-channel.test.mjs.
const target = { type: 'create_shape', id: 'shape:target', shapeType: 'image', x: 200, y: 200, props: { w: 200, h: 140 } }
const note = { type: 'create_shape', id: 'shape:note', shapeType: 'arrow', x: 300, y: 300, props: { end: { x: 200, y: 0 }, bend: 0, color: 'red' } }
// The screenshot as the renderer gives it: its size measured, four bytes for the picture.
const png = (snapshot, options) => ({
  ...preflightCanvasExport(snapshot, options), status: 'complete', mime: 'image/png', bytes: new Uint8Array([137, 80, 78, 71]),
})
const shot = 'data:image/png;base64,iVBORw=='
const answers = {
  submitImageJob: { jobId: 'job' }, saveReference: { assetPath: 'assets/reference.png', fileName: 'reference.png' }, askAgent: { request: { id: 'r' } },
}

// The service's stand-in: notes what is asked, answers as the real one, or as `refuse` says.
function stand(f, refuse = {}) {
  const calls = []
  const asked = name => async body => {
    calls.push([name, body])
    if (refuse[name]) throw refuse[name]
    return answers[name]
  }
  return {
    calls, names: () => calls.map(([name]) => name),
    read: async () => { calls.push(['read']); return { revision: '7', snapshot: refuse.read?.(f.current()) ?? f.current() } },
    submitImageJob: asked('submitImageJob'), saveReference: asked('saveReference'), askAgent: asked('askAgent'),
  }
}
async function setup({ commands = [target, note], refuse, beforeCommit, render = png } = {}) {
  const f = await creationFixture({ commands, beforeCommit }), channel = stand(f, refuse), shown = []
  const pageId = Object.values(f.current().store).find(record => record.typeName === 'page').id
  const send = createAnnotationSend({
    session: f.session, interaction: f.interaction, channel, pageId, toasts: { show: notice => shown.push(notice) }, render,
    now: () => new Date('2026-12-06T01:02:03.456Z'), requestId: () => 'request-1',
  })
  return { f, channel, shown, pageId, send, close: () => { send.dispose(); f.close() } }
}

test('按标注修改：截图（图片和它的标注）作参考，按图片的大小在它右边 40 生成一张，带着服务现在的版本，同旧版', async () => {
  const s = await setup()
  try {
    assert.equal(await s.send.edit('shape:target'), 'sent')
    assert.deepEqual(s.channel.names(), ['read', 'submitImageJob'])
    assert.deepEqual(s.channel.calls[1][1], {
      expectedRevision: '7', pageId: s.pageId, anchorShapeId: 'shape:target', displayWidth: 200, displayHeight: 140, x: 440, y: 200,
      requests: [{ prompt: ANNOTATION_IMAGE_EDIT_PROMPT, references: [shot], aspectRatio: '200:140' }],
    })
    assert.deepEqual(s.shown, [])
  } finally { s.close() }
})

test('图片在画框里：不给位置，由本机服务放在它旁边（旧版给的是画板上的位置，会被画框挪开）', async () => {
  const frame = { type: 'create_shape', id: 'shape:frame', shapeType: 'frame', x: 100, y: 100, props: { w: 600, h: 400 } }
  const s = await setup({ commands: [frame, { ...target, parentId: 'shape:frame', x: 20, y: 30 }] })
  try {
    assert.equal(await s.send.edit('shape:target'), 'sent')
    const body = s.channel.calls[1][1]
    assert.deepEqual([body.x, body.y, body.displayWidth, body.displayHeight], [undefined, undefined, 200, 140])
  } finally { s.close() }
})

test('按标注修改先等画板存好：正在保存的这一笔落地之后才截图、读版本', async () => {
  let release
  const held = new Promise(resolve => { release = resolve })
  const s = await setup({ beforeCommit: () => held })
  try {
    const saving = s.f.session.commitCommands([{ type: 'update', id: 'shape:target', changes: { x: 260 } }])
    const sending = s.send.edit('shape:target')
    await new Promise(resolve => setTimeout(resolve, 20))
    assert.deepEqual(s.channel.names(), [], '还在保存时不读也不发')
    release(); await saving
    assert.equal(await sending, 'sent')
    assert.equal(s.channel.calls[1][1].x, 500, '发的是存好以后的位置')
  } finally { s.close() }
})

test('截图太大：什么都不发，提示旧版的那句（尺寸、上限），按钮回到原样', async () => {
  const far = { ...note, props: { ...note.props, end: { x: 6000, y: 0 } } }
  const s = await setup({ commands: [target, far] })
  try {
    assert.equal(await s.send.edit('shape:target'), 'idle')
    assert.deepEqual(s.channel.names(), [])
    assert.deepEqual(sayNotices(s.shown), [{
      id: 'annotation-edit-image-too-large', title: '当前图片尺寸太大，暂不支持', severity: 'error',
      description: '图片与标注的导出尺寸为 6164 × 204。请将图片缩小到长边不超过 4096px、总像素不超过 1600 万，或将图片外的标注移近后重试。',
    }])
    assert.deepEqual(sayNotices(s.shown, 'en'), [{
      id: 'annotation-edit-image-too-large', title: 'The picture is too large for this', severity: 'error',
      description: 'The picture and its annotations export at 6164 × 204. Make the picture at most 4096px on its long side and 16 million pixels '
        + 'in all, or move the annotations outside it closer, then try again.',
    }], '英文（#540）')
  } finally { s.close() }
})

test('按标注修改没发成：提示「按标注修改未完成」和原因，按钮显示没发成；图片已被删时不调用生图', async () => {
  const refused = Object.assign(new Error('请先在“设置”中添加并选择生图模型。'), { code: 'rejected' })
  const s = await setup({ refuse: { submitImageJob: refused } })
  try {
    await assert.rejects(s.send.edit('shape:target'), refused)
    assert.deepEqual(sayNotices(s.shown), [{ id: 'hicanvas-annotation-error', title: '按标注修改未完成', description: refused.message, severity: 'error' }])
  } finally { s.close() }
  const without = snapshot => ({ ...snapshot, store: Object.fromEntries(Object.entries(snapshot.store).filter(([id]) => id !== 'shape:target')) })
  const gone = await setup({ refuse: { read: without } })
  try {
    await assert.rejects(gone.send.edit('shape:target'), /原目标已删除，未调用生图。/)
    assert.deepEqual(gone.channel.names(), ['read'])
    assert.equal(sayNotice(gone.shown[0]).description, '原目标已删除，未调用生图。')
    assert.deepEqual(sayNotice(gone.shown[0], 'en'), {
      id: 'hicanvas-annotation-error', title: 'Edit by annotations not finished', severity: 'error',
      description: 'The target was deleted; no image was generated.',
    }, '英文：标题和原因都是英文（#540）')
  } finally { gone.close() }
})

test('按标注生成网页：截图存进画板的资料，再把提示词、截图和它是什么一起交给 Agent，同旧版', async () => {
  const s = await setup()
  try {
    assert.equal(await s.send.html('shape:target'), 'sent')
    assert.deepEqual(s.channel.names(), ['saveReference', 'askAgent'])
    assert.deepEqual(s.channel.calls[0][1], {
      anchorShapeId: 'shape:target', fileName: 'image-annotation-html-20261206T010203Z.png', dataUrl: shot, mimeType: 'image/png',
    })
    const prompt = buildAnnotationHtmlPrompt({
      imageShapeId: 'shape:target', targetWidth: 200, targetHeight: 140, shapeIds: ['shape:target', 'shape:note'], exportWidth: 728, exportHeight: 408,
      screenshotAsset: answers.saveReference,
    })
    assert.deepEqual(s.channel.calls[1][1], {
      prompt, clientRequestId: 'request-1', context: { promptType: 'annotation_html', aiType: 'html', hasReference: true },
      content: [{ type: 'text', text: prompt }, { type: 'image', data: 'iVBORw==', mimeType: 'image/png', _meta: {
        cowartAnnotationHtml: true, cowartSourceImageShapeId: 'shape:target', cowartIncludedShapeIds: ['shape:target', 'shape:note'],
        cowartAnnotationScreenshotPath: 'assets/reference.png', cowartAnnotationScreenshotFileName: 'reference.png',
      } }],
    })
    // What the Agent reads, word for word as the old app wrote it.
    assert.ok(prompt.startsWith(`${ANNOTATION_HTML_PROMPT}\n\nCowart source image shape: shape:target\n`))
    assert.match(prompt, /^Target aspect ratio: 200:140 \(1\.429 width\/height\)\.$/m)
    assert.match(prompt, /^Included annotation shapes: 1$/m)
    assert.match(prompt, /^Annotation screenshot local path: assets\/reference\.png$/m)
    assert.match(prompt, /^- Call insert_cowart_html_draft with anchorShapeId: "shape:target", replaceDraftHolder: false, placement: "right", margin: 40, /m)
    assert.deepEqual(s.shown, [], '没有提示，同旧版')
  } finally { s.close() }
})

test('按标注生成网页没发成：只在按钮上说，不弹提示，同旧版', async () => {
  const refused = new Error('本机服务没有回应，改动先留在窗口里。')
  const s = await setup({ refuse: { askAgent: refused } })
  try {
    await assert.rejects(s.send.html('shape:target'), refused)
    assert.deepEqual(s.shown, [])
  } finally { s.close() }
})

// A web page hiCanvas made, its own file among the board's assets, with an annotation beside it.
const page = {
  type: 'create_shape', id: 'shape:page', shapeType: 'embed', x: 200, y: 200,
  props: { w: 400, h: 225, url: 'http://cowart.local/page-assets/p1/landing.html' },
  meta: { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: '/page-assets/p1/landing.html' },
}
const pageNote = { ...note, x: 500, y: 500 }

test('网页按标注修改：截图存进画板的资料，提示词、截图交给 Agent，请求点名这个网页（画板标出它在等 Agent），同旧版', async () => {
  const s = await setup({ commands: [page, pageNote] })
  try {
    assert.equal(await s.send['page-edit']('shape:page'), 'sent')
    assert.deepEqual(s.channel.names(), ['saveReference', 'askAgent'])
    assert.deepEqual(s.channel.calls[0][1], {
      anchorShapeId: 'shape:page', fileName: 'html-draft-annotation-edit-20261206T010203Z.png', dataUrl: shot, mimeType: 'image/png',
    })
    const { prompt, ...rest } = s.channel.calls[1][1], size = /^Screenshot size: (\d+)x(\d+)$/m.exec(prompt)
    assert.equal(prompt, buildHtmlDraftAnnotationEditPrompt({
      draftShapeId: 'shape:page', assetUrl: '/page-assets/p1/landing.html', targetWidth: 400, targetHeight: 225, shapeIds: ['shape:page', 'shape:note'],
      exportWidth: Number(size[1]), exportHeight: Number(size[2]), screenshotAsset: answers.saveReference,
    }))
    assert.deepEqual(rest, {
      clientRequestId: 'request-1', context: { promptType: 'html_annotation_edit', aiType: 'html', hasReference: true, targetShapeId: 'shape:page' },
      content: [{ type: 'text', text: prompt }, { type: 'image', data: 'iVBORw==', mimeType: 'image/png', _meta: {
        cowartHtmlDraftAnnotation: true, cowartHtmlDraftAnnotationMode: 'edit', cowartSourceHtmlDraftShapeId: 'shape:page',
        cowartIncludedShapeIds: ['shape:page', 'shape:note'], cowartAnnotationScreenshotPath: 'assets/reference.png',
        cowartAnnotationScreenshotFileName: 'reference.png',
      } }],
    })
    // What the Agent reads, word for word as the old app wrote it.
    assert.ok(prompt.startsWith(`${HTML_DRAFT_ANNOTATION_EDIT_PROMPT}\n\nCowart HTML draft shape: shape:page\n` +
      'HTML draft asset URL: /page-assets/p1/landing.html\n'))
    assert.match(prompt, /^Included annotation shapes: 1$/m)
    const call = /^- Call insert_cowart_html_draft with draftShapeId: "shape:page", updateExistingDraft: false, .* displayHeight: 225\.$/m
    assert.match(prompt, call)
    assert.deepEqual(s.shown, [], '没有提示，同旧版')
  } finally { s.close() }
})

test('网页按标注生图：一样存截图、交给 Agent，请求不点名网页；不是生成的网页、没发成都只在按钮上说', async () => {
  const s = await setup({ commands: [page, pageNote, target] })
  try {
    assert.equal(await s.send['page-image']('shape:page'), 'sent')
    assert.equal(s.channel.calls[0][1].fileName, 'html-draft-annotation-image-20261206T010203Z.png')
    const { prompt, context, content } = s.channel.calls[1][1]
    const size = /^Screenshot size: (\d+)x(\d+)$/m.exec(prompt)
    assert.equal(prompt, buildHtmlDraftAnnotationImagePrompt({
      draftShapeId: 'shape:page', targetWidth: 400, targetHeight: 225, shapeIds: ['shape:page', 'shape:note'],
      exportWidth: Number(size[1]), exportHeight: Number(size[2]), screenshotAsset: answers.saveReference,
    }))
    const head = `${HTML_DRAFT_ANNOTATION_IMAGE_PROMPT}\n\nCowart HTML draft shape: shape:page\nTarget canvas image size: 400 x 225 canvas units.\n`
    assert.ok(prompt.startsWith(head))
    assert.deepEqual(context, { promptType: 'html_annotation_image', aiType: 'image', hasReference: true })
    assert.equal(content[1]._meta.cowartHtmlDraftAnnotationMode, 'image')
    await assert.rejects(s.send['page-edit']('shape:target'), /请选择一个已生成网页的 AI 网页。/)
    assert.equal(s.channel.calls.length, 2, '不是网页什么都不发')
  } finally { s.close() }
  const refused = new Error('这个目标已有待处理任务。')
  const busy = await setup({ commands: [page], refuse: { askAgent: refused } })
  try {
    await assert.rejects(busy.send['page-edit']('shape:page'), refused)
    assert.deepEqual(busy.shown, [])
  } finally { busy.close() }
})

test('网页连同标注截出来太大：不发，只在按钮上说（旧版照样发这张大图，同图片「按标注生成网页」的有意差异）', async () => {
  const far = { ...pageNote, props: { ...note.props, end: { x: 6000, y: 0 } } }
  const s = await setup({ commands: [page, far] })
  try {
    await assert.rejects(s.send['page-image']('shape:page'), error => error.code === 'annotation-size-limit')
    assert.deepEqual([s.channel.names(), s.shown], [[], []])
  } finally { s.close() }
})

test('两种提示词只有一份：旧编辑器和新编辑器的宿主都从 src/agent-prompts.js 拿，各自不再写一份', async () => {
  const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src', 'ui', 'engine', 'server'], { encoding: 'utf8' })
  const files = listed.split('\n').filter(path => /\.(?:jsx?|mjs)$/.test(path))
  const holding = async words => (await Promise.all(files.map(async path => (await readFile(path, 'utf8')).includes(words) ? path : null))).filter(Boolean)
  assert.deepEqual(await holding('根据图片中的文字和箭头标注意见修改原图'), ['src/agent-prompts.js'])
  assert.deepEqual(await holding('按标注生成 AI HTML'), ['src/agent-prompts.js'])
  assert.deepEqual(await holding('按标注修改 AI HTML'), ['src/agent-prompts.js'])
  assert.deepEqual(await holding('根据这张 Cowart 截图里的 HTML 草稿和标注生成一张新的干净位图'), ['src/agent-prompts.js'])
})
