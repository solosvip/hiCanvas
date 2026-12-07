import { createConnectionContext, getShapePageBounds } from '../../renderer/geometry.js'
import { pageFor } from '../media-target.js'
import { getSlidesPages, isSlidesContainer } from '../slides-layout.js'
import { aiFramePreset } from './creation-presets.js'
import { editError } from '../words.js'

// How far below the set the new one is put, and below each place it would meet a shape.
const MARGIN = 80
const TRIES = 60
// Inclusive: a shape that only touches the place is in the way, as the old one's.
const meets = (a, b) => a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y

// 按标注修改 on a slide set (#443 part 5b) asks the Agent for a revised set, into a new empty one the
// board gets first, as the old one's on 2026-12-06: on the set's page, at its left edge, MARGIN below
// it, at least as big as a new set; while that place meets a shape on the page (the set aside), MARGIN
// below it again, at most TRIES times. It says which set it revises. `id` is the new set's; its name
// is in the 界面语言 `language`.
export function revisedSlidesCommand(snapshot, sourceId, id, language) {
  const records = snapshot.store, source = records[sourceId]
  if (!isSlidesContainer(source) || !getSlidesPages(source, Object.values(records)).length) throw editError('slides.selectOne', [], { code: 'interaction' })
  const pageId = pageFor(records, source), context = createConnectionContext(Object.values(records))
  const bounds = getShapePageBounds(snapshot, sourceId, context)
  if (!pageId || !bounds) throw editError('slides.whereUnknown', [], { code: 'interaction' })
  const preset = aiFramePreset('ai-slides', language)
  const w = Math.max(preset.w, Number(source.props.w) || preset.w), h = Math.max(preset.h, Number(source.props.h) || preset.h)
  const obstacles = Object.values(records).filter(record => record.typeName === 'shape' && record.parentId === pageId && record.id !== sourceId)
    .map(record => getShapePageBounds(snapshot, record.id, context)).filter(Boolean)
  const x = bounds.x
  let y = bounds.y + bounds.h + MARGIN
  for (let tries = 0; tries < TRIES && obstacles.some(box => meets({ x, y, w, h }, box)); tries++) y += h + MARGIN
  return {
    type: 'create_shape', id, shapeType: 'frame', parentId: pageId, x, y, props: { ...preset.props, w, h },
    meta: { ...preset.meta, cowartGeneratedFromAiSlidesAnnotation: true, cowartSourceAiSlidesShapeId: sourceId },
  }
}

// The new set put on the board through the session, once it is saved; `remove()` takes it away again
// (when the Agent was not asked after all).
export async function addRevisedSlides(session, sourceId, language) {
  const id = `shape:${globalThis.crypto.randomUUID()}`
  await session.commitCommands([revisedSlidesCommand(session.store.getStoreSnapshot('document'), sourceId, id, language)])
  return Object.freeze({ id, remove: () => session.commitCommands([{ type: 'delete', ids: [id] }]) })
}
