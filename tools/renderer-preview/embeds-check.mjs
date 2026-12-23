import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { partFolder } from './native-part.mjs'
import { startInteractionPreview } from './service.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// In WebKit (#622, #717): the shared suite's embeds walk, in a Node process of its own (webkit-suite.mjs).
const root = fileURLToPath(new URL('../../', import.meta.url)), base = partFolder(join(root, '.scratch/embeds-smoke'))
await mkdir(base, { recursive: true })
const output = await mkdtemp(join(base, 'run-')), result = join(output, 'result.json')
async function sourceFingerprint() {
  const hash = createHash('sha256')
  for (const path of [
    'model/http-url.js', 'model/embed-services.js', 'model/bookmark-metadata.js', 'engine/embeds.js', 'engine/bookmarks.js',
    'engine/commands/embeds.js', 'engine/commands/bookmarks.js', 'engine/interaction/embeds.js', 'engine/interaction/bookmarks.js',
    'engine/interaction/bookmark-jobs.js', 'engine/interaction/clipboard.js', 'engine/interaction/index.js', 'renderer/embed-content.js',
    'renderer/embed.js', 'renderer/bookmark.js', 'renderer/mount.js', 'tools/renderer-preview/main.js', 'src/new-editor/input.js',
    'tools/renderer-preview/embeds-fixture.js', 'tools/renderer-preview/fake-embed.html', 'src/new-editor/clipboard.js',
    'src/new-editor/clipboard-external.js', 'src/new-editor/clipboard-url.js', 'tools/renderer-preview/embeds-ui.js',
    'tools/renderer-preview/embeds-smoke.mjs', 'tools/renderer-preview/embeds-interaction-smoke.mjs',
    'tools/renderer-preview/bookmark-metadata-client.js', 'tools/renderer-preview/bookmark-metadata-fixture.js',
    'tools/renderer-preview/bookmarks-ui.js', 'tools/renderer-preview/bookmark-metadata-smoke.mjs', 'tools/renderer-preview/embeds-check.mjs',
    'tools/renderer-preview/embeds-page.mjs', 'tools/renderer-preview/webkit-suite.mjs', 'tools/webkit-page.mjs',
    'tools/renderer-preview/native-suites.mjs', 'tools/renderer-preview/native-suite-runner.mjs',
    'model/gist.js', 'renderer/content-host.js', 'content-channel/content-policy.js', 'server/content-gist.mjs', 'server/content-host.mjs',
    'server/content-routes.mjs', 'tools/renderer-preview/gist-fixtures.mjs', 'tools/renderer-preview/gist-security-smoke.mjs'
  ]) hash.update(path).update(await readFile(join(root, path)))
  for (const path of ['model/bookmark-media.js', 'src/new-editor/bookmark-media-client.js', 'src/new-editor/image-decode.js']) {
    hash.update(path).update(await readFile(join(root, path)))
  }
  return hash.digest('hex')
}
// The walks there are: how many records each that ran leaves, and its last.
const whole = {
  interaction: [23, 'undo-delete-mounts-passive-frame'], gist: [24, 'unmount-revokes-all'], dialog: [4, 'converted-embed'],
  bookmarks: [17, 'paste-two-undo-boundaries'], pastes: [14, 'complete'],
}
function gistKept(gist) {
  assert.equal(gist.stages[0].label, 'independent-window-clipboard-boundary')
  assert.equal(gist.parentApiAccepted, 0); assert.equal(gist.syntheticResponsesOnly, true)
  assert.equal(gist.onlineCompatibility, 'unknown'); assert.deepEqual(gist.unexpected, [])
  assert.equal(typeof gist.nativeInputVerified, 'boolean')
  assert.equal(gist.manualTypingRequired, !gist.nativeInputVerified)
  const evidence = label => gist.stages.find(row => row.label === label).evidence, input = evidence('native-input-in-child')
  assert.equal(input.parentFocus, 'IFRAME'); assert.equal(input.childFocus, 'INPUT')
  if (!gist.nativeInputVerified) assert.deepEqual(evidence('child-shortcuts-do-not-edit-canvas').keys.map(row => row[0]), ['Delete', 'Z', 'H'])
  assert.equal(gist.nodeDenied.length, 1)
  assert.ok(gist.fixtures.fulfilled.length > 0 && gist.fixtures.fulfilled.every(row => /^[a-f0-9]{64}$/.test(row.sha256)))
  assert.ok(gist.completions.some(row => row.url.includes('second-gate-') && row.status === 403))
}
const fingerprint = await sourceFingerprint(), stop = new AbortController()
let preview, closing, report
const assertRunning = () => stop.signal.throwIfAborted()
// The WebKit process stops itself with this one (webkit-process.mjs); the host closes once it has.
async function cleanup() {
  closing ??= (async () => {
    try { await preview?.close() }
    finally { await rm(join(output, 'data'), { recursive: true, force: true }) }
  })()
  return closing
}
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => stop.abort(new Error(`网址嵌入检查收到 ${signal}，停止后续启动。`)))
try {
  assertRunning()
  preview = await startInteractionPreview({ port: Number(process.env.HICANVAS_EMBED_PORT || 43396), dataDir: join(output, 'data'), watch: false })
  assertRunning()
  const manifest = join(output, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result, fingerprint, embedsOnly: true }))
  assertRunning()
  let childPid
  const code = await runWebKitSuite(manifest, { timeout: 180000, late: '网址嵌入原生检查超时。', started: pid => { childPid = pid } })
  assertRunning()
  if (code !== 0) throw new Error(`网址嵌入原生检查失败，见 ${result}。`)
  report = JSON.parse(await readFile(result, 'utf8'))
  const { walks } = report.samples[0].embeds
  assert.equal(report.stages.asked, Object.keys(whole).length)
  assert.equal(Object.keys(walks).length, report.stages.ran)
  for (const [name, walk] of Object.entries(walks)) {
    assert.deepEqual([walk.stages.length, walk.stages.at(-1).label], whole[name], `网址嵌入的 ${name} 没有走完。`)
  }
  if (walks.gist) gistKept(walks.gist)
  assert.equal(report.pid, childPid); assert.equal(report.fingerprint, fingerprint)
  assert.equal(await sourceFingerprint(), fingerprint, '原生检查期间源码发生变化。')
} finally { await cleanup() }
// Cleanup also awaits I/O. A cancellation received after child close must not
// print a successful receipt or leave this entry with a successful exit code.
assertRunning()
console.log(JSON.stringify(report))
