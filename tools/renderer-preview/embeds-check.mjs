import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { startInteractionPreview } from './service.mjs'
import { runWebKitSuite } from './webkit-suite.mjs'

// In WebKit (#622, #717): the shared suite's embeds walk, in a Node process of its own (webkit-suite.mjs).
const root = fileURLToPath(new URL('../../', import.meta.url)), base = join(root, '.scratch/embeds-smoke')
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
  assert.equal(report.samples[0].embeds.stages.length, 18, '原创建/转换/粘贴阶段没有完整执行。')
  assert.equal(report.samples[0].embeds.stages.at(-1).label, 'complete')
  assert.equal(report.samples[0].embeds.interaction.stages.length, 23, '嵌入互动原生阶段没有完整执行。')
  assert.equal(report.samples[0].embeds.interaction.stages.at(-1).label, 'undo-delete-mounts-passive-frame')
  assert.equal(report.samples[0].embeds.bookmarks.stages.length, 17, '书签信息原生阶段没有完整执行。')
  assert.equal(report.samples[0].embeds.bookmarks.stages.at(-1).label, 'paste-two-undo-boundaries')

  const gist = report.samples[0].embeds.gist
  assert.equal(gist.stages.length, 24, 'Gist原生阶段没有完整执行。')
  assert.equal(gist.stages[0].label, 'independent-window-clipboard-boundary')
  assert.equal(gist.stages.at(-1).label, 'unmount-revokes-all')
  assert.equal(gist.parentApiAccepted, 0); assert.equal(gist.syntheticResponsesOnly, true)
  assert.equal(gist.onlineCompatibility, 'unknown'); assert.deepEqual(gist.unexpected, [])
  assert.equal(typeof gist.nativeInputVerified, 'boolean')
  assert.equal(gist.manualTypingRequired, !gist.nativeInputVerified)
  const input = gist.stages.find(row => row.label === 'native-input-in-child').evidence
  assert.equal(input.parentFocus, 'IFRAME'); assert.equal(input.childFocus, 'INPUT')
  if (!gist.nativeInputVerified) assert.deepEqual(gist.stages.find(row => row.label === 'child-shortcuts-do-not-edit-canvas').evidence.keys.map(row => row[0]), ['Delete', 'Z', 'H'])
  assert.equal(gist.nodeDenied.length, 1)
  assert.ok(gist.fixtures.fulfilled.length > 0 && gist.fixtures.fulfilled.every(row => /^[a-f0-9]{64}$/.test(row.sha256)))
  assert.ok(gist.completions.some(row => row.url.includes('second-gate-') && row.status === 403))
  assert.equal(report.pid, childPid); assert.equal(report.fingerprint, fingerprint)
  assert.equal(await sourceFingerprint(), fingerprint, '原生检查期间源码发生变化。')
} finally { await cleanup() }
// Cleanup also awaits I/O. A cancellation received after child close must not
// print a successful receipt or leave this entry with a successful exit code.
assertRunning()
console.log(JSON.stringify(report))
