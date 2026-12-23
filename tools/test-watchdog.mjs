// #248：Node 24 的测试子进程偶尔在退出时与 V8 后台线程互等，CPU 为 0，永远不结束；
// --test-timeout 只管单项测试，管不到「测试都跑完、进程退不出去」。
// 每个测试进程由 test-watchdog-preload.mjs 登记，本模块在测试入口进程里轮询并结束卡死者。
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'

// 依据：退出阶段正常为毫秒级，30 秒只会是卡死。2026-11-29 完整检查实测最慢的测试文件
// （tools/check.test.mjs）约 16 秒，300 秒是它的近 20 倍，给更慢的 CI 机器留余量；
// 每次检查会报最慢文件的用时，接近上限时再调。
const EXIT_LIMIT_MS = 30_000, FILE_LIMIT_MS = 300_000, POLL_MS = 250
const limit = (value, fallback) => Number(value) > 0 ? Math.min(Number(value), fallback) : fallback
export const watchdogLimits = env => ({
  exit: limit(env.HICANVAS_TEST_EXIT_LIMIT_MS, EXIT_LIMIT_MS),
  file: limit(env.HICANVAS_TEST_FILE_LIMIT_MS, FILE_LIMIT_MS),
})

const alive = pid => { try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' } }
// 结束前再核对一次父进程：登记之后编号可能已经归了别的程序。
function owned(pid, runner) {
  try { return Number(execFileSync('/bin/ps', ['-o', 'ppid=', '-p', String(pid)], { encoding: 'utf8' })) === runner } catch { return false }
}

export function createTestWatchdog(env = process.env) {
  const limits = watchdogLimits(env), directory = mkdtempSync(join(tmpdir(), 'hicanvas-watch-'))
  // `stuck`: test files killed after all their tests ran, for run-tests.mjs to run again.
  const known = new Map(), failures = [], stuck = [], times = []
  let runner, timer
  // 时间取标记文件的修改时间：很快结束的文件在两次轮询之间就退出了，也能算进最慢文件。
  function scan() {
    let names
    try { names = readdirSync(directory) } catch { return }
    for (const name of names.filter(item => item.endsWith('.start'))) {
      const pid = Number(name.slice(0, -6)), path = join(directory, name), exitPath = join(directory, `${pid}.exit`)
      let info = known.get(pid)
      try {
        if (!info) {
          const source = readFileSync(path, 'utf8')
          known.set(pid, info = { source, file: relative(process.cwd(), source), start: statSync(path).mtimeMs })
        }
        if (info.exit === undefined && names.includes(`${pid}.exit`)) info.exit = statSync(exitPath).mtimeMs
      } catch (error) { if (error.code === 'ENOENT') continue; throw error }
      if (!alive(pid)) {
        const elapsed = (info.exit ?? Date.now()) - info.start
        if (pid !== runner) times.push({ file: info.file, seconds: Math.round(elapsed / 100) / 10 })
        rmSync(path, { force: true }); rmSync(exitPath, { force: true }); known.delete(pid)
        continue
      }
      const now = Date.now(), exiting = info.exit !== undefined && now - info.exit > limits.exit
      if (info.killed || !exiting && (info.exit !== undefined || pid === runner || now - info.start <= limits.file)) continue
      if (pid !== runner && !owned(pid, runner)) continue
      const file = pid === runner ? '测试运行器' : info.file
      const message = exiting
        ? `看门狗：${file} 的测试已跑完，但进程卡在退出阶段超过 ${limits.exit / 1000} 秒，已结束它。`
        : `看门狗：${file} 超过单个文件时限 ${limits.file / 1000} 秒仍未结束，已结束它。本次检查不通过；先单独重跑该文件。`
      failures.push(message); console.error(message); info.killed = true
      if (exiting && pid !== runner) stuck.push(resolve(info.source))
      try { process.kill(pid, 'SIGKILL') } catch (error) { if (error.code !== 'ESRCH') throw error }
    }
  }
  return {
    env: { HICANVAS_TEST_WATCH: directory },
    start(pid) { runner = pid; timer = setInterval(scan, POLL_MS); timer.unref() },
    stop() {
      clearInterval(timer); scan()
      rmSync(directory, { recursive: true, force: true })
      // 每个文件的用时，最慢的在前：从进程登记到开始退出，不含 Node 启动。供调整时限、给几台机器分份时看。
      return { failures, stuck, times: times.sort((a, b) => b.seconds - a.seconds || a.file.localeCompare(b.file)), limits }
    },
  }
}
