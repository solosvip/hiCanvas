import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { channel } from 'node:diagnostics_channel'
import { startInteractionPreview } from './service.mjs'
import { partFolder, stages } from './native-part.mjs'
import { runWebKitProcess } from './webkit-process.mjs'

// In WebKit (#622, #719): each proof and the walk run export-smoke.mjs in a Node process of its own.
const root = fileURLToPath(new URL('../../', import.meta.url))
const red = [
  ['native-network', 'node.fetch'],
  ...['page', 'frame'].flatMap(scope => ['clipboard', 'print', 'dialog', 'network', 'download'].map(name => [`${scope}-${name}`, { clipboard: 'browser.clipboard.readText', print: 'window.print', dialog: 'window.alert', network: 'network', download: 'download-path' }[name]])),
]
// The boards the walk exports, a process for each lot: none longer than about 12 s, so that a round's machines can share
// them out (#918).
const lots = [['static'], ['animation'], ['text'], ['decorations', 'external'], ['network'],
  ['media-web'], ['media-show'], ['media'], ['media-failures'], ['empty', 'static-2x']]
async function runCanvasExportSmoke({ port = Number(process.env.HICANVAS_EXPORT_PORT || 43392) } = {}) {
  const output = partFolder(join(root, '.scratch/export-smoke')), stage = stages('export')
  await mkdir(output, { recursive: true })
  const run = await mkdtemp(join(output, 'run-'))
  let preview
  const abort = new AbortController()
  // The WebKit process stops itself with this one (webkit-process.mjs); no later one starts.
  const interrupt = () => abort.abort(new Error('输出检查已停止。'))
  process.once('SIGINT', interrupt); process.once('SIGTERM', interrupt)
  async function fingerprint() {
    const hash = createHash('sha256')
    const files = [
      'renderer/index.js', 'renderer/bookmark.js', 'renderer/frame-title-measure.js', 'content-channel/capture.js',
      'engine/index.js', 'engine/actions/index.js',
      'engine/interaction/index.js', 'engine/interaction/selection-actions.js', 'engine/interaction/snapshot-output.js', 'engine/interaction/export.js',
      ...['export.js', 'export-bounds.js', 'export-scene.js', 'export-shapes.js', 'export-text.js', 'export-media.js', 'export-assets.js', 'export-raster.js']
        .map(name => `renderer/${name}`),
      ...['export-fixture.js', 'export-ui.js', 'export-probe.js', 'export-check.mjs', 'export-smoke.mjs', 'webkit-process.mjs', 'main.js', 'service.mjs']
        .map(name => `tools/renderer-preview/${name}`),
      'tools/webkit-page.mjs', 'src/new-editor/copy-image-clipboard.js',
    ]
    for (const file of files) hash.update(file).update(await readFile(join(root, file)))
    return hash.digest('hex')
  }
  const source = await fingerprint(), results = []
  const serviceNetwork = [], serviceOrigins = new Set()
  // Observe this synthetic host process as well as the page's. Production
  // content-host policy is unchanged; these are test evidence, not a proxy.
  const observe = ({ request }) => {
    try {
      const url = request.origin ? new URL(request.path, String(request.origin)) : new URL(request.path, `${request.protocol || 'http:'}//${request.getHeader('host')}`)
      serviceNetwork.push({ source: 'service', url: url.href, external: !!(url.username || url.password) || !serviceOrigins.has(url.origin) })
    } catch (error) { serviceNetwork.push({ source: 'service', external: true, error: String(error) }) }
  }
  const channels = ['http.client.request.start', 'undici:request:create'].map(name => channel(name))
  for (const value of channels) value.subscribe(observe)
  try {
    abort.signal.throwIfAborted()
    preview = await startInteractionPreview({ port, dataDir: join(run, 'data'), watch: false })
    // This process serves content directly from synthetic storage; it never
    // needs to fetch another local service or a content instance over HTTP.
    serviceOrigins.add(preview.url)
    for (const [mode, expected, cases] of [...red, ['green'], ...lots.map(lot => ['smoke', undefined, lot])]) {
      const name = cases ? `${mode}-${cases[0]}` : mode
      if (!stage(cases ? cases.join('、') : mode)) continue
      abort.signal.throwIfAborted()
      assert.equal(await fingerprint(), source, '守卫证明与回归之间源码发生变化。')
      const manifest = join(run, `${name}.json`), result = join(run, `${name}-result.json`)
      await writeFile(manifest, JSON.stringify({ url: preview.url, mode, cases, fingerprint: source, output, result }))
      const script = resolve(root, 'tools/renderer-preview/export-smoke.mjs')
      const code = await runWebKitProcess(script, manifest, { timeout: 160000, late: `输出原生检查超时：${name}` })
      abort.signal.throwIfAborted()
      const report = JSON.parse(await readFile(result, 'utf8'))
      report.serviceNetwork = [...serviceNetwork]
      // Preserve intentional red and unexpected failures before assertions and
      // profile cleanup. A failed pixel check must retain its actual RGBA.
      const evidenceFile = join(output, `${name}-${basename(run)}.json`)
      await writeFile(evidenceFile, JSON.stringify(report, null, 2))
      assert.equal(serviceNetwork.filter(row => row.external).length, 0, '合成本机服务发出了外部请求。')
      assert.equal(report.mode, mode); assert.equal(report.fingerprint, source)
      if (expected) {
        assert.notEqual(code, 0); assert.equal(report.ok, false); assert.deepEqual(report.violations, [expected])
        if (mode === 'page-network') assert.ok(report.network.some(row => row.external && row.source === 'board' && !row.allowed), '父页外连拒绝须保留真实来源。')
      }
      else { assert.equal(code, 0, report.error); assert.equal(report.ok, true); assert.deepEqual(report.violations, []) }
      results.push({ name, code, expected: expected || 'success', pid: report.pid, evidence: evidenceFile })
    }
    stage.done()
    assert.equal(await fingerprint(), source)
    await writeFile(join(output, 'result.json'), JSON.stringify({ ok: true, fingerprint: source, results, serviceNetwork }, null, 2))
    console.log(`画布输出通过（WebKit）：${results.map(({ name }) => name).join('、')}；结果在 ${output}`)
  } finally {
    process.removeListener('SIGINT', interrupt); process.removeListener('SIGTERM', interrupt)
    try { await preview?.close() } finally {
      for (const value of channels) value.unsubscribe(observe)
      try {
        await writeFile(join(output, `service-network-${basename(run)}.json`), JSON.stringify(serviceNetwork, null, 2))
        assert.equal(serviceNetwork.filter(row => row.external).length, 0, '合成本机服务发出了外部请求。')
      } finally { await rm(run, { recursive: true, force: true }) }
    }
  }
}
await runCanvasExportSmoke()
