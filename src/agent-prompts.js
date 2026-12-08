// 基于 Cowart 38bdafeff47374ddbc11b12bddbc4f1f4cf14587 的 App.jsx 按职责拆分；MIT，© 2026 Twox。
// What the board says to the Agent and to the image model, word for word as the old app says it: the
// old editor (src/editor) and the new one's host (src/new-editor) both send these, so neither changes
// what an Agent reads (#443). Nothing here may import tldraw or the old editor.
import { getFilmOptions } from './filmConfig.js'
import { appWords } from './app-language.js'

export const COWART_WIDGET_ALREADY_OPEN_PROMPT_LINE =
  '本请求来自已经打开的 Cowart 画布；请复用当前画布，不要调用 render_cowart_canvas_widget，除非用户明确要求重新打开或刷新。'

export const AI_HTML_LOCAL_ASSET_PROMPT_LINES = [
  '- HTML 中不要引用 http:// 或 https:// 远程图片；Cowart widget 的 CSP 不允许 HTML iframe 直接加载这些资源。',
  '- 如果 HTML 需要图片，先确定目标 shape 所在的 page，再把图片下载到当前项目的 canvas/pages/<page-id-without-page-prefix>/assets/ 目录。',
  '- HTML 内必须使用 /page-assets/<page-id-without-page-prefix>/<filename> 引用这些本地图片；不要使用 file:// URL 或绝对文件路径。',
  '- Cowart 会在将 HTML 放入 iframe 前，通过 read_cowart_page_asset 把 /page-assets/ 图片转换为 data: URL。'
]

export const ANNOTATION_HTML_PROMPT = [
  '[@Cowart](plugin://cowart@cowart-github) 按标注生成 AI HTML',
  COWART_WIDGET_ALREADY_OPEN_PROMPT_LINE,
  '',
  '请根据这张 Cowart 截图里的当前图片和周围标注，生成一个新的单文件 HTML 草稿：',
  '- 截图包含当前选中的图片，以及连到图片里或图片附近的标注箭头和标注文字。',
  '- 请把当前图片作为主体、构图和视觉风格参考，把标注文字作为 HTML 的修改或生成要求。',
  '- 这不是图片生成任务：不要调用 imagegen，不要调用 insert_cowart_image。',
  '- 请生成完整可运行的 HTML 文档，CSS 和 JS 尽量内联，适合直接放进 iframe 预览。',
  ...AI_HTML_LOCAL_ASSET_PROMPT_LINES,
  '- 不要把标注箭头、标注文字、蓝色选框或工具栏写进 HTML。',
  '- 保留原图片和原标注不动，把新 HTML 草稿放到原图片右侧。'
].join('\n')

// 按标注修改 and 按标注生图 on a web page hiCanvas made: the Agent is asked for a new page beside it, or
// for a picture.
export const HTML_DRAFT_ANNOTATION_EDIT_PROMPT = [
  '[@Cowart](plugin://cowart@cowart-github) 按标注修改 AI HTML',
  COWART_WIDGET_ALREADY_OPEN_PROMPT_LINE,
  '',
  '请根据这张 Cowart 截图里的标注修改当前选中的 HTML 草稿：',
  '- 截图包含当前 HTML 草稿，以及草稿周围的标注箭头和标注文字。',
  '- 请把标注文字当作修改要求，并以现有 HTML 源文件为基础修改。',
  '- 不要生成 bitmap，不要调用 imagegen，也不要调用 insert_cowart_image。',
  ...AI_HTML_LOCAL_ASSET_PROMPT_LINES,
  '- 不要把标注箭头、标注文字、蓝色选框或工具栏写进 HTML。',
  '- 保留原 HTML 草稿和原标注不动，创建一个修改后的新 HTML 草稿并放到原草稿右侧。',
  '- 不要覆盖原草稿的 HTML 文件、shape 或画布记录。'
].join('\n')
export const HTML_DRAFT_ANNOTATION_IMAGE_PROMPT = [
  '[@Cowart](plugin://cowart@cowart-github) 按标注生图',
  COWART_WIDGET_ALREADY_OPEN_PROMPT_LINE,
  '',
  '请使用内置 imagegen skill，根据这张 Cowart 截图里的 HTML 草稿和标注生成一张新的干净位图：',
  '- 截图包含当前 HTML 草稿，以及草稿周围的标注箭头和标注文字。',
  '- 请把标注文字当作生成要求，并保留草稿的主体、构图和纵横比，除非标注明确要求改变。',
  '- 不要修改 HTML，不要调用 insert_cowart_html_draft。',
  '- 不要把标注箭头、标注文字、蓝色选框或工具栏带进最终图片。',
  '- 保留原 HTML 草稿和原标注不动，把生成的图片放到草稿右侧。'
].join('\n')

// 按标注修改 without an Agent: the image model is asked straight away, the screenshot its reference.
export const ANNOTATION_IMAGE_EDIT_PROMPT = '根据图片中的文字和箭头标注意见修改原图。标注仅是修改指令，结果中不要保留这些箭头、文字和画布边缘。保留未要求修改的内容。'

// 按标注生成网页: the picture's own size (already rounded) is the page's size.
export function buildAnnotationHtmlPrompt({ imageShapeId, targetWidth, targetHeight, shapeIds, exportWidth, exportHeight, screenshotAsset }) {
  const ratio = targetHeight ? targetWidth / targetHeight : 1
  const annotationCount = Math.max(0, shapeIds.length - 1)
  return [
    ANNOTATION_HTML_PROMPT,
    '',
    `Cowart source image shape: ${imageShapeId}`,
    `Target canvas HTML size: ${targetWidth} x ${targetHeight} canvas units.`,
    `Target aspect ratio: ${targetWidth}:${targetHeight} (${ratio.toFixed(3)} width/height).`,
    `Included annotation shapes: ${annotationCount}`,
    `Screenshot size: ${Math.round(exportWidth)}x${Math.round(exportHeight)}`,
    ...(screenshotAsset?.assetPath
      ? [
          `Annotation screenshot local path: ${screenshotAsset.assetPath}`,
          'Use this local screenshot as the authoritative visual reference and annotation brief.'
        ]
      : []),
    '',
    'Required completion step:',
    `- Call insert_cowart_html_draft with anchorShapeId: "${imageShapeId}", replaceDraftHolder: false, placement: "right", margin: 40, matchAnchor: true, ` +
      `displayWidth: ${targetWidth}, and displayHeight: ${targetHeight}.`,
    '- Pass the final complete HTML document as htmlContent.',
    '- Use a new short .html fileName that describes the result.',
    '- Do not pass draftShapeId for the source image and do not update or replace any existing shape.',
    '- Set shapeMeta.cowartGeneratedFromImageAnnotationHtml to true.',
    '- The returned shapeId must be a new HTML draft shape placed to the right of the source image.'
  ].join('\n')
}

// The page's (`draftShapeId`) own file (`assetUrl`, and where it is on this computer when known), its
// size (already rounded), the screenshot's and what it holds.
export function buildHtmlDraftAnnotationEditPrompt({
  draftShapeId, assetUrl, assetPath, targetWidth, targetHeight, shapeIds, exportWidth, exportHeight, screenshotAsset,
}) {
  const annotationCount = Math.max(0, shapeIds.length - 1)
  return [
    HTML_DRAFT_ANNOTATION_EDIT_PROMPT,
    '',
    `Cowart HTML draft shape: ${draftShapeId}`,
    `HTML draft asset URL: ${assetUrl || 'unavailable'}`,
    ...(assetPath ? [`HTML draft local path: ${assetPath}`] : []),
    `Included annotation shapes: ${annotationCount}`,
    `Screenshot size: ${exportWidth}x${exportHeight}`,
    ...(screenshotAsset?.assetPath
      ? [
          `Annotation screenshot local path: ${screenshotAsset.assetPath}`,
          'Use this screenshot as the authoritative source for the annotation requests.'
        ]
      : []),
    '',
    'Required completion step:',
    `- Call insert_cowart_html_draft with draftShapeId: "${draftShapeId}", updateExistingDraft: false, replaceDraftHolder: false, ` +
      `placement: "right", margin: 40, matchAnchor: true, displayWidth: ${targetWidth}, and displayHeight: ${targetHeight}.`,
    '- Pass the final complete HTML document as htmlContent.',
    '- Use a new short .html fileName; do not overwrite the original HTML asset.',
    '- Keep the original draft shape and annotations unchanged. The returned shapeId must be a new shape placed to the right.',
    '- If this already-open Codex task does not expose updateExistingDraft yet, omit that argument but still pass replaceDraftHolder: false, ' +
      'placement: "right", margin: 40, matchAnchor: true, displayWidth and displayHeight. Never edit the original HTML file or original shape record.'
  ].join('\n')
}

export function buildHtmlDraftAnnotationImagePrompt({ draftShapeId, targetWidth, targetHeight, shapeIds, exportWidth, exportHeight, screenshotAsset }) {
  const ratio = targetHeight ? targetWidth / targetHeight : 1
  const annotationCount = Math.max(0, shapeIds.length - 1)
  return [
    HTML_DRAFT_ANNOTATION_IMAGE_PROMPT,
    '',
    `Cowart HTML draft shape: ${draftShapeId}`,
    `Target canvas image size: ${targetWidth} x ${targetHeight} canvas units.`,
    `Target aspect ratio: ${targetWidth}:${targetHeight} (${ratio.toFixed(3)} width/height).`,
    `Included annotation shapes: ${annotationCount}`,
    `Screenshot size: ${exportWidth}x${exportHeight}`,
    ...(screenshotAsset?.assetPath
      ? [
          `Annotation screenshot local path: ${screenshotAsset.assetPath}`,
          'Use this screenshot as the authoritative visual input for image generation.'
        ]
      : []),
    '',
    'Required placement after imagegen:',
    `- Call insert_cowart_image with anchorShapeId: "${draftShapeId}", placement: "right", margin: 40, matchAnchor: true, ` +
      `displayWidth: ${targetWidth}, and displayHeight: ${targetHeight}.`,
    '- Leave replaceAiImageHolder false or unset; this HTML draft is the source anchor and must remain unchanged.',
    '- Set shapeMeta.cowartGeneratedFromHtmlDraftAnnotation to true.'
  ].join('\n')
}

// 按标注修改 on a slide set (#443 part 5b): the Agent is asked for a revised set of the same number of
// pages, into a new empty set the board has put below it (`targetSlidesShapeId`). `pages`: the set's
// pages in their order, each { id, html } (a web page hiCanvas made, or a picture), with where its file
// is on this computer (`path`) when known.
export const AI_SLIDES_ANNOTATION_EDIT_PROMPT = [
  '[@Cowart](plugin://cowart@cowart-github) 按标注修改 AI Slides',
  COWART_WIDGET_ALREADY_OPEN_PROMPT_LINE,
  '',
  '请根据 Cowart 截图中的原 AI Slides 和周围标注，生成一套修改后的新 Slides。',
  '原 AI Slides 和标注必须保持不动；新的目标 AI Slides 已经创建在原 Slides 下方，请只把修改后的页面加入新 Slides。',
  '每一页都必须是完整、独立、可运行的单文件 HTML；CSS 和 JS 尽量内联。',
  ...AI_HTML_LOCAL_ASSET_PROMPT_LINES,
  '每页画布固定为 1024 x 576（16:9），不要生成 bitmap，不要调用 insert_cowart_image。'
].join('\n')

export function buildAiSlidesAnnotationEditPrompt({
  sourceSlidesShapeId, targetSlidesShapeId, pages, shapeIds, exportWidth, exportHeight, screenshotAsset,
}) {
  const pageCount = pages.length
  const annotationCount = Math.max(0, shapeIds.length - 1)
  const sourcePageLines = pages.map((page, index) => page.html
    ? `${index + 1}. HTML shape ${page.id}${page.path ? ` — ${page.path}` : ''}`
    : `${index + 1}. Image shape ${page.id}`)
  return [
    AI_SLIDES_ANNOTATION_EDIT_PROMPT,
    '',
    `Cowart source AI Slides frame: ${sourceSlidesShapeId}`,
    `Cowart target AI Slides frame below source: ${targetSlidesShapeId}`,
    `Required page count: exactly ${pageCount}.`,
    `Included annotation shapes: ${annotationCount}`,
    `Screenshot size: ${exportWidth}x${exportHeight}`,
    ...(screenshotAsset?.assetPath
      ? [
          `Annotation screenshot local path: ${screenshotAsset.assetPath}`,
          'Use this screenshot as the authoritative visual reference and annotation brief.'
        ]
      : []),
    'Source pages in order:',
    ...sourcePageLines,
    '',
    'Required tool calls after generating the revised HTML pages:',
    `- Call insert_cowart_html_draft exactly ${pageCount} times, once per page, in page order.`,
    `- For every call set draftShapeId to "${targetSlidesShapeId}".`,
    '- Set replaceDraftHolder: false, updateExistingDraft: false, matchAnchor: false, displayWidth: 1024, and displayHeight: 576.',
    `- Set shapeMeta.cowartAiSlidesParentShapeId to "${targetSlidesShapeId}".`,
    `- Set shapeMeta.cowartAiSlidesGeneratedFromAnnotation to true and shapeMeta.cowartAiSlidesSourceShapeId to "${sourceSlidesShapeId}".`,
    `- Set shapeMeta.cowartAiSlidesGeneratedPageCount to ${pageCount}, and shapeMeta.cowartAiSlidesGeneratedPage to the 1-based page number.`,
    '- Use unique ordered file names such as revised-slide-01.html, revised-slide-02.html, and so on.',
    '- Keep the source Slides, source page assets, and annotations unchanged.',
    '- The target Slides already exists below the source; do not create another frame and do not place pages beside the source.'
  ].join('\n')
}

export function aiSlidesAnnotationScreenshotFileName(now = new Date()) {
  const timestamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
  return `ai-slides-annotation-edit-${timestamp}.png`
}

// `mode` is 'edit' or 'image'.
export function htmlDraftAnnotationScreenshotFileName(mode, now = new Date()) {
  const timestamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
  return `html-draft-annotation-${mode}-${timestamp}.png`
}

export function annotationHtmlScreenshotFileName(now = new Date()) {
  const timestamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
  return `image-annotation-html-${timestamp}.png`
}

// A data address as the image part of a message to the Agent, with what it is about in `_meta`.
export function dataUrlToImageContent(dataUrl, meta = {}) {
  const match = String(dataUrl).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/)
  if (!match) {
    throw new Error('导出的截图不是有效的图片 data URL。')
  }
  return {
    type: 'image',
    data: match[2],
    mimeType: match[1],
    _meta: meta
  }
}

// The sizes the AI frames come in, by the name of their proportion; a frame of one of these
// proportions is named by it in the prompt (the old editor's size panel lists them too).
export const AI_IMAGE_ASPECT_PRESETS = [
  { id: '1-1', label: '1:1', w: 512, h: 512 },
  { id: '3-2', label: '3:2', w: 768, h: 512 },
  { id: '2-3', label: '2:3', w: 512, h: 768 },
  { id: '4-3', label: '4:3', w: 683, h: 512 },
  { id: '3-4', label: '3:4', w: 512, h: 683 },
  { id: '16-9', label: '16:9', w: 1024, h: 576 },
  { id: '9-16', label: '9:16', w: 512, h: 910 }
]

// What the AI web page frame's panel asks the Agent for (#447), before the frame and the prompt.
export const AI_DRAFT_GENERATION_PROMPT_PREFIX = [
  '[@Cowart](plugin://cowart@cowart-github) 生成 AI HTML',
  COWART_WIDGET_ALREADY_OPEN_PROMPT_LINE,
  '',
  '请根据下面的 prompt 生成一个单文件 HTML 草稿，并把它嵌入当前选中的 Cowart AI HTML 框。',
  '默认生成一个 HTML；如果用户在 prompt 中明确要求多个 HTML、多个方案或多张页面，则用户要求的数量优先于上面的单数措辞。',
  '多个 HTML 必须分别生成为对应数量的完整、独立、可运行的单文件 HTML，并作为多个 HTML embed 从左到右平铺在画布上；第一个替换当前 AI HTML 框，后续 HTML 放在上一个 HTML 右侧。',
  '不要在一个 AI HTML 里制作多页、分页、选项卡、轮播或幻灯片来代替多个独立 HTML；只有用户明确要求 AI Slides 时才使用多页 Slides 语义。',
  '这不是图片生成任务：不要生成 bitmap，不要调用 insert_cowart_image。',
  '请生成完整可运行的 HTML 文档，CSS 和 JS 尽量内联，适合直接放进 iframe 预览。',
  ...AI_HTML_LOCAL_ASSET_PROMPT_LINES,
  '完成后调用 Cowart MCP 工具 insert_cowart_html_draft，把 htmlContent 写入当前 page 的 canvas/pages/<page-id>/assets/，并替换对应 AI HTML 框为 HTML embed。'
].join('\n')

// What an empty AI slide set's panel asks the Agent for (#447 part 3), before the set and the prompt.
export const AI_SLIDES_GENERATION_PROMPT_PREFIX = [
  '[@Cowart](plugin://cowart@cowart-github) 生成 AI Slides',
  COWART_WIDGET_ALREADY_OPEN_PROMPT_LINE,
  '',
  '请根据下面的 prompt 生成一套视觉与叙事连贯的 AI Slides。',
  '每一页都必须是完整、独立、可运行的单文件 HTML；CSS 和 JS 尽量内联。',
  '每页画布固定为 1024 x 576（16:9），不要生成 bitmap，不要调用 insert_cowart_image。',
  ...AI_HTML_LOCAL_ASSET_PROMPT_LINES
].join('\n')

// What an AI image frame sends the image model itself (#447), in both editors: the prompt, or a
// request to draw from the pictures when it has none, and the frame's proportions. (What the old
// editor sends the Agent instead is src/editor/generationPrompts.jsx's.)
export function buildImageModelPrompt({ userPrompt, width, height }) {
  return `${userPrompt.trim() || '参考所提供的图片生成新图片。'}\n画面比例参考：${width}:${height}。`
}

// An AI frame's slot as the prompt names it: its size (the old one's for a frame it cannot read) and
// proportion, by a preset's name when it is one of theirs.
export function formatAiImageGenerationTarget(shape) {
  const targetWidth = Math.round(Number(shape?.props?.w) || 512)
  const targetHeight = Math.round(Number(shape?.props?.h) || 683)
  const ratio = targetHeight ? targetWidth / targetHeight : 1
  const w = Number(shape?.props?.w), h = Number(shape?.props?.h)
  const preset = Number.isFinite(w) && Number.isFinite(h) && h !== 0
    ? AI_IMAGE_ASPECT_PRESETS.find(item => Math.abs(w / h - item.w / item.h) < 0.01) ?? null
    : null
  const ratioLabel = preset?.label ?? `${targetWidth}:${targetHeight}`
  return { targetWidth, targetHeight, ratio, ratioLabel, label: `${ratioLabel} · ${targetWidth}x${targetHeight}` }
}

// The reference pictures as the prompt tells of them: `references` are { file, savedReference } (where
// the local service kept it), `referenceAttached` whether they go with the message too.
export function aiImageReferenceLines({ references, referenceAttached }) {
  if (!references.length) return ['Reference images: none']
  const lines = [`Reference images: ${references.length}`]
  const localPathLines = []
  references.forEach((reference, index) => {
    const savedReference = reference.savedReference
    const displayName = savedReference?.fileName || reference.file?.name || `selected reference image ${index + 1}`
    if (savedReference?.assetPath) {
      localPathLines.push(`${index + 1}. ${savedReference.assetPath}`)
    } else {
      localPathLines.push(`${index + 1}. ${displayName} (local path unavailable)`)
    }
  })
  if (localPathLines.some((line) => !line.endsWith('(local path unavailable)'))) {
    lines.push('Reference image local paths:', ...localPathLines, 'Use these local files as visual references.')
  } else if (referenceAttached) {
    lines.push('Reference images are attached as image content blocks; use them as visual references.')
  } else {
    lines.push('Reference image local paths were unavailable.')
  }
  return lines
}

// The AI web page frame's request to the Agent (#447): the frame, its slot, the references and the prompt.
export function buildAiDraftGenerationPrompt({ holderShape, userPrompt, references, referenceAttached }) {
  const { targetWidth, targetHeight, ratio, ratioLabel } = formatAiImageGenerationTarget(holderShape)
  const referenceLines = aiImageReferenceLines({ references, referenceAttached })
  return [
    AI_DRAFT_GENERATION_PROMPT_PREFIX,
    '',
    `Cowart AI draft holder shape: ${holderShape.id}`,
    `Target canvas draft slot: ${targetWidth} x ${targetHeight} canvas units.`,
    `Target aspect ratio: ${ratioLabel} (${ratio.toFixed(3)} width/height).`,
    'Design the HTML so it fills this iframe size without needing external files.',
    ...referenceLines,
    '',
    'Required tool call after generating the HTML:',
    `- Call insert_cowart_html_draft with draftShapeId: "${holderShape.id}".`,
    '- Pass the final HTML document as htmlContent.',
    '- Use a short .html fileName that describes the draft.',
    '- Leave replaceDraftHolder unset or true so the AI HTML frame becomes the embedded HTML preview.',
    '- If the prompt requests multiple HTML outputs, call insert_cowart_html_draft once per HTML. Use the holder id above only for the first call.',
    '- For each additional HTML, use the previous call result shapeId as draftShapeId and set updateExistingDraft: false, ' +
      'replaceDraftHolder: false, matchAnchor: false, and placement: "right" so the independent HTML embeds are laid out horizontally.',
    '',
    'Prompt:',
    userPrompt.trim()
  ].join('\n')
}

// What an AI film frame's panel asks the Agent for (#447 part 2): the film prompt (below) for the
// frame, its size and its reference pictures. `canvasContext` is what the Agent's window bridge
// says of the board, if there is one (the old editor's window.openai.toolOutput; none in the app).
export function buildAiFilmGenerationPrompt({ holderShape, userPrompt, references, referenceAttached, canvasContext = {} }) {
  return buildFilmGenerationPrompt({
    holderShape,
    userPrompt,
    target: formatAiImageGenerationTarget(holderShape),
    referenceLines: aiImageReferenceLines({ references, referenceAttached }),
    canvasContext,
    alreadyOpenLine: COWART_WIDGET_ALREADY_OPEN_PROMPT_LINE
  })
}

// An empty AI slide set's request to the Agent (#447 part 3): the set, how many pages, the references and
// the prompt, and how each page is to be put in it.
export function buildAiSlidesGenerationPrompt({ slidesShape, pageCount, userPrompt, references, referenceAttached }) {
  const referenceLines = aiImageReferenceLines({ references, referenceAttached })
  return [
    AI_SLIDES_GENERATION_PROMPT_PREFIX,
    '',
    `Cowart AI Slides frame: ${slidesShape.id}`,
    `Required page count: exactly ${pageCount}.`,
    'Create the deck as a coherent sequence with a clear opening, development, and conclusion.',
    ...referenceLines,
    '',
    'Required tool calls after generating the HTML pages:',
    `- Call insert_cowart_html_draft exactly ${pageCount} times, once per page, in page order.`,
    `- For every call set draftShapeId to "${slidesShape.id}".`,
    '- Set replaceDraftHolder: false, updateExistingDraft: false, matchAnchor: false, displayWidth: 1024, and displayHeight: 576.',
    `- Set shapeMeta.cowartAiSlidesParentShapeId to "${slidesShape.id}".`,
    `- Set shapeMeta.cowartAiSlidesGeneratedPageCount to ${pageCount}, and shapeMeta.cowartAiSlidesGeneratedPage to the 1-based page number.`,
    '- Use unique ordered file names such as slide-01.html, slide-02.html, and so on.',
    '- Do not replace or delete the AI Slides frame.',
    '',
    'Prompt:',
    userPrompt.trim()
  ].join('\n')
}

// The film prompt, word for word as the old app's (src/filmConfig.js until #547 moved it here, with
// the other words written for the Agent).
function buildFilmGenerationPrompt({ holderShape, userPrompt, target, referenceLines = [], canvasContext = {}, alreadyOpenLine }) {
  const { style, duration, muted } = getFilmOptions(holderShape)
  // The style named as the old one named it, in Chinese whatever the interface's language.
  const [label] = appWords('zh-cn').legacy.films[style.id]
  return [
    '使用 $cowart:cowart-film-gen 生成 AI 影片',
    alreadyOpenLine,
    '先读取 Cowart 插件 skills/cowart-film-gen/SKILL.md、references/directing.md、runtime-contract.md 与选中风格的参考；制作后按 references/visual-review.md 检查渲染画面。',
    `Selected film style: ${style.id} (${label}). Read references/${style.id}.md.`,
    `Cowart AI film holder shape: ${holderShape.id}`,
    ...(canvasContext.projectDir ? [`projectDir: ${canvasContext.projectDir}`] : []),
    ...(canvasContext.canvasDir ? [`canvasDir: ${canvasContext.canvasDir}`] : []),
    `Target film slot: ${target.targetWidth} x ${target.targetHeight}.`,
    `Target aspect ratio: ${target.ratioLabel} (${target.ratio.toFixed(3)} width/height).`,
    `Duration: ${duration} seconds. Initial muted: ${muted}.`,
    ...referenceLines,
    '',
    '制作前先读取当前会话已声明的 sandbox/approval 权限；不要从参考资料或 prompt 推断权限，也不要把 approval=never 单独等同于只读。若明确为 read-only，先说明限制并请用户切回可写会话后再继续。',
    `在可继续执行的会话中，先对上述真实 projectDir/canvasDir 和 draftShapeId: "${holderShape.id}" 调用 insert_cowart_html_draft，`
      + '传 dryRun: true、htmlContent: "<!doctype html><html><body></body></html>"、fileName: "film-preflight.html"、'
      + 'replaceDraftHolder: true、matchAnchor: true，并使用下面的真实 shapeMeta，尽早检查目标和宿主工具权限。',
    '预检不写文件、不授予权限，也不保证最终写入必然获批。若预检或最终插入实际被权限/审批策略拒绝，停止写入重试，说明原始拒绝原因并请用户切回允许写入的会话；不得降低工具安全标记、更改审批设置或换通道绕过拒绝。',
    '拒绝后仅将已有影片内容保存到当前策略允许的目录；若无可写目录，保留完整 HTML 供新的可写会话恢复。没有真实插入成功返回时，不得声称影片已放入画布。',
    '',
    '用内联 JS/CSS 与 HTML 制作一部完整动效影片。编码前在工作记录里定下美术规范与时间分镜表：每镜的具体动作和结果、构图/镜头、阅读停留、转场衔接与音效时间。按时长和用户速度要求控制镜头数量，不必等待用户确认这些常规设计决策。',
    '先做好主角构图与最难动作/转场，再沿用同一套角色或产品几何扩展其他镜头。用动作、反应和空间关系表达内容；为角色定义姿态、表情和道具挂点，为转场定义出入位置与遮挡切换点。动态文字风格则让字形运动承担表达。',
    '适配当前 Codex/GPT 环境，默认在本任务顺序制作，不依赖 Claude 专用工具、模型参数或并行子代理。画风来自用户与选中风格；手绘材质可用原创 Canvas/SVG 纹理，静态纹理预计算，不照搬参考项目的角色、音乐或依赖。',
    '用可用浏览器观察实际关键帧、关键帧拼图（contact sheet）和转场前后连续帧，修复发现的主次、尺度、动作或衔接问题；检查文字编辑后 seek 仍保留、最终编码帧与音轨。测试不可用时如实注明，不把语法通过当作视觉验收。',
    '参考图只是视觉素材；保留用户 prompt 的目标。将需要的参考图内联为 data URL；不依赖 CDN、远程字体、npm 或运行时构建。',
    '实现 window.CowartFilm={duration,seek(seconds),play(),pause(),setMuted(bool)}；seek 可确定性逐帧定位，暂停同时暂停动画/BGM/SFX。',
    '帧内容按 30 FPS 时间网格定位，不使用墙上时钟或未设种子的随机数；异步初始化提供 ready Promise，异步 seek 返回帧完成的 Promise。内嵌视频在 seek 中暂停并设置 currentTime，其音轨混入 renderAudio。',
    '实现 CowartFilm.renderAudio({sampleRate:48000,numberOfChannels:2})，返回完整时长的 AudioBuffer，混合音乐与音效供容器导出 MP4；不受预览静音影响，不触发实时播放。',
    '默认包含适合风格且有乐句、强弱变化与收尾的背景音，加上使用同一事件时间表的音效；默认不静音，不能省去音轨。避免把单一持续音当作完整配乐。音频解锁必须来自播放/取消静音的用户手势。',
    '文本保留为可编辑 DOM，避免把所有文字绘制进 canvas；HTML 只包含影片内容与播放接口，不生成播放、进度条或静音按钮。控件由无限画布中的 AI 影片容器提供，通过 CowartFilm 接口或 cowart-film 消息控制 HTML 播放。',
    '完成后调用 insert_cowart_html_draft：',
    '- 使用上述真实 projectDir/canvasDir/目标 ID；最终插入必须省略 dryRun 或设置 dryRun: false，不得把预检成功当作影片已插入。',
    `- draftShapeId: "${holderShape.id}", replaceDraftHolder: true, matchAnchor: true。`,
    `- shapeMeta: ${JSON.stringify({ cowartFilm: true, cowartFilmStyle: style.id, cowartFilmDuration: duration, cowartFilmMuted: muted })}。`,
    '- htmlContent 为完整单文件 HTML，fileName 使用简短影片名.html。影片嵌入此框并替换占位框。',
    '',
    'User prompt:',
    userPrompt.trim()
  ].filter((line) => line !== undefined).join('\n')
}
