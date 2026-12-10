import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { startInteractionPreview } from './service.mjs'
import { runWebKitSuite } from './webkit-suite.mjs'

// Which keys the board takes and which the focused control keeps, with real keys, in WebKit (#622).
// What the page does outside itself (a dialog, printing, a download) is stopped and fails it, as the
// Electron version stopped the native ones (webkit-suite.mjs guardEffects).
const root = fileURLToPath(new URL('../../', import.meta.url))
const output = join(root, '.scratch/focus-smoke')
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-')), resultFile = join(run, 'result.json')
const files = [
  'engine/interaction/keyboard-input.js', 'engine/interaction/index.js', 'engine/interaction/shortcuts.js', 'src/new-editor/input.js',
  'tools/renderer-preview/main.js', 'tools/renderer-preview/webkit-suite.mjs', 'tools/webkit-page.mjs', 'tools/renderer-preview/native-suites.mjs',
  'tools/renderer-preview/native-suite-runner.mjs', 'tools/renderer-preview/focus-fixture.js', 'tools/renderer-preview/focus-smoke.mjs',
  'tools/renderer-preview/focus-check.mjs', 'tools/renderer-preview/keyboard-smoke.mjs', 'tools/renderer-preview/minimap-smoke.mjs',
]
const hash = createHash('sha256'), identities = {}
for (const file of files) {
  const bytes = await readFile(join(root, file))
  identities[file] = createHash('sha256').update(bytes).digest('hex'); hash.update(file); hash.update(bytes)
}
const sourceHash = hash.digest('hex')
let preview
try {
  preview = await startInteractionPreview({ port: Number(process.env.HICANVAS_FOCUS_PORT || 43390), dataDir: join(run, 'data'), watch: false })
  const manifest = join(run, 'manifest.json')
  const fields = { url: preview.url, output: run, result: resultFile, focusOnly: true, guardEffects: true, sourceHash, identities }
  await writeFile(manifest, JSON.stringify(fields, null, 2))
  const code = await runWebKitSuite(manifest, { timeout: 600000, late: '焦点检查超时。' })
  if (code !== 0) throw new Error(`焦点检查失败，证据 ${run}`)
  const result = JSON.parse(await readFile(resultFile, 'utf8')), focus = result.samples?.[0]?.focus
  const keyboard = !focus?.ranKeyboard || focus.keyboard?.nativeImeEvents && focus.minimap?.documentUnchanged
  if (result.sourceHash !== sourceHash || !focus?.assertions || !keyboard) throw new Error('焦点报告缺少当前源码身份、原样键盘或小地图断言。')
  console.log(JSON.stringify({ run, ...result }, null, 2))
} finally {
  try { await preview?.close() } finally { await rm(join(run, 'data'), { recursive: true, force: true }) }
}
