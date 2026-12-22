import { lstat, realpath } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url))
export const benchmarkViewport = Object.freeze({ width: 1280, height: 800 })
// Timed gestures send pointer or wheel input at inputRate, twice a 60 Hz frame clock (#188). At the frame
// rate itself it beats against the clock: where the sender's phase lands decides whether each frame gets
// one new input or none (two then merge into the next frame), and samples fell to 30–37 FPS with nothing
// slower to draw. Twice it, every frame has new input whatever the phase.
export const inputRate = 120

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
