import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { partFolder } from './native-part.mjs'
import { startInteractionPreview } from './service.mjs'
import { runWebKitProcess } from './webkit-process.mjs'

// In WebKit (#622): control-clipboard-smoke.mjs runs in a Node process of its own.
const root = fileURLToPath(new URL('../../', import.meta.url)), base = partFolder(join(root, '.scratch/control-clipboard-smoke'))
await mkdir(base, { recursive: true })
const output = await mkdtemp(join(base, 'run-')), result = join(output, 'result.json')
async function sourceFingerprint() {
  const hash = createHash('sha256')
  const files = ['engine/interaction/clipboard.js', 'engine/interaction/note-editing.js', 'engine/interaction/keyboard-input.js', 'renderer/connection-overlay.js',
    'src/new-editor/input.js', 'src/new-editor/clipboard.js',
    ...['control-clipboard-check.mjs', 'control-clipboard-smoke.mjs', 'embeds-smoke.mjs', 'main.js',
      'clipboard-fixture.js', 'note-editing-fixture.js', 'external-clipboard-probe.js', 'transport.js', 'service.mjs'].map(name => `tools/renderer-preview/${name}`)]
  for (const file of files) hash.update(file).update(await readFile(join(root, file)))
  return hash.digest('hex')
}
const fingerprint = await sourceFingerprint(), stop = new AbortController()
let preview, closing, report
// The WebKit process stops itself with this one (webkit-process.mjs); the host closes once it has.
async function cleanup() {
  closing ??= (async () => { try { await preview?.close() } finally { await rm(join(output, 'data'), { recursive: true, force: true }) } })()
  return closing
}
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => stop.abort(new Error(`控件剪贴板检查收到 ${signal}，停止后续启动。`)))
try {
  stop.signal.throwIfAborted()
  preview = await startInteractionPreview({ port: Number(process.env.HICANVAS_CONTROL_CLIPBOARD_PORT || 43390), dataDir: join(output, 'data'), watch: false })
  stop.signal.throwIfAborted()
  const manifest = join(output, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result, fingerprint }))
  stop.signal.throwIfAborted()
  let childPid
  const script = join(root, 'tools/renderer-preview/control-clipboard-smoke.mjs')
  const code = await runWebKitProcess(script, manifest, { timeout: 180000, late: '控件剪贴板原生检查超时。', started: pid => { childPid = pid } })
  stop.signal.throwIfAborted()
  report = JSON.parse(await readFile(result, 'utf8'))
  assert.equal(report.pid, childPid); assert.equal(report.fingerprint, fingerprint)
  assert.equal(await sourceFingerprint(), fingerprint, '原生检查期间源码发生变化。')
  assert.equal(code, 0, `控件剪贴板原生检查失败，见 ${result}`)
  // All the stages there are; each that this share took left its sample.
  assert.equal(report.ok, true); assert.equal(report.stages.asked, 16); assert.equal(report.samples.length, report.stages.ran)
  assert.deepEqual(report.errors, []); assert.deepEqual(report.violations, [])
} finally { await cleanup() }
stop.signal.throwIfAborted()
console.log(JSON.stringify({ output, ...report }))
