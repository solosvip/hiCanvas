// Whether the files a board points at can be had from the service that serves it (#583): every
// picture, video, bookmark picture and generated page asked for the way the editor asks, and for a
// page also the files it names itself next to it. Internet addresses are counted, never fetched.
import { contentReferences } from '../../server/content-references.mjs'
import { boardReferences } from './inspect.mjs'

const headers = { 'x-hicanvas-client': '1' }

async function reachable(base, path, fetcher) {
  try {
    const response = await fetcher(`${base}${path}`, { method: 'HEAD', headers })
    return response.ok
  } catch { return false }
}

// The files a page names next to it (not on the internet, not inside it), as paths on `base`.
async function pageFiles(base, path, fetcher) {
  let text
  try {
    const response = await fetcher(`${base}${path}`, { headers })
    if (!response.ok) return []
    text = await response.text()
  } catch { return [] }
  const page = new URL(path, base), found = []
  for (const value of contentReferences(text)) {
    if (typeof value !== 'string' || !value || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value)) continue
    const target = new URL(value, page)
    if (target.origin === page.origin) found.push(target.pathname)
  }
  return found
}

// { local, inline, external, other, missing: [{ kind, recordId }], dangling: [{ recordId }] }.
export async function checkBoardFiles(base, boardId, snapshot, fetcher = fetch) {
  const { references, dangling } = boardReferences(snapshot, boardId)
  const result = { local: 0, inline: 0, external: 0, other: 0, missing: [], dangling }
  for (const reference of references) {
    if (reference.where !== 'local') { result[reference.where]++; continue }
    result.local++
    if (!(await reachable(base, reference.path, fetcher))) { result.missing.push({ kind: reference.kind, recordId: reference.recordId }); continue }
    if (reference.kind !== 'page' && reference.kind !== 'film') continue
    for (const path of await pageFiles(base, reference.path, fetcher)) {
      result.local++
      if (!(await reachable(base, path, fetcher))) result.missing.push({ kind: `${reference.kind}-file`, recordId: reference.recordId })
    }
  }
  return result
}
