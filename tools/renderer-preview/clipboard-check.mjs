import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { nativePart, partFolder } from './native-part.mjs'
import { startInteractionPreview } from './service.mjs'
import { runWebKitProcess } from './webkit-process.mjs'

// In WebKit (#622): each proof and the walk run clipboard-smoke.mjs in a Node process of its own, all at the same time.
// Of the machines that share the walk, the first goes through the proofs too.
const root = fileURLToPath(new URL('../../', import.meta.url)), output = partFolder(join(root, '.scratch/clipboard-smoke'))
const modes = nativePart().part === 1 ? ['browser-red', 'frame-red', 'smoke'] : ['smoke']
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-'))
async function sourceFingerprint() {
  const hash = createHash('sha256')
  const paths = [
    'engine/index.js', 'engine/interaction/index.js', 'engine/interaction/clipboard.js', 'engine/clipboard/external-content.js',
    'engine/clipboard/external-text.js', 'renderer/text-schema.js', 'engine/clipboard/placement.js',
    ...['clipboard.js', 'clipboard-external.js', 'clipboard-html.js', 'clipboard-excalidraw.js', 'clipboard-url.js'].map(name => `src/new-editor/${name}`),
    ...['clipboard-formats.js', 'main.js', 'clipboard-check.mjs', 'clipboard-smoke.mjs', 'clipboard-fixture.js', 'external-clipboard-probe.js']
      .map(name => `tools/renderer-preview/${name}`),
  ]
  for (const path of paths) hash.update(path).update(await readFile(join(root, path)))
  return hash.digest('hex')
}
const fingerprint = await sourceFingerprint()
let preview, closing
const stop = new AbortController(), assertRunning = () => stop.signal.throwIfAborted()
// The WebKit process stops itself with this one (webkit-process.mjs); the host closes once it has.
async function cleanup() {
  closing ??= (async () => {
    try {
      await preview?.close()
    } finally {
      await rm(run, { recursive: true, force: true })
    }
  })()
  return closing
}
async function through(mode) {
  const manifest = join(run, `${mode}.json`), result = join(run, `${mode}-result.json`)
  await writeFile(manifest, JSON.stringify({ url: preview.url, profile: join(run, mode), output, result, mode, fingerprint }))
  assertRunning()
  let childPid
  const script = resolve(root, 'tools/renderer-preview/clipboard-smoke.mjs')
  const code = await runWebKitProcess(script, manifest, { timeout: 120000, late: '剪贴板原生验证超时。', started: pid => { childPid = pid } })
  assertRunning()
  const report = JSON.parse(await readFile(result, 'utf8'))
  await writeFile(join(output, `${mode}.json`), JSON.stringify(report, null, 2))
  assert.equal(report.pid, childPid); assert.equal(report.mode, mode)
  assert.equal(report.fingerprint, fingerprint)
  if (mode === 'smoke') { assert.equal(code, 0); assert.equal(report.ok, true); assert.equal(report.violations.length, 0) }
  else {
    assert.notEqual(code, 0); assert.equal(report.ok, false)
    assert.deepEqual(report.violations, [{ 'browser-red': 'browser.clipboard', 'frame-red': 'browser.execCommand' }[mode]])
  }
}
// No later step starts once told to stop.
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => stop.abort(new Error(`剪贴板检查收到 ${signal}，停止启动后续进程。`)))
try {
  assertRunning()
  const dataDir = join(run, 'data')
  preview = await startInteractionPreview({ port: Number(process.env.HICANVAS_CLIPBOARD_PORT || 43396), dataDir, watch: false })
  assertRunning()
  const { createConversations } = await import('../../server/conversations.mjs')
  const workspace = createConversations(join(dataDir, 'canvas'))
  const other = await workspace.open({ createNew: true, title: '未由预览建立的合成画板' }), before = await workspace.read(other.id)
  const directory = join(dataDir, 'canvas', 'conversations'), names = await readdir(directory)
  const denied = []
  for (const id of [other.id, '11111111-1111-4111-8111-111111111111']) for (const action of ['copy', 'paste']) {
    const response = await fetch(`${preview.url}/api/canvas/clipboard/${action}?conversation=${id}`, { method: 'POST', signal: stop.signal, headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json', 'x-hicanvas-actor': 'smoke' }, body: JSON.stringify({ expectedRevision: before.revision, ids: [], commands: [] }) })
    assert.equal(response.status, 404)
    denied.push({ id, action, status: response.status })
  }
  assert.deepEqual(await workspace.read(other.id), before)
  assert.deepEqual(await readdir(directory), names)
  await writeFile(join(output, 'host-denials.json'), JSON.stringify({ denied, unchanged: true }, null, 2))
  // Each to its end, so that none is left on a preview that is gone; then the first that failed is told.
  const failed = (await Promise.allSettled(modes.map(through))).find(end => end.status === 'rejected')
  if (failed) throw failed.reason
  assert.equal(await sourceFingerprint(), fingerprint, '验证结束时源码指纹变化。')
  assertRunning()
  console.log(`剪贴板：${modes.length > 1 ? '两红一绿边界证明、' : ''}宿主拒绝守卫及合成事件原生回归通过（WebKit）。`)
} finally { await cleanup() }
