import { Store } from '@tldraw/store'
import { createTLSchema } from '@tldraw/tlschema'
export { getEmbedService, getEmbedServiceConstraints, resolveEmbedUrl, isEmbedServiceAvailable, EMBED_SERVICES } from './embed-services.js'
export { normalizeGistId, parseGistUrl } from './gist.js'
export { normalizeHttpUrl, MAX_HTTP_URL_BYTES } from './http-url.js'
export { normalizeTextLink, textLinkFromInput } from './text-link.js'
export { cleanBookmarkText, normalizeBookmarkMetadata } from './bookmark-metadata.js'
export { normalizeBookmarkMedia } from './bookmark-media.js'
export { PICTURE_ADDRESS } from './picture-address.js'

// 界面与服务端共用的快照入口；只依赖 MIT 数据层，保留旧格式和校验行为。
// 记录结构建一次要排一遍全部迁移，里面不放任何画板的数据：全进程共用一份，第一次建仓库时才建（#918）。
let schema
export function createCanvasStore() {
  return new Store({ schema: schema ??= createTLSchema(), props: { defaultName: '' } })
}

export function createCanvasSnapshot(snapshot) {
  const store = createCanvasStore()
  if (snapshot) store.loadStoreSnapshot(snapshot)
  store.ensureStoreIsUsable()
  // Store records are frozen in development; consumers receive plain data that
  // they can edit without mutating the Store or retaining its internal objects.
  return structuredClone(store.getStoreSnapshot())
}

export function isCanvasSnapshot(value) {
  return value && typeof value === 'object' && value.store && value.schema
}

function firstErrorLine(error) {
  return error instanceof Error ? error.message.split('\n')[0] : String(error).split('\n')[0]
}

export function describeSkippedRecord(record, reason) {
  return {
    id: typeof record?.id === 'string' ? record.id : '(missing id)',
    typeName: typeof record?.typeName === 'string' ? record.typeName : '(missing typeName)',
    type: typeof record?.type === 'string' ? record.type : null,
    reason: firstErrorLine(reason)
  }
}

function getRecordDependencies(record) {
  const dependencies = []
  if (record?.typeName === 'shape') {
    if (typeof record.parentId === 'string') dependencies.push(record.parentId)
    if (record.type === 'image' && typeof record.props?.assetId === 'string') {
      dependencies.push(record.props.assetId)
    }
  }
  if (record?.typeName === 'binding') {
    const fromId = record.fromId ?? record.props?.fromId
    const toId = record.toId ?? record.props?.toId
    if (typeof fromId === 'string') dependencies.push(fromId)
    if (typeof toId === 'string') dependencies.push(toId)
  }
  return dependencies
}

function pruneRecordsWithMissingDependencies(store, skippedRecords) {
  const prunedStore = { ...store }
  let changed = true

  while (changed) {
    changed = false
    for (const record of Object.values(prunedStore)) {
      const missingDependency = getRecordDependencies(record).find((id) => !prunedStore[id])
      if (!missingDependency) continue

      delete prunedStore[record.id]
      skippedRecords.push(
        describeSkippedRecord(record, `Missing dependent record: ${missingDependency}`)
      )
      changed = true
    }
  }

  return prunedStore
}

function normalizeImageShapeRecord(record) {
  if (record?.typeName !== 'shape' || record.type !== 'image' || !record.props) {
    return record
  }

  const props = { ...record.props }
  props.url ??= ''
  props.crop ??= null
  props.flipX ??= false
  props.flipY ??= false
  props.altText ??= ''

  return {
    ...record,
    props
  }
}

export function sanitizeCanvasSnapshot(snapshot) {
  if (!isCanvasSnapshot(snapshot)) {
    return { snapshot: null, skippedRecords: [] }
  }

  const validationStore = createCanvasStore()
  const skippedRecords = []
  let migratedSnapshot

  try {
    migratedSnapshot = validationStore.migrateSnapshot(snapshot)
  } catch (error) {
    return {
      snapshot: null,
      skippedRecords: [
        {
          id: '(snapshot)',
          typeName: 'snapshot',
          type: null,
          reason: firstErrorLine(error)
        }
      ]
    }
  }

  const validStore = {}
  for (const record of Object.values(migratedSnapshot.store)) {
    const normalizedRecord = normalizeImageShapeRecord(record)
    try {
      validationStore.put([normalizedRecord], 'initialize')
      validStore[normalizedRecord.id] = validationStore.get(normalizedRecord.id)
    } catch (error) {
      skippedRecords.push(describeSkippedRecord(normalizedRecord, error))
    }
  }

  return {
    snapshot: structuredClone({
      schema: migratedSnapshot.schema,
      store: pruneRecordsWithMissingDependencies(validStore, skippedRecords)
    }),
    skippedRecords
  }
}
