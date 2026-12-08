import { editError } from '../words.js'

export function updateRecord(store, { id, changes }) {
  const previous = store.get(id)
  if (!previous || !store.scopedTypes.document.has(previous.typeName)) throw editError('command.recordNotFound', [id])
  if (!changes || typeof changes !== 'object' || Array.isArray(changes) || ['id', 'typeName', 'type'].some(key => Object.hasOwn(changes, key))) {
    throw editError('command.updateIdType')
  }
  store.put([{ ...previous, ...changes, ...(changes.props && { props: { ...previous.props, ...changes.props } }), ...(changes.meta && { meta: { ...previous.meta, ...changes.meta } }) }])
}
