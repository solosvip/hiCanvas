import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
const exec = promisify(execFile)

// 换了版本的应用不沿用还在跑的另一版后台（#601）：关窗口不关后台，装上另一版再打开时，那个后台还开着
// 旧的程序文件。这里问清它是哪一版，请它退出（0.0.319 起它会先做完手上的生图再退），等它退干净再起自己的。

// 后台自己报的版本和进程号；0.0.318 及更早不报，得到空对象。
export async function serviceVersion(base) {
  try {
    const response = await fetch(new URL('/api/service', base), { signal: AbortSignal.timeout(1000) })
    const found = response.ok ? await response.json() : null
    return found?.name === 'hiCanvas' && typeof found.version === 'string' ? found : {}
  } catch { return {} }
}

// 桌面应用（'different'）遇到不同的版本就换，退回旧版时也换；MCP（'older'）只换比自己旧的，
// 免得开发目录里的 MCP 和装好的应用来回换。不给自己的版本就照旧沿用。
export function shouldReplace(found, own, policy) {
  if (!own || !policy) return false
  if (!found.version) return true
  return policy === 'different' ? found.version !== own : compareVersions(found.version, own) < 0
}

export function compareVersions(a, b) {
  const left = a.split('.').map(Number), right = b.split('.').map(Number)
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] || 0) - (right[i] || 0)
    if (difference) return Math.sign(difference)
  }
  return 0
}

// 要换掉的后台是哪个进程：它报了进程号就用；不报的按端口找，认出是 hiCanvas 的后台才算，
// 认不出（比如开发时的 Vite 服务）答 null，照旧沿用它。
export async function otherServiceProcess(base, found, { processes = systemProcesses } = {}) {
  if (found.pid) return found.pid
  const pid = await processes.listening(Number(base.port || 80))
  return pid && hiCanvasService(await processes.command(pid)) ? pid : null
}

// 请它退出（它先做完手上的生图），等它退干净；超时报错，不另起一个。
export async function retireProcess(pid, { processes = systemProcesses, retireWait = 10 * 60_000 } = {}) {
  processes.signal(pid, 'SIGTERM')
  const deadline = Date.now() + retireWait
  while (processes.alive(pid)) {
    if (Date.now() >= deadline) throw new Error('上一版的 hiCanvas 后台还在做完手上的生图，稍后再打开 hiCanvas。')
    await delay(100)
  }
}

// 装好的应用里是 runtime/service.mjs，项目目录里是 bin/hicanvas-service.mjs。
const hiCanvasService = command => /(^|\/)(runtime\/service|bin\/hicanvas-service)\.mjs$/.test(String(command || '').trim())

// Mac 上用完整路径：被 AI 客户端拉起的 MCP 拿到的 PATH 可能没有 /usr/sbin。
const tool = name => process.platform === 'darwin' ? { lsof: '/usr/sbin/lsof', ps: '/bin/ps' }[name] : name
export const systemProcesses = {
  async listening(port) {
    const { stdout } = await exec(tool('lsof'), ['-nP', `-tiTCP:${port}`, '-sTCP:LISTEN']).catch(() => ({ stdout: '' }))
    return Number(stdout.split('\n')[0]) || null
  },
  async command(pid) {
    const { stdout } = await exec(tool('ps'), ['-o', 'command=', '-p', String(pid)]).catch(() => ({ stdout: '' }))
    return stdout.trim()
  },
  signal: (pid, signal) => process.kill(pid, signal),
  alive(pid) {
    try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' }
  },
}
