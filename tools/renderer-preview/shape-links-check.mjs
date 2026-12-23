import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { partFolder } from './native-part.mjs'
import { startInteractionPreview } from './service.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// In WebKit (#622): the shared suite's shape-links walk, in a Node process of its own (webkit-suite.mjs).
const root = fileURLToPath(new URL('../../', import.meta.url)), base = partFolder(join(root, '.scratch/shape-links-smoke'))
await mkdir(base, { recursive: true })
const output = await mkdtemp(join(base, 'run-')), result = join(output, 'result.json')
async function sourceFingerprint() {
  const hash = createHash('sha256')
  const paths = ['model/http-url.js', 'engine/shape-links.js', 'engine/commands/shape-links.js', 'engine/commands/index.js',
    'engine/interaction/shape-links.js', 'engine/interaction/index.js', 'engine/interaction/keyboard-input.js',
    'renderer/shape-links.js', 'renderer/mount.js', 'DESIGN.md', 'src/styles/tokens.css', 'src/new-editor/input.js',
    ...['main.js', 'style.css', 'shape-links-ui.js', 'shape-links-fixture.js', 'shape-links-smoke.mjs', 'shape-links-check.mjs', 'embeds-smoke.mjs',
      'keyboard-smoke.mjs', 'webkit-suite.mjs', 'native-suites.mjs', 'native-suite-runner.mjs'].map(name => `tools/renderer-preview/${name}`)]
  for (const path of paths) hash.update(path).update(await readFile(join(root, path)))
  return hash.digest('hex')
}
const fingerprint = await sourceFingerprint(), stop = new AbortController()
let preview, closing, report
const assertRunning = () => stop.signal.throwIfAborted()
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
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => stop.abort(new Error(`形状链接检查收到 ${signal}，停止后续启动。`)))
try {
  assertRunning()
  preview = await startInteractionPreview({ port: Number(process.env.HICANVAS_SHAPE_LINK_PORT || 43390), dataDir: join(output, 'data'), watch: false })
  assertRunning()
  const manifest = join(output, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result, fingerprint, shapeLinksOnly: true }))
  assertRunning()
  let childPid
  const code = await runWebKitSuite(manifest, { timeout: 180000, late: '形状链接原生检查超时。', started: pid => { childPid = pid } })
  assertRunning()
  if (code !== 0) throw new Error(`形状链接原生检查失败，见 ${result}。`)
  report = JSON.parse(await readFile(result, 'utf8'))
  assert.equal(report.pid, childPid); assert.equal(report.fingerprint, fingerprint)
  // All the stages there are; each that this share took left at least a sample.
  assert.equal(report.stages.asked, 8)
  assert.ok(report.samples[0].shapeLinks.samples.length >= report.stages.ran)
  assert.equal(await sourceFingerprint(), fingerprint, '原生检查期间源码发生变化。')
} finally { await cleanup() }
assertRunning()
console.log(JSON.stringify(report))
