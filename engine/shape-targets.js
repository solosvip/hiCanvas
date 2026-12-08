import { editError } from './words.js'

// 命令使用显式 ID 列表；去重后同一形状只处理一次，不读取交互选择状态。
export function getTargetShapes(store, ids) {
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string')) throw editError('shape.ids')
  return [...new Set(ids)].map(id => {
    const record = store.get(id)
    if (record?.typeName !== 'shape') throw editError('shape.notFound', [id])
    return record
  })
}
