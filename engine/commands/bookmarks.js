import { bookmarkPlan } from '../bookmarks.js'
import { editError } from '../words.js'

// No network side effects: a shared resource is copied and rebound atomically.
export function setBookmark(store, command) {
  const plan = bookmarkPlan(store, command)
  if (!plan) return { shapeId: command.id, changed: false }
  const { shape, asset, props, url, height } = plan
  const shared = store.allRecords().some(record => record.typeName === 'shape' && record.id !== shape.id && record.props.assetId === asset.id)
  const assetId = shared ? `asset:${globalThis.crypto.randomUUID()}` : asset.id
  if (shared && store.has(assetId)) throw editError('bookmark.idClash')
  store.put([{ ...asset, id: assetId, props }])
  if (shared || url !== shape.props.url || height !== shape.props.h) {
    store.put([{ ...shape, props: { ...shape.props, url, assetId, h: height } }])
  }
  return { shapeId: shape.id, assetId, changed: true }
}
