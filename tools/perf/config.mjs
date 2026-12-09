import { lstat, mkdir, realpath } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url))
export const directoryVariables = ['HICANVAS_PROJECT_DIR', 'HICANVAS_CANVAS_DIR', 'HICANVAS_SETTINGS_DIR', 'HICANVAS_DESKTOP_CONFIG_DIR']
export const benchmarkViewport = Object.freeze({ width: 1280, height: 800 })
// Offscreen windows draw at frameRate; timed gestures send pointer or wheel input at inputRate (#188).
// Input at the frame rate itself beats against the frame clock: where the sender's phase lands
// decides whether each frame gets one new input or none (two then merge into the next frame),
// and either version fell to 30–37 FPS in some samples with nothing slower to draw. Twice the
// frame rate gives every frame new input whatever the phase; frame-probe.mjs rejects samples
// in which frames still went without it.
export const frameRate = 60
export const inputRate = 2 * frameRate

function childOf(parent, child) {
  const part = relative(parent, child)
  return part && part !== '..' && !part.startsWith(`..${sep}`) && !isAbsolute(part)
}

// Validate every existing ancestor before creating anything. Lexical checks alone
// would let a symlink under .scratch reach the user's real documents.
export async function scratchPath(path, root = repositoryRoot) {
  const project = await realpath(root)
  const scratch = resolve(project, '.scratch')
  const target = resolve(path)
  if (!isAbsolute(path) || !childOf(scratch, target)) throw new Error(`必须是本 worktree .scratch 下的绝对路径：${path}`)
  let ancestor = target
  while (ancestor !== project) {
    try {
      const info = await lstat(ancestor)
      if (info.isSymbolicLink()) throw new Error(`隔离目录禁止符号链接：${ancestor}`)
      const physical = await realpath(ancestor)
      if (physical !== scratch && !childOf(scratch, physical)) throw new Error(`隔离目录越界：${ancestor}`)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    ancestor = dirname(ancestor)
  }
  return target
}

export async function isolatedDirectories(env = process.env, root = repositoryRoot) {
  const paths = {}
  for (const name of directoryVariables) {
    if (!env[name]) throw new Error(`拒绝启动：未显式设置 ${name}`)
    paths[name] = await scratchPath(env[name], root)
  }
  return paths
}

export async function makeDirectories(paths) {
  for (const path of Object.values(paths)) await mkdir(path, { recursive: true })
}

export function checkedDash(dash = 'solid') {
  if (!['solid', 'draw'].includes(dash)) throw new Error('线型 dash 需要 solid 或 draw。')
  return dash
}

// A port the measurement may use: one asked for on purpose, never the board service's own.
export function checkedPort(port) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || [43218, 43219].includes(port)) throw new Error('显式指定已登记的端口（不能用 43218、43219）。')
  return port
}

export function checkedDuration(durationMs) {
  if (!Number.isInteger(durationMs) || durationMs < 500 || durationMs > 30000) throw new Error('duration-ms 需要 500–30000。')
  return durationMs
}

// #587: the old editor is gone, so only the new one is measured. What it was measured against
// before the switch is #585's formal run; a pair asked for now is refused, not left to time out
// waiting for the old editor's page.
export const oldEditorGone = '旧编辑器已拿掉（#587），只能量新版（--renderer preview）；新旧对照以 #585 的正式测量为准。'

export function parseOptions(args, env = process.env) {
  const options = {
    sizes: [500, 2000, 5000], runs: 3, durationMs: 2500, port: Number(env.HICANVAS_PORT), renderer: 'preview', previewMode: 'editor',
    workload: 'canvas', dash: 'solid', output: '.scratch/perf-results', loadNote: '未注明其他任务负载', videos: 0, videoPlayback: 'one',
  }
  const names = {
    '--sizes': 'sizes', '--runs': 'runs', '--duration-ms': 'durationMs', '--port': 'port', '--preview-port': 'previewPort',
    '--renderer': 'renderer', '--preview-mode': 'previewMode', '--workload': 'workload', '--dash': 'dash', '--videos': 'videos',
    '--video-playback': 'videoPlayback', '--output': 'output', '--load-note': 'loadNote',
  }
  for (let i = 0; i < args.length; i += 2) {
    const key = names[args[i]], value = args[i + 1]
    if (!key || !value || value.startsWith('--')) throw new Error(`无效参数：${args[i]}`)
    const numeric = ['runs', 'durationMs', 'port', 'previewPort', 'videos'].includes(key)
    options[key] = key === 'sizes' ? value.split(',').map(Number) : numeric ? Number(value) : value
  }
  checkedDash(options.dash)
  if (!['editor', 'renderer'].includes(options.previewMode)) throw new Error('preview-mode 需要 editor 或 renderer。')
  if (!['canvas', 'handles'].includes(options.workload)) throw new Error('workload 需要 canvas 或 handles。')
  if (options.workload === 'handles' && (options.sizes.length !== 1 || options.sizes[0] !== 5000)) throw new Error('手柄测量只使用5000档。')
  if (options.workload === 'handles' && options.previewMode !== 'editor') throw new Error('手柄测量需要真实编辑器。')
  // #181: 5000 elements with three videos, the same ones on both sides (see playingVideos).
  if (![0, 3].includes(options.videos)) throw new Error('videos 只能是 0 或 3。')
  if (!['one', 'default'].includes(options.videoPlayback)) throw new Error('video-playback 需要 one 或 default。')
  if (options.videos && (options.workload !== 'canvas' || options.sizes.length !== 1 || options.sizes[0] !== 5000)) throw new Error('视频对照只用5000档平移缩放拖动。')
  if (!options.sizes.length || options.sizes.some(n => !Number.isInteger(n) || n < 10 || n > 10000) || new Set(options.sizes).size !== options.sizes.length) throw new Error('sizes 需要不重复的整数（10–10000）。')
  if (!Number.isInteger(options.runs) || options.runs < 1 || options.runs > 20) throw new Error('runs 需要 1–20。正式基线至少 3 次。')
  checkedDuration(options.durationMs)
  checkedPort(options.port)
  if (['legacy', 'both'].includes(options.renderer)) throw new Error(oldEditorGone)
  if (options.renderer !== 'preview') throw new Error('renderer 只能是 preview。')
  if (!Number.isInteger(options.previewPort) || options.previewPort < 43300 || options.previewPort > 65535 || options.previewPort === options.port) {
    throw new Error('显式指定不同的预览端口（43300–65535）。')
  }
  if (options.sizes.some(n => ![500, 2000, 5000].includes(n))) throw new Error('新预览只支持 500、2000、5000 三档规模。')
  return options
}

// How many of the videos must be playing while a sample is measured, or null when the
// renderer is left to its own default and the count is only recorded. The new renderer
// plays one at a time (#186); legacy plays all, so the formal run pauses the others there.
export function playingVideos({ videos, videoPlayback }, renderer) {
  if (!videos) return 0
  return videoPlayback === 'one' || renderer === 'preview' ? 1 : null
}

export function measurementPlan({ renderer, sizes, runs }) {
  const renderers = renderer === 'both' ? ['legacy', 'preview'] : [renderer]
  return Array.from({ length: runs }, (_, i) => sizes.flatMap(count => renderers.map(renderer => ({ renderer, count, repeat: i + 1 })))).flat()
}

export const measuredPhases = options => options.workload === 'handles' ? ['resize'] : ['pan', 'zoom', 'drag']

export function median(values) {
  if (!values.length || values.some(n => !Number.isFinite(n))) throw new Error('中位数需要非空的有限数值。')
  const sorted = values.toSorted((a, b) => a - b), mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function summarizeFrames(timestamps, start, end) {
  if (!(end > start)) throw new Error('帧采样时段无效。')
  const times = timestamps.filter(t => t >= start && t <= end)
  const intervals = [...times.map((t, i) => t - (i ? times[i - 1] : start)), end - (times.at(-1) ?? start)].toSorted((a, b) => a - b)
  return { frames: times.length, elapsedMs: end - start, fps: times.length * 1000 / (end - start), p95FrameMs: intervals[Math.ceil(intervals.length * .95) - 1], maxFrameMs: intervals.at(-1) }
}

export function phaseChanged(name, before, after, zoomRange) {
  if (name === 'pan') return Math.hypot(after.camera.x - before.camera.x, after.camera.y - before.camera.y) > 1
  // Relative zoom works at every fixture scale; a completed round trip is also
  // real input even if its endpoint nearly equals the starting camera.
  if (name === 'zoom') return Math.abs(after.camera.z / before.camera.z - 1) > .001 || zoomRange.max / zoomRange.min > 1.001
  return Math.hypot(after.shape.x - before.shape.x, after.shape.y - before.shape.y) > 1
}
