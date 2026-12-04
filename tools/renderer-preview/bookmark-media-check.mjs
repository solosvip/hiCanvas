import '../test-sandbox.mjs'
import { spawnElectron } from '../electron-launch.mjs'
import { access, mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { startInteractionPreview } from './service.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url)), base = join(root, '.scratch/bookmark-media-smoke')
const executable = process.env.HICANVAS_TEST_ELECTRON
if (!executable) throw Error('先设置 HICANVAS_TEST_ELECTRON，复用现有 Electron。')
await access(executable, constants.X_OK); await mkdir(base, { recursive: true })
const output = await mkdtemp(join(base, 'run-')), result = join(output, 'result.json')
async function fingerprint() {
  const hash = createHash('sha256')
  const sources = ['package-lock.json', 'model/bookmark-media.js', 'model/bookmark-metadata.js', 'engine/bookmarks.js', 'engine/commands/bookmarks.js', 'engine/interaction/bookmark-jobs.js', 'engine/interaction/bookmarks.js', 'engine/interaction/index.js', 'server/bookmark-address.mjs', 'server/bookmark-connection.mjs', 'server/bookmark-request.mjs', 'server/bookmark-fetch.mjs', 'server/bookmark-head.mjs', 'server/bookmark-image.mjs', 'server/bookmark-routes.mjs', 'server/routes.mjs', 'server/conversations.mjs', 'server/image-upload.mjs', 'server/svg-sanitize.mjs', 'server/canvas-media.mjs', 'server/media-import-attempts.mjs', 'renderer/bookmark.js']
  for (const name of ['bookmark-media-client.js', 'image-decode.js', 'media-upload.js', 'media-upload-attempt.js', 'video-file.js']) {
    sources.push(`src/new-editor/${name}`)
  }
  for (const name of [
    'main.js', 'service.mjs', 'bookmarks-ui.js', 'bookmark-media-fixtures.mjs', 'bookmark-media-smoke.mjs',
    'bookmark-media-check.mjs', 'native-suites.mjs', 'native-suite-runner.mjs', 'electron.mjs',
  ]) sources.push(`tools/renderer-preview/${name}`)
  for (const path of sources) hash.update(path).update(await readFile(join(root, path)))
  return hash.digest('hex')
}
const sourceHash = await fingerprint(), stop = new AbortController()
let preview, child, childClosed, closing, report
const running = () => stop.signal.throwIfAborted()
async function cleanup() {
  if (!closing) closing = (async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM')
      if (!await Promise.race([childClosed.then(() => true), delay(1000).then(() => false)])) child.kill('SIGKILL')
    }
    await childClosed
    try { await preview?.close() }
    finally { for (const name of ['data', 'profile']) await rm(join(output, name), { recursive: true, force: true }) }
  })()
  return closing
}
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => {
  stop.abort(Error(`书签媒体检查收到${signal}，停止后续启动。`))
  if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
})
try {
  running()
  preview = await startInteractionPreview({ port: Number(process.env.HICANVAS_BOOKMARK_MEDIA_PORT || 43396), dataDir: join(output, 'data'), watch: false })
  running()
  const manifest = join(output, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, profile: join(output, 'profile'), output, result, sourceHash, bookmarkMediaOnly: true }))
  running()
  let childPid
  const code = await new Promise((yes, no) => {
    child = spawnElectron(executable, [resolve(root, 'tools/renderer-preview/electron.mjs'), manifest], { cwd: root })
    childPid = child.pid; childClosed = new Promise(resolve => child.once('close', resolve))
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL') }, 120000)
    child.once('error', error => { clearTimeout(timer); no(error) })
    child.once('close', exit => { clearTimeout(timer); timedOut ? no(Error('书签媒体原生检查超时。')) : yes(exit) })
  })
  running()
  if (code !== 0) throw Error(`书签媒体原生检查失败，见${result}。`)
  report = JSON.parse(await readFile(result, 'utf8'))
  const media = report.samples[0].bookmarkMedia
  assert.deepEqual(media.stages.map(stage => stage.label), ['initial-no-fetch', 'two-local-images-decode', 'undo-redo-preserves-files', 'independent-image-only', 'independent-icon-only', 'independent-ico', 'independent-disguised', 'independent-broken', 'independent-svg', 'refresh-failed-slot-preserves-old', 'confirmed-absence-clears-reference', 'cancel-no-document-write', 'url-change-and-single-undo', 'synthetic-paste-auto-media', 'synthetic-paste-two-undo-boundaries', 'complete'])
  assert.equal(media.nativePixelDecoding, true); assert.equal(media.syntheticTargetsOnly, true); assert.equal(media.liveWebsitesTested, false)
  assert.equal(media.audit.externalConnections, 0); assert.equal(media.audit.activeSockets, 0)
  assert.equal(media.mainProof.length, 1); assert.equal(media.systemClipboardCalls, 0); assert.deepEqual(media.browserProof.guardErrors, [])
  assert.deepEqual(report.errors, []); assert.deepEqual(report.blocked, [])
  assert.equal(report.pid, childPid); assert.equal(report.sourceHash, sourceHash)
  assert.equal(await fingerprint(), sourceHash, '原生检查期间源码发生变化。')
} finally { await cleanup() }
running()
console.log(JSON.stringify({ output, report }))
