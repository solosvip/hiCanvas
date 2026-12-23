import '../test-sandbox.mjs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { previewCacheDir } from './native-lane.mjs'
import { bundledPage } from '../page-bundle.mjs'
import { runWalk } from './ui-walk.mjs'
import { nativePart, partFolder } from './native-part.mjs'
import { boardApi, readingBoard } from './readings-boards.mjs'
import { englishParts, englishShare } from '../ui-preview/english-parts.mjs'
import { ownModels } from '../ui-preview/english-models.mjs'

// The interface in English with nothing cut off or sticking out (#539): this share's parts
// (english-parts.mjs) in the product app, as `npm run dev` serves it on the test sandbox's data,
// each on a board of its own made as its readings check makes it, named in English. Pictures of
// each new set of words stay in <output>/shots for the acceptance page. In WebKit, as the app ships
// (#622, ADR 0025): its words are laid out by WebKit's text, which is what has to fit. Port:
// HICANVAS_NATIVE_PORT.
// While working, HICANVAS_ENGLISH_ONLY=navigation,narrow-560 walks only those.
const { part, parts } = nativePart(), ids = process.env.HICANVAS_ENGLISH_ONLY?.split(',') ?? englishShare(part, parts).ids
const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, partFolder('.scratch/english-layout-check'))
await rm(join(output, 'shots'), { recursive: true, force: true })
await mkdir(join(output, 'shots'), { recursive: true })
const run = await mkdtemp(join(output, 'run-')), report = join(output, 'result.json')
// A board made in English names what it makes in English (spec #536): the AI frames and slide sets
// the readings checks' boards make with their Chinese names are named as the English app names them.
const englishNames = { 'AI 图片': 'AI Image', 'AI 网页': 'AI Web Page', 'AI 影片': 'AI Film', 'AI 幻灯片': 'AI Slides' }
async function namedInEnglish(api, id) {
  const { revision, snapshot } = await api(`/api/canvas?conversation=${id}`)
  const operations = Object.values(snapshot.store).filter(record => record.typeName === 'shape' && Object.hasOwn(englishNames, record.props?.name))
    .map(record => ({ type: 'update', id: record.id, changes: { props: { name: englishNames[record.props.name] } } }))
  if (operations.length) await api(`/api/canvas/operations?conversation=${id}`, 'POST', { expectedRevision: revision, operations })
  return id
}
const server = await createServer({
  root, configFile: join(root, 'vite.config.js'), cacheDir: previewCacheDir(root, `english-layout-${part}`), logLevel: 'warn',
  server: { port: Number(process.env.HICANVAS_NATIVE_PORT || 43480), strictPort: true, hmr: false, watch: null }, plugins: [bundledPage(root)],
})
try {
  await server.listen()
  const base = `http://127.0.0.1:${server.config.server.port}`, api = boardApi(base, 'en'), boards = {}
  const settings = join(process.env.HICANVAS_SETTINGS_DIR, 'image-models.json'), models = {}
  // Named short: a long name is shortened on purpose where the board's name shows.
  for (const id of ids) models[id] = await ownModels(settings, async () => {
    boards[id] = await namedInEnglish(api, await readingBoard(api, englishParts[id] ?? {}, 'Test board'))
  })
  const manifest = join(run, 'manifest.json')
  const fields = { walk: 'english', base, boards, settings, models, profile: join(run, 'profile'), shots: join(output, 'shots'), result: report }
  await writeFile(manifest, JSON.stringify(fields))
  const code = await runWalk(manifest, { timeout: 600000, late: '英文排版验证超时。' })
  const result = await readFile(report, 'utf8').then(text => JSON.parse(text)).catch(() => ({ error: `退出码 ${code}，没有写出结果。` }))
  for (const [id, walk] of Object.entries(result.parts ?? {})) {
    if (walk.error) {
      console.log(`✖ ${id}（${walk.theme}）没走完：${walk.error.split('\n')[0]}`)
      continue
    }
    console.log(`NATIVE-CASE english-layout ${id} ${walk.seconds}`)
    for (const f of walk.findings.filter(f => f.kind !== 'pending')) {
      console.log(`✖ ${id}（${walk.theme}）${f.kind} 「${f.text}」 在 ${f.where}${f.by ? `（被 ${f.by}）` : ''} 超出 ${f.over}px，第 ${f.step} 步`)
    }
    for (const url of walk.refused) console.log(`✖ ${id} 拦下了外部请求 ${url}`)
  }
  if (!result.ok || code !== 0) throw new Error(`英文排版检查没通过：${result.error ?? '见上面各条'}；${report}`)
  console.log(`英文排版检查通过（${ids.join('、')}）：${output}`)
} finally {
  try { await server.close() } finally { await rm(run, { recursive: true, force: true }) }
}
