import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { contentScript, ownScript } from './renderer-preview/page-scripts.mjs'

// Which of the project's scripts the page loaded, for choosing checks by the change (#322): WebKit
// cannot say which lines ran, so each counts as run as a whole, as the recorder of Electron's
// pages does with one it could not take (tools/native-coverage.mjs readCoverage). Written once its
// context closes, however that comes: its own close or the whole browser's, which closes each
// context before it is done; a check that closed only the browser left none.
let pages = 0
export function pageRecord(folder, context) {
  if (!folder) return
  const id = `${process.pid}w${Date.now()}n${++pages}`, loaded = new Set()
  let content = 0
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, `started-${id}`), `${process.argv[1]}\n`)
  context.on('response', response => {
    if (response.request().resourceType() !== 'script' || response.status() >= 400) return
    if (ownScript(response.url())) loaded.add(response.url())
    else if (contentScript(response.url())) content++
  })
  context.once('close', () => {
    const record = { scripts: [], lost: [...loaded], failures: [], content }
    writeFileSync(join(folder, `page-${id}-${Date.now()}.json`), JSON.stringify(record))
  })
}
