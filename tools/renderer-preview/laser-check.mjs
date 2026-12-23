import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { startInteractionPreview } from './service.mjs'
import { partFolder } from './native-part.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url)), output = partFolder(join(root, '.scratch/laser-smoke'))
await mkdir(output, { recursive: true })
const files = ['engine/interaction/laser.js', 'engine/interaction/pointer-trail.js', 'engine/interaction/eraser.js', 'engine/interaction/index.js',
  'engine/interaction/shortcuts.js', 'renderer/laser-overlay.js', 'renderer/trail-overlay.js', 'renderer/eraser-overlay.js', 'renderer/overlays.js',
  'src/styles/tokens.css', 'tools/renderer-preview/main.js', 'tools/renderer-preview/webkit-suite.mjs', 'tools/webkit-page.mjs',
  'tools/renderer-preview/native-suites.mjs', 'tools/renderer-preview/native-suite-runner.mjs', 'tools/renderer-preview/laser-fixture.js',
  'tools/renderer-preview/laser-smoke.mjs', 'tools/renderer-preview/laser-check.mjs']
const hash = createHash('sha256')
for (const file of files) { hash.update(file); hash.update(await readFile(join(root, file))) }
const sourceHash = hash.digest('hex'), run = await mkdtemp(join(output, 'run-'))
let preview
try {
  preview = await startInteractionPreview({ port: Number(process.env.HICANVAS_LASER_PORT || 43390), dataDir: join(run, 'data'), watch: false })
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, output, result: join(output, 'result.json'), lasersOnly: true, sourceHash }))
  // Stopped or late, runWebKitSuite ends the page first, so the preview's port is not released under it.
  const code = await runWebKitSuite(manifest, { timeout: 180000, late: '激光笔检查超时。' })
  if (code !== 0) throw new Error('激光笔检查失败，见 .scratch/laser-smoke/result.json。')
  const result = JSON.parse(await readFile(join(output, 'result.json'), 'utf8'))
  if (result.sourceHash !== sourceHash || !result.samples?.[0]?.laser?.assertions) throw new Error('报告缺少当前源码身份或有效断言。')
  console.log(JSON.stringify(result, null, 2))
} finally { try { await preview?.close() } finally { await rm(run, { recursive: true, force: true }) } }
