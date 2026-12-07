import '../test-sandbox.mjs'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { spawnElectron } from '../electron-launch.mjs'
import { previewCacheDir } from './native-lane.mjs'
import { nativePart, partFolder } from './native-part.mjs'
import { boardApi, readingBoard } from './readings-boards.mjs'
import { englishParts, englishShare } from '../ui-preview/english-parts.mjs'

// The interface in English with nothing cut off or sticking out (#539): this share's parts
// (english-parts.mjs) in the product app, as `npm run dev` serves it on the test sandbox's data,
// each on a board of its own made as its readings check makes it, named in English. Pictures of
// each new set of words stay in <output>/shots for the acceptance page. Port: HICANVAS_NATIVE_PORT.
// While working, HICANVAS_ENGLISH_ONLY=navigation,narrow walks only those.
const { part, parts } = nativePart(), ids = process.env.HICANVAS_ENGLISH_ONLY?.split(',') ?? englishShare(part, parts).ids
const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, partFolder('.scratch/english-layout-check'))
const executable = process.env.HICANVAS_TEST_ELECTRON
if (!executable) throw new Error('先设置 HICANVAS_TEST_ELECTRON，复用已有 Electron。')
await access(executable, constants.X_OK)
await rm(join(output, 'shots'), { recursive: true, force: true }); await mkdir(join(output, 'shots'), { recursive: true })
const run = await mkdtemp(join(output, 'run-')), report = join(output, 'result.json')
const server = await createServer({
  root, configFile: join(root, 'vite.config.js'), cacheDir: previewCacheDir(root, `english-layout-${part}`), logLevel: 'warn',
  server: { port: Number(process.env.HICANVAS_NATIVE_PORT || 43480), strictPort: true, hmr: false, watch: null },
})
try {
  await server.listen()
  const base = `http://127.0.0.1:${server.config.server.port}`, api = boardApi(base), boards = {}
  // Named short: a long name is shortened on purpose where the board's name shows.
  for (const id of ids) boards[id] = await readingBoard(api, englishParts[id] ?? {}, 'Test board')
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ base, boards, profile: join(run, 'profile'), shots: join(output, 'shots'), result: report }))
  const code = await new Promise((yes, no) => {
    const child = spawnElectron(executable, [resolve(root, 'tools/renderer-preview/english-layout-electron.mjs'), manifest], { cwd: root })
    const timer = setTimeout(() => { child.kill('SIGKILL'); no(new Error('英文排版离屏验证超时。')) }, 600000)
    child.once('error', error => { clearTimeout(timer); no(error) }); child.once('close', code => { clearTimeout(timer); yes(code) })
  })
  const result = await readFile(report, 'utf8').then(text => JSON.parse(text)).catch(() => ({ error: `Electron 退出码 ${code}，没有写出结果。` }))
  for (const [id, walked] of Object.entries(result.parts ?? {})) {
    for (const [label, walk] of id === 'narrow' && !walked.error ? Object.entries(walked).map(([w, v]) => [`narrow ${w}`, v]) : [[id, walked]]) {
      if (walk.error) { console.log(`✖ ${label} 没走完：${walk.error.split('\n')[0]}`); continue }
      console.log(`NATIVE-CASE english-layout ${label.replace(' ', '-')} ${walk.seconds}`)
      for (const f of walk.findings.filter(f => f.kind !== 'pending')) {
        console.log(`✖ ${label} ${f.kind} 「${f.text}」 在 ${f.where}${f.by ? `（被 ${f.by}）` : ''} 超出 ${f.over}px，第 ${f.step} 步`)
      }
      for (const url of walk.refused) console.log(`✖ ${label} 拦下了外部请求 ${url}`)
    }
  }
  if (!result.ok || code !== 0) throw new Error(`英文排版检查没通过：${result.error ?? '见上面各条'}；${report}`)
  console.log(`英文排版检查通过（${ids.join('、')}）：${output}`)
} finally {
  await server.close()
  await rm(run, { recursive: true, force: true })
}
