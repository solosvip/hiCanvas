import { appError } from './app-language.js'

// Saves the board's records as a JSON file in Downloads before a version conflict's work is
// given up (#398), through the page's own download. Resolves to the records saved.
export async function backupCanvas(store, view = window) {
  const json = JSON.stringify(store.getStoreSnapshot(), null, 2)
  const backupStore = JSON.parse(json).store
  const body = view.document?.body
  if (!body) throw appError('backupNotSaved')
  const link = view.document.createElement('a')
  link.href = `data:application/json;charset=utf-8,${encodeURIComponent(json)}`
  link.download = `hicanvas-unsaved-${Date.now()}.json`
  body.append(link)
  link.click()
  link.remove()
  return backupStore
}
