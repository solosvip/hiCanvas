// 基于 Cowart 38bdafeff47374ddbc11b12bddbc4f1f4cf14587 的 App.jsx 按职责拆分；MIT，© 2026 Twox。
import {
  AI_IMAGE_GENERATION_PANEL_OFFSET, AI_IMAGE_GENERATION_PANEL_MIN_W, AI_IMAGE_GENERATION_PANEL_MAX_W, AI_IMAGE_GENERATION_PANEL_VIEWPORT_MARGIN,
  AI_IMAGE_GENERATION_PANEL_ESTIMATED_H, AI_IMAGE_GENERATION_PROMPT_PREFIX,
} from './configuration.jsx'
import {
  aiImageReferenceLines, buildAiDraftGenerationPrompt, buildAiFilmGenerationPrompt as buildSharedFilmPrompt, buildAiSlidesGenerationPrompt,
  formatAiImageGenerationTarget,
} from '../agent-prompts.js'
function clampNumber(value, min, max) {
  return Math.min(Math.max(value, min), max)
}
function getAiImageGenerationPanelLayout(editor, shapeId, panelHeight = AI_IMAGE_GENERATION_PANEL_ESTIMATED_H) {
  const bounds = editor.getShapePageBounds(shapeId)
  if (!bounds) return null
  const containerBounds = editor.getContainer().getBoundingClientRect()
  const viewportWidth = containerBounds.width || window.innerWidth || 0
  const viewportHeight = containerBounds.height || window.innerHeight || 0
  if (!viewportWidth || !viewportHeight) return null
  const bottomLeft = editor.pageToViewport({ x: bounds.x, y: bounds.y + bounds.h })
  const bottomRight = editor.pageToViewport({ x: bounds.x + bounds.w, y: bounds.y + bounds.h })
  const screenWidth = Math.abs(bottomRight.x - bottomLeft.x)
  const panelWidth = Math.min(
    AI_IMAGE_GENERATION_PANEL_MAX_W,
    Math.max(AI_IMAGE_GENERATION_PANEL_MIN_W, screenWidth * 2.6)
  )
  const panelLeft = clampNumber(
    bottomLeft.x + screenWidth / 2 - panelWidth / 2,
    AI_IMAGE_GENERATION_PANEL_VIEWPORT_MARGIN,
    Math.max(AI_IMAGE_GENERATION_PANEL_VIEWPORT_MARGIN, viewportWidth - panelWidth - AI_IMAGE_GENERATION_PANEL_VIEWPORT_MARGIN)
  )
  // The taller film panel must clear the fixed bottom tool palette.
  const bottomMargin = 88
  const preferredTop = bottomLeft.y + AI_IMAGE_GENERATION_PANEL_OFFSET
  const panelTop = clampNumber(
    preferredTop,
    AI_IMAGE_GENERATION_PANEL_VIEWPORT_MARGIN,
    Math.max(AI_IMAGE_GENERATION_PANEL_VIEWPORT_MARGIN, viewportHeight - panelHeight - bottomMargin)
  )
  return {
    left: panelLeft,
    top: panelTop,
    width: panelWidth
  }
}
function buildAiImageGenerationPrompt({ holderShape, userPrompt, references, referenceAttached }) {
  const { targetWidth, targetHeight, ratio, ratioLabel } = formatAiImageGenerationTarget(holderShape)
  const referenceLines = aiImageReferenceLines({ references, referenceAttached })
  return [
    AI_IMAGE_GENERATION_PROMPT_PREFIX,
    '',
    `Cowart AI image holder shape: ${holderShape.id}`,
    `Target canvas slot: ${targetWidth} x ${targetHeight} canvas units.`,
    `Target aspect ratio: ${ratioLabel} (${ratio.toFixed(3)} width/height).`,
    'Compose the final bitmap for this slot without cropping or stretching.',
    ...referenceLines,
    '',
    'Prompt:',
    userPrompt.trim()
  ].join('\n')
}
function buildAiFilmGenerationPrompt(options) {
  return buildSharedFilmPrompt({ ...options, canvasContext: window.openai?.toolOutput || {} })
}
function clipboardImageFiles(event) {
  const clipboardData = event.clipboardData
  if (!clipboardData) return []
  const itemFiles = Array.from(clipboardData.items || [])
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter(Boolean)
  if (itemFiles.length) return itemFiles
  return Array.from(clipboardData.files || []).filter((file) => file.type.startsWith('image/'))
}
function stopEditorOverlayEvent(event) {
  event.stopPropagation()
}
function handleGenerationPromptKeyDown(event, submit) {
  stopEditorOverlayEvent(event)
  if (
    event.key !== 'Enter' || event.shiftKey || event.altKey ||
    event.isComposing || event.nativeEvent?.isComposing ||
    event.keyCode === 229 || event.nativeEvent?.keyCode === 229
  ) return
  event.preventDefault()
  if (!event.repeat) submit(event)
}
export { clampNumber, formatAiImageGenerationTarget, getAiImageGenerationPanelLayout, aiImageReferenceLines, buildAiImageGenerationPrompt, buildAiDraftGenerationPrompt, buildAiFilmGenerationPrompt, buildAiSlidesGenerationPrompt, clipboardImageFiles, stopEditorOverlayEvent, handleGenerationPromptKeyDown }
