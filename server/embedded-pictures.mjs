import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

const embedded = /data:image\/[a-z\d.+-]+;base64,([a-z\d+/]+={0,2})/gi
const names = folder => readdir(folder).catch(() => [])

// The folders a page's pictures are in, each with what the address of a file there begins with: its own board's, then
// the first board's, which the addresses that name no board (/page-assets/…) are of.
async function* pictureFolders(workspace, id) {
  for (const board of new Set([id, 'legacy'])) {
    const canvasDir = await workspace.storageFor(board).then(storage => storage.canvasDir, () => null)
    if (!canvasDir) continue
    const start = board === 'legacy' ? '' : `/c/${board}`
    yield { folder: join(canvasDir, 'assets'), address: `${start}/assets/` }
    for (const page of await names(join(canvasDir, 'pages'))) {
      yield { folder: join(canvasDir, 'pages', page, 'assets'), address: `${start}/page-assets/${page}/` }
    }
  }
}

// Pages used to be shown with the boards' pictures written into them whole, and once a word was edited they were saved
// that way (#859). When such a page is saved again, each picture in it that is byte for byte a file of the board has its
// address back; any other stays as it is.
export async function unembedPictures(workspace, id, html) {
  const bySize = new Map(), addresses = new Map()
  for (const [text, base64] of typeof html === 'string' ? html.matchAll(embedded) : []) {
    const bytes = Buffer.from(base64, 'base64'), same = bySize.get(bytes.length) ?? new Map()
    bySize.set(bytes.length, same.set(text, bytes))
  }
  if (!bySize.size) return html
  for await (const { folder, address } of pictureFolders(workspace, id)) {
    for (const name of await names(folder)) {
      const path = join(folder, name), same = bySize.get(await stat(path).then(file => file.size, () => null))
      if (!same) continue
      const file = await readFile(path).catch(() => null)
      for (const [text, bytes] of same) if (!addresses.has(text) && file?.equals(bytes)) addresses.set(text, address + encodeURIComponent(name))
    }
  }
  return html.replace(embedded, text => addresses.get(text) ?? text)
}
