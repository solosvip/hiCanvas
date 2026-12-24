import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { partFolder } from './native-part.mjs'
import { startInteractionPreview } from './service.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// In WebKit (#622): the shared suite's walk, in a Node process of its own (webkit-suite.mjs).

const root = fileURLToPath(new URL('../../', import.meta.url)), base = partFolder(join(root, '.scratch/resource-conflicts-smoke'))
await mkdir(base, { recursive: true })
const output = await mkdtemp(join(base, 'run-')), result = join(output, 'result.json')
async function sourceFingerprint() {
  const hash = createHash('sha256')
  const files = ['engine/record-basis.js', 'engine/record-dependencies.js', 'engine/runtime/index.js', 'engine/index.js',
    'engine/interaction/clipboard.js', 'engine/interaction/media-import.js', 'server/conversations.mjs', 'server/routes.mjs',
    'server/canvas-media.mjs', 'server/clipboard-assets.mjs', 'server/media-import-attempts.mjs', 'server/asset-attempt-files.mjs', 'src/new-editor/input.js',
    'src/new-editor/clipboard.js', 'src/new-editor/media-upload.js', 'src/new-editor/media-upload-attempt.js', 'src/new-editor/video-file.js',
    ...['resource-conflicts-check.mjs', 'resource-conflicts-smoke.mjs', 'resource-conflicts-probe.js', 'native-suites.mjs', 'native-suite-runner.mjs',
      'webkit-suite.mjs', 'shape-links-smoke.mjs', 'embeds-smoke.mjs', 'main.js', 'image-ui.js', 'video-ui.js',
      'image-fixtures.js', 'video-fixtures.js', 'transport.js', 'service.mjs', 'resource-conflicts-steps.mjs'].map(name => `tools/renderer-preview/${name}`)]
  for (const file of files) hash.update(file).update(await readFile(join(root, file)))
  return hash.digest('hex')
}
const fingerprint = await sourceFingerprint(), stop = new AbortController()
let preview, closing, report
// The WebKit process stops itself with this one (webkit-process.mjs); the host closes once it has.
async function cleanup() {
  closing ??= (async () => {
    try {
      await preview?.close()
    } finally {
      await rm(join(output, 'data'), { recursive: true, force: true })
    }
  })()
  return closing
}
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => stop.abort(new Error(`资源冲突检查收到 ${signal}，停止后续启动。`)))
try {
  stop.signal.throwIfAborted()
  preview = await startInteractionPreview({ port: Number(process.env.HICANVAS_RESOURCE_CONFLICTS_PORT || 43390), dataDir: join(output, 'data'), watch: false })
  stop.signal.throwIfAborted()
  const manifest = join(output, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result, fingerprint, resourceConflictsOnly: true }))
  let childPid
  stop.signal.throwIfAborted()
  const code = await runWebKitSuite(manifest, { timeout: 180000, late: '资源冲突原生检查超时。', started: pid => { childPid = pid } })
  stop.signal.throwIfAborted()
  report = JSON.parse(await readFile(result, 'utf8'))
  assert.equal(code, 0, `资源冲突专项失败，见 ${result}：${report.error || ''}`)
  assert.equal(report.pid, childPid); assert.equal(report.fingerprint, fingerprint)
  assert.equal(await sourceFingerprint(), fingerprint, '原生检查期间源码发生变化。')
  assert.deepEqual(report.errors, []); assert.deepEqual(report.blocked, [])
  assert.equal(report.samples.length, 1)
  // All the cases there are; each that this share took left its sample.
  assert.equal(report.stages.asked, 23)
  assert.equal(report.samples[0].resourceConflicts.samples.length, report.stages.ran)
  assert.deepEqual(report.samples[0].resourceConflicts.native, [])
} finally { await cleanup() }
stop.signal.throwIfAborted()
console.log(JSON.stringify({ output, ...report }))
