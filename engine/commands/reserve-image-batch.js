import { pageFor } from '../media-target.js'
import { createShape } from './create-shape.js'
import { updateRecord } from './update.js'
import { editError, editWords } from '../words.js'

// Frames reserved through the local service (MCP) are named in 简体中文: it sends no interface
// language, and how they should be named waits for the user's choice (#547).
const holderName = editWords('zh-cn').frames['ai-image']

// Grid layout and holder reuse form one edit. Store validation/transaction
// rollback is shared with every other command, including partial failures.
export function reserveImageBatch(store, { jobId, items, args = {} }) {
  if (!Array.isArray(items) || !items.length || items.length > 64) throw editError('reserve.count')
  if (typeof jobId !== 'string' || !jobId
    || items.some(item => !item || typeof item.id !== 'string' || !item.id || typeof item.holderId !== 'string' || !item.holderId)) {
    throw editError('reserve.ids')
  }
  for (const item of items) {
    if (item.aspectRatio && (!/^\d{1,4}:\d{1,4}$/.test(item.aspectRatio) || item.aspectRatio.split(':').some(n => Number(n) <= 0))) {
      throw editError('reserve.ratio')
    }
  }
  const columns = args.columns ?? Math.min(4, Math.ceil(Math.sqrt(items.length)))
  if (!Number.isInteger(columns) || columns < 1 || columns > 16) throw editError('reserve.columns')
  const records = Object.fromEntries(store.allRecords().map(record => [record.id, record]))
  const anchor = args.anchorShapeId ? records[args.anchorShapeId] : null
  if (args.anchorShapeId && !anchor) throw editError('reserve.anchorGone', [], { code: 'conflict' })
  const pageId = args.pageId || Object.values(records).find(record => record.typeName === 'page')?.id
  if (records[pageId]?.typeName !== 'page') throw editError('reserve.noPage')
  if (anchor && pageFor(records, anchor) !== pageId) throw editError('reserve.anchorElsewhere')
  const width = args.displayWidth ?? anchor?.props.w ?? 512
  const height = args.displayHeight ?? anchor?.props.h ?? 512
  const gap = args.gap ?? 40
  if (![width, height].every(n => Number.isFinite(n) && n > 0 && n <= 8192) || !Number.isFinite(gap) || gap < 0) throw editError('reserve.size')
  const heights = items.map(item => { const ratio = item.aspectRatio?.split(':').map(Number); return ratio ? width * ratio[1] / ratio[0] : height })
  const rowHeight = Math.max(height, ...heights)
  const startX = args.x ?? (anchor ? anchor.x + (anchor.meta?.cowartAiImageHolder ? 0 : anchor.props.w + gap) : Object.values(records).filter(record => record.typeName === 'shape' && record.parentId === pageId).reduce((x, record) => Math.max(x, record.x + (record.props?.w || 0) + gap), 0))
  const startY = args.y ?? anchor?.y ?? 0
  const holderIds = []
  for (const [i, item] of items.entries()) {
    const holderId = i === 0 && anchor?.meta?.cowartAiImageHolder && !item.anchorShapeId ? anchor.id : item.holderId
    const status = { jobId, itemId: item.id, status: 'queued' }
    const existing = store.get(holderId)
    if (existing) {
      if (!existing.meta?.cowartAiImageHolder || existing.type !== 'frame') throw editError('reserve.onlyHolders')
      const currentRecords = Object.fromEntries(store.allRecords().map(record => [record.id, record]))
      if (pageFor(currentRecords, existing) !== pageId) throw editError('reserve.holderElsewhere')
      if (['queued', 'running'].includes(existing.meta.hicanvasGeneration?.status)) throw editError('reserve.generating', [], { code: 'conflict' })
      updateRecord(store, { id: holderId, changes: { meta: { hicanvasGeneration: status } } })
    } else {
      createShape(store, {
        id: holderId, shapeType: 'frame', parentId: anchor?.parentId || pageId,
        x: startX + (i % columns) * (width + gap), y: startY + Math.floor(i / columns) * (rowHeight + gap),
        props: { w: width, h: heights[i], name: holderName, color: 'blue' },
        meta: { cowartAiImageHolder: true, hicanvasGeneration: status },
      })
    }
    holderIds.push(holderId)
  }
  return { holderIds }
}
