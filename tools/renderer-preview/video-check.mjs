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
// them on the Mac (video-smoke.mjs), so both run on the Macs.
const root = fileURLToPath(new URL('../../', import.meta.url)), args = process.argv.slice(2), frames = args.at(-1) === '--frames'
if (frames) args.pop()
if (args.length && (args.length !== 2 || args[0] !== '--port')) throw new Error('用法：node tools/renderer-preview/video-check.mjs --port 43397 [--frames]')
const port = args.length ? Number(args[1]) : 0, output = resolve(root, frames ? '.scratch/video-frames-check' : '.scratch/video-check')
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
  await writeFile(manifest, JSON.stringify({ ...fields, ...frames ? { videoFramesOnly: true } : { videosOnly: true } }))
  const name = frames ? '视频第一帧检查' : '视频原生回归'
  const code = await runWebKitSuite(manifest, { timeout: frames ? 120000 : 180000, late: `${name}超时。` })
  if (code !== 0) throw new Error(`${name}失败：${code}；${output}/result.json`)
  console.log(`${name}通过：${output}`)
} finally {
  try { await preview?.close() } finally { await rm(runtime, { recursive: true, force: true }) }
}
