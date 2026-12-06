import '../test-sandbox.mjs'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { spawnElectron } from '../electron-launch.mjs'
import { previewCacheDir } from './native-lane.mjs'
import { videoData } from './video-fixtures.js'
import { portVariable, readingParts } from '../ui-preview/readings-parts.mjs'

// A part of the new editor's interface (its name the first argument: navigation, quick-actions; see
// tools/ui-preview/readings-parts.mjs) in the product app, as `npm run dev` serves it on the test
// sandbox's data, against the readings of the old one's. Each theme's synthetic board holds the three
// shapes the old one was read on, written through the same operations route with its revision. Its
// port: HICANVAS_<NAME>_PORT, or the part's own.
const name = process.argv[2], part = readingParts[name]
if (!part) throw new Error(`不认识的界面部分：${name}。`)
const root = fileURLToPath(new URL('../../', import.meta.url)), output = join(root, `.scratch/${name}-check`)
const executable = process.env.HICANVAS_TEST_ELECTRON
if (!executable) throw new Error('先设置 HICANVAS_TEST_ELECTRON，复用已有 Electron。')
await access(executable, constants.X_OK); await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-')), report = join(output, 'result.json')
const server = await createServer({
  root, configFile: join(root, 'vite.config.js'), cacheDir: previewCacheDir(root, name), logLevel: 'warn',
  server: { port: Number(process.env[portVariable(name)] || part.port), strictPort: true, hmr: false, watch: null },
})
const geo = (id, x, y, props = {}) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { w: 160, h: 110, ...props } })
const shapes = [geo('a', 260, 220), geo('b', 520, 240, { color: 'blue', fill: 'solid' }), geo('c', 380, 430, { geo: 'ellipse' })]
// A part read with pictures (`photos`, #443) has two more below them, each with a file of its own (a
// picture made up here): one named with its kind's ending, one without.
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220"><rect width="320" height="220" fill="#7aa7d8"/>'
  + '<circle cx="90" cy="80" r="40" fill="#f4d35e"/></svg>'
const photos = [['probe-photo.svg', 760, 320, 220], ['Synthetic grid', 1120, 240, 165]].map(([name, x, w, h]) => ({
  type: 'insert_image', args: { x, y: 600, avoidOverlap: false },
  image: { src: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, name, w, h, mimeType: 'image/svg+xml' },
}))
// A part read with a video (`videos`, #443) has one below them: the renderer's synthetic colour grid,
// with a file of its own named with its kind's ending.
const videos = [{ type: 'put', record: { id: 'asset:probe-video', typeName: 'asset', type: 'video', meta: {},
  props: { src: videoData.mp4, name: 'probe-clip.mp4', w: 320, h: 180, mimeType: 'video/mp4', isAnimated: true } } },
{ type: 'create_shape', id: 'shape:probe-video', shapeType: 'video', x: 760, y: 600,
  props: { w: 320, h: 180, assetId: 'asset:probe-video', time: 0, playing: false, autoplay: false } }]
// A part read with pages (`pages`, #443) has a web page right of the shapes and a film below it,
// each made by the board's own HTML route (a file of its own), as hiCanvas makes them.
const style = 'body{margin:0;font:28px sans-serif;background:#f6efe2;color:#333}h1{margin:40px}'
const pages = [
  [`<!doctype html><html><head><meta charset="utf-8"><title>Probe page</title><style>${style}</style></head>`
    + '<body><h1>Probe page</h1><p style="margin:40px">Synthetic content.</p></body></html>', 300, 'probe-page.html'],
  ['<!doctype html><html><head><meta charset="utf-8"><title>Probe film</title><style>body{margin:0;background:#123;color:#fff;font:32px sans-serif}'
    + '</style></head><body><h1 style="margin:40px">Probe film</h1></body></html>', 650, 'probe-film.html', { cowartFilm: true, cowartFilmDuration: 3 }],
]
try {
  await server.listen()
  const base = `http://127.0.0.1:${server.config.server.port}`
  const api = async (path, method = 'GET', body) => {
    const response = await fetch(`${base}${path}`, {
      method, headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body),
    })
    const answer = await response.json()
    if (!response.ok) throw new Error(`${path}：${JSON.stringify(answer)}`)
    return answer
  }
  async function board(title) {
    const id = (await api('/api/conversations/open', 'POST', { createNew: true, title })).conversation.id
    const { revision } = await api(`/api/canvas?conversation=${id}`)
    const operations = [...shapes, ...part.photos ? photos : [], ...part.videos ? videos : []]
    let at = (await api(`/api/canvas/operations?conversation=${id}`, 'POST', { expectedRevision: revision, operations })).revision
    for (const [htmlContent, y, fileName, shapeMeta] of part.pages ? pages : []) {
      at = (await api(`/api/canvas/html?conversation=${id}`, 'POST', { expectedRevision: at, htmlContent, fileName, x: 1000, y,
        displayWidth: 400, displayHeight: 225, avoidOverlap: false, ...shapeMeta && { shapeMeta } })).revision
    }
    // A part that lays out more of its own (`board(api, id, revision)`, the slide sets' #443).
    if (part.board) await part.board(api, id, at)
    return id
  }
  const boards = { light: await board(`${part.name}检查（浅色）`), dark: await board(`${part.name}检查（深色）`) }
  const manifest = join(run, 'manifest.json')
  await writeFile(manifest, JSON.stringify({ part: name, base, boards, profile: join(run, 'profile'), result: report }))
  const code = await new Promise((yes, no) => {
    const child = spawnElectron(executable, [resolve(root, 'tools/renderer-preview/readings-electron.mjs'), manifest], { cwd: root })
    const timer = setTimeout(() => { child.kill('SIGKILL'); no(new Error(`${name} 离屏验证超时。`)) }, 240000)
    child.once('error', error => { clearTimeout(timer); no(error) }); child.once('exit', code => { clearTimeout(timer); yes(code) })
  })
  const result = await readFile(report, 'utf8').then(text => JSON.parse(text)).catch(() => ({ error: `Electron 退出码 ${code}，没有写出结果。` }))
  const differ = Object.entries(result.themes ?? {}).flatMap(([theme, { differences }]) =>
    differences.map(d => `${theme}${d.path}: ${JSON.stringify(d.actual)} ≠ 旧版 ${JSON.stringify(d.expected)}`))
  const problems = [result.error, ...(result.refused ?? []), ...differ].filter(Boolean)
  if (code !== 0) throw new Error(`${part.name}和旧版不一致，见 .scratch/${name}-check/result.json：\n${problems.join('\n')}`)
  console.log(`${part.name}和旧版一致：浅色、深色各走一遍同样的步骤，读数全部相等（有意不比的见 readings-parts.mjs）。`)
} finally { try { await server.close() } finally { await rm(run, { recursive: true, force: true }) } }
