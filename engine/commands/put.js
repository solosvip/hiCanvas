import { editError } from '../words.js'

export function putRecord(store, { record }) {
  if (!record || typeof record.id !== 'string' || !store.scopedTypes.document.has(record.typeName)) throw editError('command.putRecord')
  store.put([record])
}
