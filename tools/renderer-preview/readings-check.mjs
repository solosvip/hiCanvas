import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startAppPage } from '../page-server.mjs'
import { nativePart, partFolder } from './native-part.mjs'
import { runWalk } from './ui-walk.mjs'
import { describe } from '../ui-preview/webkit-differences.mjs'
import { pieceName, pieceWords, piecesOf, shareOf } from '../ui-preview/stages.mjs'
import { boardApi, readingBoard } from './readings-boards.mjs'
import { portVariable, readingParts } from '../ui-preview/readings-parts.mjs'

// A part of the new editor's interface (its name the first argument: navigation, quick-actions; see
// tools/ui-preview/readings-parts.mjs) in the product app, as `npm run dev` serves it on the test
// sandbox's data, against the readings of the old one's. Each theme's synthetic board holds the three
// shapes the old one was read on, written through the same operations route with its revision. Its
// port: HICANVAS_<NAME>_PORT, or the part's own. In shares, each takes some of its pieces (stages.mjs).
const name = process.argv[2], part = readingParts[name]
if (!part) throw new Error(`不认识的界面部分：${name}。`)
const pieces = shareOf(name, nativePart())
const root = fileURLToPath(new URL('../../', import.meta.url)), folder = partFolder(`.scratch/${name}-check`), output = join(root, folder)
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-')), report = join(output, 'result.json')
const server = await startAppPage({ root, port: Number(process.env[portVariable(name)] || part.port) }), base = server.url
try {
  const api = boardApi(base), board = title => readingBoard(api, part, title)
  // A part without stages has both themes' boards, whichever is walked: the settings' menu lists them.
  const boards = {}
  for (const piece of part.stages ? pieces : piecesOf(name)) boards[pieceName(piece)] = await board(`${part.name}检查（${pieceWords(piece)}）`)
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ walk: 'readings', part: name, base, boards, pieces, profile: join(run, 'profile'), result: report }))
  const code = await runWalk(manifest, { timeout: 240000, late: `${name} 离屏验证超时。` })
  const result = await readFile(report, 'utf8').then(text => JSON.parse(text)).catch(() => ({ error: `退出码 ${code}，没有写出结果。` }))
  const differ = Object.entries(result.themes ?? {}).flatMap(([theme, { differences }]) => differences.map(d => describe(theme, d)))
  const problems = [result.error, ...(result.refused ?? []), ...differ].filter(Boolean)
  if (code !== 0) throw new Error(`${part.name}和旧版不一致，见 ${folder}/result.json：\n${problems.join('\n')}`)
  console.log(`${part.name}和旧版一致：${pieces.map(pieceWords).join('、')}走一遍同样的步骤，读数全部相等（有意不比的见 readings-parts.mjs）。`)
} finally { try { await server.close() } finally { await rm(run, { recursive: true, force: true }) } }
