import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startAppPage } from '../page-server.mjs'
import { nativePart, partFolder } from './native-part.mjs'
import { runWalk } from './ui-walk.mjs'
import { describe } from '../ui-preview/webkit-differences.mjs'
import { pieceName, pieceWords, shareOf } from '../ui-preview/stages.mjs'

// The new editor's bottom toolbar (#438) in the product app, as `npm run dev` serves it on the
// test sandbox's data, a blank synthetic board for each piece (a stage of the steps in a theme,
// stages.mjs), against the readings of the old toolbar in tools/ui-preview/toolbar-readings.json.
const pieces = shareOf('toolbar', nativePart()), folder = partFolder('.scratch/toolbar-check')
const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, folder)
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-')), report = join(output, 'result.json')
const server = await startAppPage({ root, port: Number(process.env.HICANVAS_TOOLBAR_PORT || 43405) }), base = server.url
try {
  const open = async title => (await (await fetch(`${base}/api/conversations/open`, {
    method: 'POST', headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json' }, body: JSON.stringify({ createNew: true, title }),
  })).json()).conversation.id
  const boards = {}
  for (const piece of pieces) boards[pieceName(piece)] = await open(`工具栏检查（${pieceWords(piece)}）`)
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ walk: 'toolbar', base, boards, pieces, profile: join(run, 'profile'), result: report }))
  const code = await runWalk(manifest, { timeout: 240000, late: '工具栏离屏验证超时。' })
  const result = await readFile(report, 'utf8').then(text => JSON.parse(text)).catch(() => ({ error: `退出码 ${code}，没有写出结果。` }))
  const differ = Object.entries(result.themes ?? {}).flatMap(([theme, { differences }]) => differences.map(d => describe(theme, d)))
  const problems = [result.error, ...(result.refused ?? []), ...differ].filter(Boolean)
  if (code !== 0) throw new Error(`工具栏和旧版不一致，见 ${folder}/result.json：\n${problems.join('\n')}`)
  console.log(`工具栏和旧版一致：${pieces.map(pieceWords).join('、')}走一遍同样的步骤，读数全部相等。`)
} finally { try { await server.close() } finally { await rm(run, { recursive: true, force: true }) } }
