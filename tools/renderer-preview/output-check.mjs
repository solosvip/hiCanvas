import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { channel } from 'node:diagnostics_channel'
import assert from 'node:assert/strict'
import { startInteractionPreview } from './service.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))

// One WebKit run in a process of its own (#622, webkit-suite.mjs), with a source fingerprint and
// Node network observation. Each output capability passes its own native suite.
export async function runOutputCheck({ name, label, flag, sample, port, minStages }) {
  const base = join(root, '.scratch', `${name}-smoke`)
  await mkdir(base, { recursive: true })
  const output = await mkdtemp(join(base, 'run-')), result = join(output, 'result.json')
  async function fingerprint() {
    const hash = createHash('sha256'), files = ['package-lock.json', 'tools/test-sandbox.mjs']
    // Explicit first-party roots only. Never inspect the old SDK or its bundles.
    // The preview page also runs what it takes from the product host (src/new-editor).
    for (const directory of ['engine', 'renderer', 'model', 'src/new-editor', 'tools/renderer-preview']) {
      const entries = await readdir(join(root, directory), { recursive: true, withFileTypes: true })
      for (const entry of entries) if (entry.isFile() && /\.(js|mjs|css|html)$/.test(entry.name)) files.push(join(entry.parentPath, entry.name).slice(root.length))
    }
    for (const file of files.sort()) hash.update(file).update(await readFile(join(root, file)))
    return hash.digest('hex')
  }
  const source = await fingerprint(), stop = new AbortController(), serviceNetwork = []
  const observe = ({ request }) => {
    try {
      const url = request.origin ? new URL(request.path, String(request.origin)) : new URL(request.path, `${request.protocol || 'http:'}//${request.getHeader('host')}`)
      serviceNetwork.push({ url: url.href, external: !['127.0.0.1', 'localhost'].includes(url.hostname) })
    } catch (error) { serviceNetwork.push({ external: true, error: String(error) }) }
  }
  const channels = ['http.client.request.start', 'undici:request:create'].map(name => channel(name))
  for (const value of channels) value.subscribe(observe)
  let preview, closing, report
  async function cleanup() {
    if (!closing) closing = (async () => {
      try { await preview?.close() }
      finally { for (const name of ['data', 'profile']) await rm(join(output, name), { recursive: true, force: true }) }
      for (const value of channels) value.unsubscribe(observe)
    })()
    return closing
  }
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => stop.abort(new Error(`${label}检查收到 ${signal}，停止后续启动。`)))
  try {
    stop.signal.throwIfAborted()
    preview = await startInteractionPreview({ port, dataDir: join(output, 'data'), watch: false })
    stop.signal.throwIfAborted()
    const manifest = join(output, 'manifest.json')
    await writeFile(manifest, JSON.stringify({ url: preview.url, profile: join(output, 'profile'), output, result, fingerprint: source, [flag]: true }))
    let childPid
    // Apart: the suite shuts the network of its whole process for good (lockNodeNetwork).
    const code = await runWebKitSuite(manifest, { timeout: 180000, late: `${label}原生检查超时。`, started: pid => { childPid = pid }, apart: true })
    stop.signal.throwIfAborted()
    report = JSON.parse(await readFile(result, 'utf8'))
    await writeFile(join(output, 'service-network.json'), JSON.stringify(serviceNetwork, null, 2))
    assert.equal(code, 0, `${label}专项失败，见 ${result}：${report.error || ''}`)
    assert.equal(report.pid, childPid); assert.equal(report.fingerprint, source)
    assert.equal(await fingerprint(), source, '原生检查期间源码发生变化。')
    assert.deepEqual(report.errors, []); assert.deepEqual(report.blocked, [])
    assert.equal(report.samples.length, 1)
    assert.ok(report.samples[0][sample].stages >= minStages)
    assert.deepEqual(report.samples[0][sample].native, [])
    assert.equal(serviceNetwork.filter(row => row.external).length, 0, '合成本机服务发出外部请求。')
  } finally { await cleanup() }
  stop.signal.throwIfAborted()
  console.log(JSON.stringify({ output, ...report }))
}
