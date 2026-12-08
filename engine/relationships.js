import { editError } from './words.js'

// schema 校验单条记录；这里验证一批命令完成后的跨记录关系。
export function validateRelationships(store, pageId) {
  const records = store.allRecords()
  const pages = records.filter(record => record.typeName === 'page')
  if (pages.length !== 1 || pages[0].id !== pageId) throw editError('board.pagesFixed')
  for (const record of records) {
    if (record.typeName === 'shape') {
      let parent = store.get(record.parentId)
      const visited = new Set([record.id])
      while (parent?.typeName === 'shape') {
        if (visited.has(parent.id)) throw editError('shape.loop')
        visited.add(parent.id)
        parent = store.get(parent.parentId)
      }
      if (parent?.typeName !== 'page') throw editError('board.needsParent')
      if (record.type === 'image' && record.props.assetId && !store.has(record.props.assetId)) throw editError('board.missingImageAsset')
    }
    if (record.typeName === 'binding' && (!store.has(record.fromId) || !store.has(record.toId))) throw editError('board.missingBindingShape')
  }
}
