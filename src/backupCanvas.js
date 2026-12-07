import { downloadCowartFile } from './cowartClient.js'
import { appError } from './app-language.js'

// Saves the board's records as a JSON file in Downloads before a version conflict's work is
// given up, for the old app and the new editor alike (#398). Resolves to the records saved.
export async function backupCanvas(store) {
  const json = JSON.stringify(store.getStoreSnapshot(), null, 2)
  const backupStore = JSON.parse(json).store
  const downloaded = await downloadCowartFile({
    fileName: `hicanvas-unsaved-${Date.now()}.json`, mimeType: 'application/json',
    dataUrl: `data:application/json;charset=utf-8,${encodeURIComponent(json)}`
  })
  if (!downloaded?.ok) throw appError('backupNotSaved')
  return backupStore
}
