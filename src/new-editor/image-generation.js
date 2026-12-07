import { getShapePageBounds } from '../../renderer/geometry.js'
import {
  buildAiDraftGenerationPrompt, buildAiFilmGenerationPrompt, buildAiSlidesGenerationPrompt, buildImageModelPrompt, dataUrlToImageContent,
} from '../agent-prompts.js'
import { appError } from '../app-language.js'
import { filmAnalyticsContext } from '../filmAnalytics.js'
import { bytesDataUrl } from './data-url.js'
import { boardSaved } from './board-saved.js'

// What the panel under an AI frame sends with (#447), as the old app sends it without an Agent's
// window bridge (src/editor/generationRequests.jsx and src/image-models/canvasImages.js; seen on a
// synthetic board, 2026-12-06).
// - `models`: the image models the local service keeps, which the panel's picker shows: `get()` what is
//   known ({ models: [{ id, name }], activeModelId, loading, error }, the same object until it changes),
//   `subscribe(listener)`, `refresh()` (read again, quietly: a frame chosen reads them so) and
//   `select(id)`, which makes one the model every panel sends with.
// - `submitImage({ id, prompt, references })`: once the board is saved, asks the local service for a
//   picture in the frame, the prompt with the frame's proportion written after it (or, with nothing
//   written, a request to work from the pictures), the reference pictures (files) as data addresses,
//   the frame's size on the board as the picture's. Refused or failed, it rejects with the reason.
// - `submitDraft({ id, prompt, references })`: once the board is saved, keeps each reference picture with
//   the board (where it is kept goes in the prompt; one the local service cannot keep goes only with the
//   message) and asks the Agent for a web page in the AI web page frame, or a film in the AI film frame
//   (with its style and length), with the old one's prompt and the pictures (#447 part 2;
//   src/editor/generationRequests.jsx, as the old app sends it without an Agent's window bridge). The old
//   panel unmutes a muted film frame as soon as it is chosen, so its film always starts with sound; this
//   one leaves the board as it is when a frame is chosen and asks for the same film.
// - `submitSlides({ id, prompt, references, pageCount })`: the same for an empty AI slide set, asking the
//   Agent for that many pages in it (#447 part 3).
// The old one's size for a frame it cannot measure.
const sizeless = 512

export function createImageGeneration({ session, channel, pageId, requestId = () => crypto.randomUUID() }) {
  // `error`: why they could not be read, said by the interface in the 界面语言 (app-language.js, describe).
  let known = Object.freeze({ models: [], activeModelId: null, loading: true, error: null })
  const listeners = new Set()
  const tell = next => {
    known = Object.freeze(next)
    for (const listener of listeners) listener()
  }
  const shown = answer => ({
    models: answer.models.map(({ id, name }) => Object.freeze({ id, name })), activeModelId: answer.activeModelId, loading: false, error: null,
  })
  async function refresh() {
    try { tell(shown(await channel.imageModels())) } catch (error) { tell({ ...known, loading: false, error: error ?? null }) }
  }
  void refresh()
  const models = {
    get: () => known,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    refresh,
    async select(id) { tell(shown(await channel.selectImageModel(id))) },
  }
  async function submitImage({ id, prompt, references = [] }) {
    const pictures = await Promise.all(references.map(async file => bytesDataUrl(file.type, new Uint8Array(await file.arrayBuffer()))))
    await boardSaved(session, 'notSavedNoImage')
    const { revision, snapshot } = await channel.read()
    const frame = snapshot.store[id]
    if (!frame) throw appError('targetGoneNoImage')
    const bounds = getShapePageBounds(snapshot, id)
    const w = Math.round(bounds?.w || sizeless), h = Math.round(bounds?.h || sizeless)
    const words = buildImageModelPrompt({ userPrompt: prompt, width: frame.props.w, height: frame.props.h })
    return channel.submitImageJob({
      expectedRevision: revision, modelId: known.activeModelId, pageId, anchorShapeId: id, displayWidth: w, displayHeight: h,
      requests: [{ prompt: words, references: pictures, aspectRatio: `${w}:${h}` }],
    })
  }
  // Each reference picture kept with the board, named as the old one names it when it has no name of its
  // own; one the local service cannot keep goes only with the message.
  async function keep(id, references, name) {
    const kept = []
    for (const [index, file] of references.entries()) {
      const dataUrl = bytesDataUrl(file.type, new Uint8Array(await file.arrayBuffer()))
      const body = { holderShapeId: id, fileName: file.name || `${name}-reference-${index + 1}.png`, dataUrl, mimeType: file.type || undefined }
      kept.push({ file, dataUrl, savedReference: await channel.saveReference(body).catch(() => null) })
    }
    return kept
  }
  // The request to the Agent: its words, then the pictures, each marked as the old one marks them
  // (`mark(n)`, the n-th's own marks).
  const ask = (text, kept, mark, context) => channel.askAgent({
    prompt: text, clientRequestId: requestId(), context,
    content: [{ type: 'text', text }, ...kept.map(({ file, dataUrl, savedReference }, index) => dataUrlToImageContent(dataUrl, {
      ...mark(index + 1), cowartReferenceFileName: file.name || null, cowartReferenceAssetPath: savedReference?.assetPath || null,
    }))],
  })
  async function frameFor(id, unsaved) {
    await boardSaved(session, unsaved)
    const shape = session.store.get(id)
    if (!shape) throw appError('targetGoneNoRequest')
    return shape
  }
  async function submitDraft({ id, prompt, references = [] }) {
    const shape = await frameFor(id, 'notSavedNoRequest')
    const film = shape.meta?.cowartAiFilmHolder === true
    const holderShape = film ? { ...shape, meta: { ...shape.meta, cowartFilmMuted: false } } : shape
    const kept = await keep(id, references, 'draft')
    const build = film ? buildAiFilmGenerationPrompt : buildAiDraftGenerationPrompt
    const text = build({ holderShape, userPrompt: prompt, references: kept, referenceAttached: kept.length > 0 })
    const mark = n => ({ cowartAiDraftReference: true, cowartAiDraftReferenceIndex: n, cowartAiDraftHolderShapeId: id })
    return ask(text, kept, mark, {
      targetShapeId: id, promptType: film ? 'ai_film' : 'ai_html', aiType: film ? 'film' : 'html', hasReference: kept.length > 0,
      ...(film && filmAnalyticsContext(holderShape)),
    })
  }
  async function submitSlides({ id, prompt, references = [], pageCount }) {
    const slidesShape = await frameFor(id, 'slidesNotSaved')
    const kept = await keep(id, references, 'slides')
    const text = buildAiSlidesGenerationPrompt({ slidesShape, pageCount, userPrompt: prompt, references: kept, referenceAttached: kept.length > 0 })
    const mark = n => ({ cowartAiSlidesReference: true, cowartAiSlidesReferenceIndex: n, cowartAiSlidesShapeId: id })
    return ask(text, kept, mark, { promptType: 'ai_slides', targetShapeId: id, aiType: 'slides', hasReference: kept.length > 0, pageCount })
  }
  return { models, submitImage, submitDraft, submitSlides }
}

// The settings (src/image-models/ModelContext.jsx) read the same models their own way. When what they
// hold changes (a model added, edited, removed, or another made the one sent with), the panel's list is
// read again, as the old one's shares theirs (#446): give each of their readings
// ({ models, activeModelId, loading }) to what this returns. The first, and one while loading, only
// set where it starts.
export function followSettingsModels(refresh) {
  let seen = null
  return ({ models, activeModelId, loading }) => {
    if (loading) return
    const now = JSON.stringify([models, activeModelId ?? null])
    if (seen !== null && seen !== now) void refresh()
    seen = now
  }
}
