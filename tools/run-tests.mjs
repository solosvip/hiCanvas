#!/usr/bin/env node
import './cloud-only.mjs'
import { spawn } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTestWatchdog } from './test-watchdog.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const requested = process.argv.slice(2)
if (requested.some(file => file.startsWith('-'))) throw new Error('测试入口只接受测试文件路径，不接受跳过或筛选选项。')
const files = [...new Set(requested.length ? requested.map(file => resolve(file)) :
  ['tools', 'server'].flatMap(dir => readdirSync(resolve(root, dir))
    .filter(file => file.endsWith('.test.mjs')).map(file => resolve(root, dir, file))))].sort()
if (!files.length) throw new Error('没有发现测试文件。')
let child

// One run of the given files under the watchdog; the reporter leaves its verdict in a file.
function run(list) {
  const watchdog = createTestWatchdog(), scratch = mkdtempSync(join(tmpdir(), 'hicanvas-tests-'))
  const verdictFile = join(scratch, 'verdict.json')
  // Always in development, as `npm run dev` serves the app: the MIT store then freezes what it is
  // given, so code that changes an object after handing it to a store fails here too (#412).
  const env = {
    ...process.env, NODE_ENV: 'development', ...watchdog.env, HICANVAS_TEST_ENTRY_FILES: JSON.stringify(list), HICANVAS_TEST_RESULT_FILE: verdictFile,
  }
  delete env.NODE_TEST_CONTEXT // 回归测试可以创建独立运行器，不能继承当前 worker 标记。
  delete env.HICANVAS_TESTS_AT_ONCE
  child = spawn(process.execPath, [
    '--import', resolve(root, 'tools/test-sandbox.mjs'),
    '--import', resolve(root, 'tools/test-report-preload.mjs'),
    '--import', resolve(root, 'tools/test-watchdog-preload.mjs'),
    // As many files at once as there are cores: by itself Node leaves one idle, a quarter of a cloud machine (#906). Fewer
    // where other things run beside them (run-native-checks.mjs).
    '--test', '--test-force-exit', '--test-timeout=15000', `--test-concurrency=${process.env.HICANVAS_TESTS_AT_ONCE || availableParallelism()}`,
    `--test-reporter=${resolve(root, 'tools/test-reporter.mjs')}`, ...list,
  ], { cwd: root, env, stdio: 'inherit' })
  watchdog.start(child.pid)
  return new Promise(done => {
    let failed = false
    child.once('error', error => { console.error(error); failed = true })
    child.once('exit', (code, signal) => {
      const { failures, stuck, times: [slowest, ...others], limits } = watchdog.stop(), long = others.filter(one => one.seconds >= 2)
      let verdict = null
      try { verdict = JSON.parse(readFileSync(verdictFile, 'utf8')) } catch { /* 报告器没写完：当作不能重跑。 */ }
      rmSync(scratch, { recursive: true, force: true })
      if (slowest) console.log(`看门狗：最慢的测试文件是 ${slowest.file}，约 ${slowest.seconds} 秒（单个文件时限 ${limits.file / 1000} 秒）。`)
      if (long.length) console.log(`其余两秒以上的：${long.map(one => `${one.file} ${one.seconds}`).join('、')}`)
      // 再报一次：单个文件的提示会淹没在后面的测试结果里。
      if (failures.length) console.error(`\n${failures.join('\n')}`)
      done({ passed: !failed && !signal && !failures.length && code === 0, failures, stuck, signal, verdict })
    })
  })
}

// Node 24 now and then hangs a test process after its tests have all run (#248, #388).
// When that is the only thing wrong, those files run once more on their own; a run the
// watchdog ended never passes by itself, and any other failure fails as it is.
function onlyStuckAtExit({ failures, stuck, signal, verdict }) {
  const killed = new Set(stuck)
  return !signal && stuck.length > 0 && failures.length === stuck.length && verdict?.summarized
    && verdict.broken.length === 0 && verdict.failedFiles.every(file => killed.has(file))
}

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal))

const first = await run(files)
let passed = first.passed
if (!passed && onlyStuckAtExit(first)) {
  const names = first.stuck.map(file => relative(process.cwd(), file)).join('、')
  console.error(`\n看门狗：${names} 的测试全部通过，只是进程卡在退出阶段（#248），自动单独重跑一次：\n`)
  passed = (await run(first.stuck)).passed
  console.error(passed
    ? `\n看门狗：重跑通过，本次检查通过；卡住的那次照样记在上面。`
    : `\n看门狗：重跑仍不通过，本次检查不通过；单独也卡住，就按真实问题排查。`)
}
process.exitCode = passed ? 0 : 1
