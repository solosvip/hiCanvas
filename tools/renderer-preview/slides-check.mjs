import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { mayListen } from './native-lane.mjs'
import { startInteractionPreview } from './service.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// Filesystem and process creation are external boundaries. Keep cancellation
// adjacent to launch so no awaited preparation can reopen a cancelled run.
export async function launchSlidesBrowser({ manifest, data, signal, writeManifest = writeFile, launch }) {
  signal.throwIfAborted()
  await writeManifest(manifest, data)
  signal.throwIfAborted()
  return launch()
}

async function run() {
  const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, '.scratch/slides-native')
  const port = Number(process.env.HICANVAS_SLIDES_PORT)
  if (!port || !mayListen(port) || port === 43398) throw new Error('先登记白板并指定专用 HICANVAS_SLIDES_PORT，避开43398。')
  await mkdir(output, { recursive: true })
  const run = await mkdtemp(join(output, 'run-')), result = join(run, 'result.json')
  const engine = ['slides-layout.js', 'slides-consistency.js', 'execute.js', 'index.js', 'clipboard/placement.js', 'interaction/frame-interaction.js',
    'media-placement.js']
  const tools = ['slides-check.mjs', 'slides-smoke.mjs', 'slides-fixture.js', 'main.js', 'service.mjs', 'webkit-suite.mjs', 'native-suites.mjs',
    'native-suite-runner.mjs', 'transport.js']
  const paths = [...engine.map(name => `engine/${name}`), 'server/routes.mjs', ...tools.map(name => `tools/renderer-preview/${name}`)]
  async function fingerprint() { const hash = createHash('sha256'); for (const path of paths) hash.update(path).update(await readFile(join(root, path))); return hash.digest('hex') }
  const sourceHash = await fingerprint()
  let preview, interrupted = false
  const cancellation = new AbortController()
  // The WebKit process stops itself when this one is told to (webkit-process.mjs).
  const interrupt = () => {
    interrupted = true
    cancellation.abort(new Error('Slides 原生检查已中断。'))
  }
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, interrupt)
  try {
    preview = await startInteractionPreview({ port, dataDir: join(run, 'data'), watch: false })
    if (interrupted) throw new Error('Slides 原生检查已中断。')
    const manifest = join(run, 'manifest.json')
    const data = JSON.stringify({ url: preview.url, output, result, slidesOnly: true, sourceHash })
    const launch = () => runWebKitSuite(manifest, { timeout: 180000, late: 'Slides 原生检查超时。' })
    const code = await launchSlidesBrowser({ manifest, data, signal: cancellation.signal, launch })
    const report = JSON.parse(await readFile(result, 'utf8'))
    await writeFile(join(output, 'result.json'), JSON.stringify({ exitCode: code, ...report }, null, 2))
    assert.equal(code, 0, 'Slides 原生失败，见 .scratch/slides-native/result.json')
    assert.equal(report.sourceHash, sourceHash)
    assert.deepEqual(report.errors, [])
    assert.deepEqual(report.blocked, [])
    assert.equal(await fingerprint(), sourceHash, '原生检查期间源码发生变化。')
    if (interrupted) throw new Error('Slides 原生检查已中断。')
    console.log('Slides 原生拖入/出/跨套/排序/增删/整套复制/锁/父链、保存重载与历史通过：' + output)
  } finally {
    try { await preview?.close() } finally {
      await rm(run, { recursive: true, force: true })
      for (const signal of ['SIGINT', 'SIGTERM']) process.off(signal, interrupt)
      if (interrupted) process.exitCode = 130
    }
  }

}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await run()
