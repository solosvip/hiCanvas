import { getShapePageBounds } from '../../renderer/geometry.js'
import { bytesDataUrl } from './data-url.js'
import { boardSaved } from './board-saved.js'

// What the panel under an AI image frame sends with (#447), as the old app sends it without an Agent's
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
// The old one's size for a frame it cannot measure.
const sizeless = 512

export function createImageGeneration({ session, channel, pageId }) {
  let known = Object.freeze({ models: [], activeModelId: null, loading: true, error: '' })
  const listeners = new Set()
  const tell = next => {
    known = Object.freeze(next)
    for (const listener of listeners) listener()
  }
  const shown = answer => ({
    models: answer.models.map(({ id, name }) => Object.freeze({ id, name })), activeModelId: answer.activeModelId, loading: false, error: '',
  })
  async function refresh() {
    try { tell(shown(await channel.imageModels())) } catch (error) { tell({ ...known, loading: false, error: error?.message || String(error) }) }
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
    await boardSaved(session, '画板尚未保存，未调用生图。')
    const { revision, snapshot } = await channel.read()
    const frame = snapshot.store[id]
    if (!frame) throw new Error('原目标已删除，未调用生图。')
    const bounds = getShapePageBounds(snapshot, id)
    const w = Math.round(bounds?.w || sizeless), h = Math.round(bounds?.h || sizeless)
    const words = `${prompt.trim() || '参考所提供的图片生成新图片。'}\n画面比例参考：${frame.props.w}:${frame.props.h}。`
    return channel.submitImageJob({
      expectedRevision: revision, modelId: known.activeModelId, pageId, anchorShapeId: id, displayWidth: w, displayHeight: h,
      requests: [{ prompt: words, references: pictures, aspectRatio: `${w}:${h}` }],
    })
  }
  return { models, submitImage }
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
