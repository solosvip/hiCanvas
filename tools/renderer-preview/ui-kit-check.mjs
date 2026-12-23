import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startRendererPreview } from '../renderer-preview.mjs'
import { runWalk } from './ui-walk.mjs'
import { describe } from '../ui-preview/webkit-differences.mjs'

// The interface's parts (ui/kit) on their preview page, against the readings of the old
// interface in tools/ui-preview/legacy-readings.json (#437).
const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, '.scratch/ui-kit-smoke')
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-')), report = join(output, 'result.json')
let preview
try {
  preview = await startRendererPreview({ port: Number(process.env.HICANVAS_UI_KIT_PORT || 43404), watch: false, page: 'tools/ui-preview/index.html' })
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ walk: 'ui-kit', url: preview.url, profile: join(run, 'profile'), result: report }))
  const code = await runWalk(manifest, { timeout: 180000, late: '界面零件离屏验证超时。' })
  const result = await readFile(report, 'utf8').then(text => JSON.parse(text)).catch(() => ({ error: `退出码 ${code}，没有写出结果。` }))
  const differ = Object.entries(result.themes ?? {}).flatMap(([theme, { differences }]) => differences.map(d => describe(theme, d)))
  const problems = [result.error, ...(result.refused ?? []), ...differ].filter(Boolean)
  if (code !== 0) throw new Error(`界面零件和旧版不一致，见 .scratch/ui-kit-smoke/result.json：\n${problems.join('\n')}`)
  console.log(`界面零件和旧版一致：浅色、深色各 ${Object.keys(result.themes.light.actual).length} 组读数。`)
} finally { try { await preview?.close() } finally { await rm(run, { recursive: true, force: true }) } }
