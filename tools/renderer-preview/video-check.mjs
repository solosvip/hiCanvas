import '../test-sandbox.mjs'
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startInteractionPreview } from './service.mjs'
import { runWebKitSuite } from './webkit-process.mjs'
import { base64 as mp4 } from './video-data-grid-mp4.js'
import { base64 as webm } from './video-data-grid-webm.js'
import { base64 as portrait } from './video-data-portrait-mp4.js'

// In WebKit (#622). With --frames only the first frames of paused videos (#661): the engine the app
// ships in draws one only when asked. The rest works the video's own controls by where WebKit puts
// them on the Mac (video-smoke.mjs), so both run on the Macs. With --board what the board does round
// videos, their removal and what lies over them, which needs no Mac (#918).
const root = fileURLToPath(new URL('../../', import.meta.url)), args = process.argv.slice(2)
// What each of them is called, keeps its output under, and tells the page to run (./native-suites.mjs).
const kinds = {
  '--frames': { name: '视频第一帧检查', folder: 'video-frames-check', flag: 'videoFramesOnly' },
  '--board': { name: '视频在画板上的回归', folder: 'video-board-check', flag: 'videoBoardOnly' },
}
const asked = Object.hasOwn(kinds, args.at(-1)) ? args.pop() : null
const { name, folder, flag } = kinds[asked] ?? { name: '视频原生回归', folder: 'video-check', flag: 'videosOnly' }
if (args.length && (args.length !== 2 || args[0] !== '--port')) {
  throw new Error('用法：node tools/renderer-preview/video-check.mjs --port 43397 [--frames|--board]')
}
const port = args.length ? Number(args[1]) : 0, output = resolve(root, '.scratch', folder)
await mkdir(output, { recursive: true })
const runtime = await mkdtemp(join(output, 'runtime-'))
let preview
try {
  const files = {}
  for (const [key, bytes, ext] of [['mp4', Buffer.from(mp4, 'base64'), 'mp4'], ['webm', Buffer.from(webm, 'base64'), 'webm'], ['portrait', Buffer.from(portrait, 'base64'), 'mp4'], ['bad', Buffer.from('broken video'), 'mp4']]) {
    files[key] = join(runtime, `${key}.${ext}`); await writeFile(files[key], bytes)
  }
  // A QuickTime-branded ISO media fixture with the same locally encoded frames.
  const mov = Buffer.from(mp4, 'base64'); mov.write('qt  ', 8, 'ascii')
  files.mov = join(runtime, 'grid.mov'); await writeFile(files.mov, mov)
  if (process.env.HICANVAS_VIDEO_SEEK_LARGE) {
    const { scratchPath } = await import('../perf/config.mjs')
    files.large = await scratchPath(process.env.HICANVAS_VIDEO_SEEK_LARGE)
  }
  preview = await startInteractionPreview({ port, dataDir: join(runtime, 'data'), watch: false })
  const manifest = join(runtime, 'manifest.json')
  const fields = { url: preview.url, output, result: join(output, 'result.json'), videoFiles: files }
  await writeFile(manifest, JSON.stringify({ ...fields, [flag]: true }))
  const code = await runWebKitSuite(manifest, { timeout: asked === '--frames' ? 120000 : 180000, late: `${name}超时。` })
  if (code !== 0) throw new Error(`${name}失败：${code}；${output}/result.json`)
  console.log(`${name}通过：${output}`)
} finally {
  try { await preview?.close() } finally { await rm(runtime, { recursive: true, force: true }) }
}
