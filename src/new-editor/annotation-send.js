import { addRevisedSlides, createCanvasAnnotationCapture, getSlidesPages, isGeneratedHtmlEmbed, isSlidesContainer } from '../../engine/index.js'
import { preflightCanvasExport, renderCanvasExport } from '../../renderer/index.js'
import { getShapePageBounds } from '../../renderer/geometry.js'
import {
  ANNOTATION_IMAGE_EDIT_PROMPT, aiSlidesAnnotationScreenshotFileName, annotationHtmlScreenshotFileName, buildAiSlidesAnnotationEditPrompt,
  buildAnnotationHtmlPrompt, buildHtmlDraftAnnotationEditPrompt, buildHtmlDraftAnnotationImagePrompt, dataUrlToImageContent,
  htmlDraftAnnotationScreenshotFileName,
} from '../agent-prompts.js'
import { bytesDataUrl } from './data-url.js'
import { boardSaved } from './board-saved.js'
import { pageAddress } from './page-export.js'
import { appError, describe } from '../app-language.js'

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
// The editing layer's word for why it cannot take a screenshot now, in the user's (app-language.js).
const busy = { exporting: 'otherScreenshot' }

// The screenshot is drawn into `host` in `document` (a test hands its own `render`).
export function createAnnotationSend({
  session, interaction, channel, pageId, document, host, toasts, now = () => new Date(), requestId = () => crypto.randomUUID(),
  render = (snapshot, options) => renderCanvasExport(snapshot, { ...options, document, host }),
}) {
  const capture = createCanvasAnnotationCapture({ session, interaction, preflight: preflightCanvasExport, render })
  const saved = refused => boardSaved(session, refused)
  async function screenshot(id) {
    const result = await capture.run({ targetId: id, origin: 'toolbar' })
    // Why the editing layer stopped it, as it says it (its wording kept), or why it cannot now.
    if (result.status !== 'complete') {
      if (!result.message) throw appError(busy[result.reason] ?? 'busyEditing')
      throw Object.assign(new Error(result.message), result.wording && { wording: result.wording })
    }
    return { ...result, dataUrl: bytesDataUrl(result.mime, result.bytes) }
  }
  function tooLarge({ width, height }) {
    toasts.show({
      id: 'annotation-edit-image-too-large', title: words => words.annotations.tooLarge, severity: 'error',
      description: words => words.annotations.tooLargeHint(width, height),
    })
  }
  async function edit(id) {
    try {
      await saved('notSavedNoImage')
      let shot
      try { shot = await screenshot(id) } catch (error) {
        if (error.code !== 'annotation-size-limit') throw error
        tooLarge(error)
        return 'idle'
      }
      // The board as the service has it now: its version, and whether the picture is still there.
      const { revision, snapshot } = await channel.read()
      const image = snapshot.store[id]
      if (!image) throw appError('targetGoneNoImage')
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
      toasts.show({
        id: 'hicanvas-annotation-error', title: words => words.annotations.failed, severity: 'error',
        description: (words, language) => describe(error, language) || words.annotations.failedHint,
      })
      throw error
    }
  }
  async function html(id) {
    await saved('notSavedNoRequest')
    const shot = await screenshot(id), image = session.store.get(id)
    if (image?.type !== 'image') throw appError('chooseImage')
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
    if (!isGeneratedHtmlEmbed(session.store.get(id))) throw appError('chooseWebPage')
    await saved('notSavedNoRequest')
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
    if (!isSlidesContainer(source) || !pages.length) throw appError('chooseFilledSlides')
    // As the old one, the board is not first held to be saved: putting the new set there saves it.
    await session.whenIdle()
    const shot = await screenshot(id)
    const asset = await channel.saveReference({
      anchorShapeId: id, fileName: aiSlidesAnnotationScreenshotFileName(now()), dataUrl: shot.dataUrl, mimeType: 'image/png',
    })
    const target = await addRevisedSlides(session, id, interaction.state.get().language)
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
