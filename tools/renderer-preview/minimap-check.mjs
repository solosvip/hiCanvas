import '../test-sandbox.mjs'
import { mkdir, mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { startRendererPreview } from '../renderer-preview.mjs'
import { runWebKitSuite } from './webkit-process.mjs'

// Own #98 entry, never changes tools/perf shared files; all service/storage/profile paths are isolated by
// test-sandbox. The minimap's own check runs in WebKit (#622).
const root = resolve(import.meta.dirname, '../..'), output = join(root, '.scratch/minimap-check')
await mkdir(output, { recursive: true })
const profile = await mkdtemp(join(output, 'runtime-'))
let preview
try {
  preview = await startRendererPreview({ port: Number(process.env.HICANVAS_MINIMAP_PORT || 43396), watch: false })
  await (await fetch(`${preview.url}/__renderer_fixture?count=5000`)).json()
  const manifest = join(profile, 'manifest.json'), result = join(output, 'smoke.json')
  await writeFile(manifest, JSON.stringify({ url: preview.url, profile: join(profile, 'profile'), output, result, minimapOnly: true }))
  const code = await runWebKitSuite(manifest, { timeout: 180000, late: '小地图验证超时' })
  if (code !== 0) throw new Error(`小地图验证失败：${await readFile(result, 'utf8')}`)
  console.log(`小地图结果：${result}`)
} finally { await preview?.close(); await rm(profile, { recursive: true, force: true }) }
