import { editError } from '../words.js'

export const MAX_CLIPBOARD_FILES = 256
export const MAX_CLIPBOARD_FILE_BYTES = 20 * 1024 * 1024
export const MAX_CLIPBOARD_RESOURCE_BYTES = 24 * 1024 * 1024

// The files of a copy: each whole (`data`) or, when they are too much for the clipboard, by what it is (`size`,
// `sha256`), for the service to take it from the board it is on (#873). `missing`: the addresses in the copy at which
// there was nothing already when it was made, which tells them from a file the copy has lost since.
export function validateClipboardResources(resources, missing = []) {
  if (!Array.isArray(missing)) throw editError('clipboard.badLists')
  if (resources.length > MAX_CLIPBOARD_FILES || missing.length > MAX_CLIPBOARD_FILES) throw editError('clipboard.tooManyFiles')
  const urls = new Set()
  const add = url => {
    const path = typeof url === 'string' && /^\/(?!\/)[^?#\0\r\n]*$/.test(url)
    if (!path || urls.has(url)) throw editError('clipboard.badFileRef')
    urls.add(url)
  }
  let total = 0
  for (const url of missing) add(url)
  for (const resource of resources) {
    add(resource?.url)
    if (typeof resource.mimeType !== 'string' || !/^[a-z]+\/[a-z0-9.+-]+(?:;\s*charset=[a-z0-9-]+)?$/i.test(resource.mimeType)) {
      throw editError('clipboard.badFileType')
    }
    const { data, size, sha256 } = resource
    if (data === undefined && Number.isSafeInteger(size) && size >= 0 && /^[\da-f]{64}$/.test(sha256)) continue
    if (typeof data !== 'string' || data.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) throw editError('clipboard.badFileBytes')
    const bytes = data.length / 4 * 3 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0)
    total += bytes
    if (bytes > MAX_CLIPBOARD_FILE_BYTES || total > MAX_CLIPBOARD_RESOURCE_BYTES) throw editError('clipboard.filesTooLarge')
  }
}
