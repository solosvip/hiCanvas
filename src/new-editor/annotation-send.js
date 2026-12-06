import { addRevisedSlides, createCanvasAnnotationCapture, getSlidesPages, isGeneratedHtmlEmbed, isSlidesContainer } from '../../engine/index.js'
import { preflightCanvasExport, renderCanvasExport } from '../../renderer/index.js'
import { getShapePageBounds } from '../../renderer/geometry.js'
import {
  ANNOTATION_IMAGE_EDIT_PROMPT, aiSlidesAnnotationScreenshotFileName, annotationHtmlScreenshotFileName, buildAiSlidesAnnotationEditPrompt,
  buildAnnotationHtmlPrompt, buildHtmlDraftAnnotationEditPrompt, buildHtmlDraftAnnotationImagePrompt, dataUrlToImageContent,
  htmlDraftAnnotationScreenshotFileName,
} from '../agent-prompts.js'
import { bytesDataUrl } from './data-url.js'
import { pageAddress } from './page-export.js'

// The image toolbar's 按标注修改 and 按标注生成网页 (#443), as the old app sends them without an Agent's
// window bridge (src/editor/annotationSend.jsx; seen on synthetic boards, 2026-12-05). Both take a
// screenshot of the picture with the annotations drawn on or near it (the editing layer's plan), once
// the board is saved:
// - 按标注修改 asks the image model for a new picture beside it, the screenshot its reference, the
//   picture's size its size: the local service puts a frame there that the picture fills;
// - 按标注生成网页 keeps the screenshot with the board and asks the Agent for a web page beside it.
// A web page's 按标注修改 and 按标注生图 ('page-edit', 'page-image'; src/editor/htmlAnnotations.jsx) keep
// the screenshot of the page and its annotations with the board and ask the Agent for a new page beside
// it, or for a picture; the first names the page, so that the board shows it waits for the Agent.
// A slide set's ('slides-edit', #443 part 5b) keeps the screenshot of the set and its annotations,
// puts a new empty set below it (the editing layer's addRevisedSlides) and asks the Agent to fill that
// with the revised pages. As the old one's request, it names the set it revises, which so shows it
// waits (and a second press while it waits is refused); the new set is taken away when it was refused.
// Each resolves to what its button shows next ('sent', or 'idle' when nothing was sent and the notice
// says why) or rejects. The image's 按标注修改 tells what went wrong in a notice, as the old one; the
// others only on their buttons, as the old ones.
// The old one's sizes for a picture it cannot measure: the new picture's, and the web page's.
const sizeless = Object.freeze({ picture: { w: 512, h: 512 }, page: { w: 512, h: 683 } })
// How far beside the picture the new one is put.
const GAP = 40
// The editing layer's word for why it cannot take a screenshot now, in the user's.
const busy = { exporting: '另一张标注截图还在生成，请稍后再试。' }

// The screenshot is drawn into `host` in `document` (a test hands its own `render`).
export function createAnnotationSend({
  session, interaction, channel, pageId, document, host, toasts, now = () => new Date(), requestId = () => crypto.randomUUID(),
  render = (snapshot, options) => renderCanvasExport(snapshot, { ...options, document, host }),
}) {
  const capture = createCanvasAnnotationCapture({ session, interaction, preflight: preflightCanvasExport, render })
  // What is sent is what the board says: work still being saved first.
  async function saved(refused) {
    await session.whenIdle()
    const { pending, isGestureActive } = session.state.get()
    if (pending || isGestureActive) throw new Error(refused)
  }
  async function screenshot(id) {
    const result = await capture.run({ targetId: id, origin: 'toolbar' })
    if (result.status !== 'complete') throw new Error(result.message || busy[result.reason] || '画板正在编辑或保存，请稍后再试。')
    return { ...result, dataUrl: bytesDataUrl(result.mime, result.bytes) }
  }
  function tooLarge({ width, height }) {
    toasts.show({
      id: 'annotation-edit-image-too-large', title: '当前图片尺寸太大，暂不支持', severity: 'error',
      description: `图片与标注的导出尺寸为 ${width} × ${height}。请将图片缩小到长边不超过 4096px、总像素不超过 1600 万，或将图片外的标注移近后重试。`,
    })
  }
  async function edit(id) {
    try {
      await saved('画板尚未保存，未调用生图。')
      let shot
      try { shot = await screenshot(id) } catch (error) {
        if (error.code !== 'annotation-size-limit') throw error
        tooLarge(error)
        return 'idle'
      }
      // The board as the service has it now: its version, and whether the picture is still there.
      const { revision, snapshot } = await channel.read()
      const image = snapshot.store[id]
      if (!image) throw new Error('原目标已删除，未调用生图。')
      const bounds = getShapePageBounds(snapshot, id), w = Math.round(bounds?.w || sizeless.picture.w), h = Math.round(bounds?.h || sizeless.picture.h)
      // Beside it on the board, as the old one. Inside a frame the service puts it beside it there: the
      // old one gave the board's place, which the frame then moves away.
      const beside = image.parentId === pageId && bounds ? { x: bounds.x + w + GAP, y: bounds.y } : {}
      await channel.submitImageJob({
        expectedRevision: revision, pageId, anchorShapeId: id, displayWidth: w, displayHeight: h, ...beside,
        requests: [{ prompt: ANNOTATION_IMAGE_EDIT_PROMPT, references: [shot.dataUrl], aspectRatio: `${w}:${h}` }],
      })
      return 'sent'
    } catch (error) {
      toasts.show({ id: 'hicanvas-annotation-error', title: '按标注修改未完成', description: error?.message || '操作失败，请检查设置。', severity: 'error' })
      throw error
    }
  }
  async function html(id) {
    await saved('画板尚未保存，未发送请求。')
    const shot = await screenshot(id), image = session.store.get(id)
    if (image?.type !== 'image') throw new Error('请选择一张图片后再按标注生成网页。')
    const asset = await channel.saveReference({
      anchorShapeId: id, fileName: annotationHtmlScreenshotFileName(now()), dataUrl: shot.dataUrl, mimeType: 'image/png',
    })
    const prompt = buildAnnotationHtmlPrompt({
      imageShapeId: id, targetWidth: Math.round(Number(image.props.w) || sizeless.page.w), targetHeight: Math.round(Number(image.props.h) || sizeless.page.h),
      shapeIds: shot.ids, exportWidth: shot.width, exportHeight: shot.height, screenshotAsset: asset,
    })
    const meta = {
      cowartAnnotationHtml: true, cowartSourceImageShapeId: id, cowartIncludedShapeIds: [...shot.ids],
      cowartAnnotationScreenshotPath: asset.assetPath || null, cowartAnnotationScreenshotFileName: asset.fileName || null,
    }
    await channel.askAgent({
      prompt, content: [{ type: 'text', text: prompt }, dataUrlToImageContent(shot.dataUrl, meta)], clientRequestId: requestId(),
      context: { promptType: 'annotation_html', aiType: 'html', hasReference: true },
    })
    return 'sent'
  }
  async function page(mode, id) {
    if (!isGeneratedHtmlEmbed(session.store.get(id))) throw new Error('请选择一个已生成网页的 AI 网页。')
    await saved('画板尚未保存，未发送请求。')
    const shot = await screenshot(id), shape = session.store.get(id), newPage = mode === 'edit'
    const asset = await channel.saveReference({
      anchorShapeId: id, fileName: htmlDraftAnnotationScreenshotFileName(mode, now()), dataUrl: shot.dataUrl, mimeType: 'image/png',
    })
    const prompt = (newPage ? buildHtmlDraftAnnotationEditPrompt : buildHtmlDraftAnnotationImagePrompt)({
      draftShapeId: id, assetUrl: pageAddress(shape),
      targetWidth: Math.round(Number(shape.props.w) || sizeless.page.w), targetHeight: Math.round(Number(shape.props.h) || sizeless.page.h),
      shapeIds: shot.ids, exportWidth: shot.width, exportHeight: shot.height, screenshotAsset: asset,
    })
    const meta = {
      cowartHtmlDraftAnnotation: true, cowartHtmlDraftAnnotationMode: mode, cowartSourceHtmlDraftShapeId: id, cowartIncludedShapeIds: [...shot.ids],
      cowartAnnotationScreenshotPath: asset.assetPath || null, cowartAnnotationScreenshotFileName: asset.fileName || null,
    }
    const context = { promptType: newPage ? 'html_annotation_edit' : 'html_annotation_image', aiType: newPage ? 'html' : 'image', hasReference: true }
    await channel.askAgent({
      prompt, content: [{ type: 'text', text: prompt }, dataUrlToImageContent(shot.dataUrl, meta)], clientRequestId: requestId(),
      context: newPage ? { ...context, targetShapeId: id } : context,
    })
    return 'sent'
  }
  async function slides(id) {
    const source = session.store.get(id), pages = getSlidesPages(source, session.store.allRecords())
    if (!isSlidesContainer(source) || !pages.length) throw new Error('请选择一个已有内容的 AI 幻灯片。')
    // As the old one, the board is not first held to be saved: putting the new set there saves it.
    await session.whenIdle()
    const shot = await screenshot(id)
    const asset = await channel.saveReference({
      anchorShapeId: id, fileName: aiSlidesAnnotationScreenshotFileName(now()), dataUrl: shot.dataUrl, mimeType: 'image/png',
    })
    const target = await addRevisedSlides(session, id)
    try {
      const prompt = buildAiSlidesAnnotationEditPrompt({
        sourceSlidesShapeId: id, targetSlidesShapeId: target.id, pages: pages.map(shape => ({ id: shape.id, html: isGeneratedHtmlEmbed(shape) })),
        shapeIds: shot.ids, exportWidth: shot.width, exportHeight: shot.height, screenshotAsset: asset,
      })
      const meta = {
        cowartAiSlidesAnnotation: true, cowartSourceAiSlidesShapeId: id, cowartTargetAiSlidesShapeId: target.id, cowartIncludedShapeIds: [...shot.ids],
        cowartAnnotationScreenshotPath: asset.assetPath || null, cowartAnnotationScreenshotFileName: asset.fileName || null,
      }
      await channel.askAgent({
        prompt, content: [{ type: 'text', text: prompt }, dataUrlToImageContent(shot.dataUrl, meta)], clientRequestId: requestId(),
        context: { promptType: 'slides_annotation_edit', targetShapeId: id, aiType: 'slides', hasReference: true, pageCount: pages.length },
      })
      return 'sent'
    } catch (error) {
      await target.remove().catch(() => {})
      throw error
    }
  }
  return {
    edit, html, 'page-edit': id => page('edit', id), 'page-image': id => page('image', id), 'slides-edit': slides, dispose: () => capture.dispose(),
  }
}
