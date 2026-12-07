import { saveFile } from './save-file.js'
import { appError } from '../app-language.js'

// 下载原图 (#443, F22): the picture's own file, read from where the board keeps it and handed to the
// browser to save (or the desktop app asks where), under the name it was put on the board with; if it
// cannot be read, its address opened in a window of its own instead. As the old app does.
export async function saveOriginal(document, { src, name }) {
  const view = document.defaultView
  let file
  try {
    const response = await view.fetch(src)
    if (!response.ok) throw appError('downloadFailed', [response.status])
    file = await response.blob()
  } catch {
    view.open(src, '_blank', 'noopener,noreferrer')
    return
  }
  await saveFile(document, file, name)
}
