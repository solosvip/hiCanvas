#!/usr/bin/env node
// Native checks: offscreen Electron driven with real input events, run one after another.
// Those marked cloud run on GitHub's Linux machines, split over several with --shard 2/4
// and balanced by the measured times in tools/native-check-times.json; the rest still
// run on the Mac that does the work, until they pass on Linux (#316). While working,
// --only runs the few a change touches. Each check's output and evidence stay under
// .scratch/native-checks and its own .scratch folder; only the results are printed.
import { spawn } from 'node:child_process'
import { appendFileSync, createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))

// [id, check file in tools/renderer-preview, arguments, runs in the cloud]; renderer-smoke
// is the browser regression. Not cloud yet: on Linux their text, pixels, Command key or
// captures differ from the Mac they were read on (#316). clip-visibility is not here: it
// compares with a copy from before its fix that is kept only locally, a one-time
// red-green proof rather than a regression.
const local = new Set(['text', 'text-format', 'typing', 'outlines', 'details', 'laser', 'renderer-smoke'])
export const nativeChecks = [
  ['selection-semantics'], ['outlines'], ['details'], ['theme'], ['image', 'image', ['--port']],
  ['text'], ['text-format', 'text', ['--format']], ['typing', 'text', ['--typing']],
  // The longest, in shares that can run on several machines at once.
  ['command-1', 'text', ['--command'], '1/3'], ['command-2', 'text', ['--command'], '2/3'], ['command-3', 'text', ['--command'], '3/3'],
  ['note'], ['minimap'], ['frame'], ['embeds'], ['bookmark-media'], ['shape-links'],
  ['connection-1', 'connection', [], '1/2'], ['connection-2', 'connection', [], '2/2'], ['eraser'],
  ['laser'], ['snapping'], ['draw'], ['video', 'video', ['--port']], ['copy-image'], ['print'], ['annotation'],
  ['slides'], ['actions'], ['focus'], ['clipboard'], ['control-clipboard'], ['record-conflicts'], ['resource-conflicts'],
  ['renderer-smoke'],
].map(([id, file = id, args = [], part]) => ({ id, file, args, part, cloud: !local.has(id) }))

// One port for all of them: they run one at a time.
const ports = ['SELECTION', 'DETAILS', 'OUTLINES', 'THEME', 'BOOKMARK_MEDIA', 'ACTION', 'ANNOTATION', 'CLIPBOARD', 'CONNECTION', 'CLIP',
  'EMBED', 'COPY_IMAGE', 'DRAW', 'ERASER', 'EXPORT', 'FLATTEN', 'SHAPE_LINK', 'LASER', 'PRINT', 'FRAME', 'MINIMAP', 'SLIDES', 'FOCUS',
  'SNAPPING', 'NOTE', 'TEXT', 'CONTROL_CLIPBOARD', 'RECORD_CONFLICTS', 'RESOURCE_CONFLICTS']
const system = process.platform === 'darwin' ? 'mac' : 'linux'
const logs = join(root, '.scratch/native-checks')
// The last lines of a failed check's output, without terminal colours.
const tail = id => readFileSync(join(logs, `${id}.log`), 'utf8').replace(/\x1b\[[0-9;]*m/g, '').trimEnd().split('\n').slice(-12).map(line => `    ${line.slice(0, 300)}`).join('\n')

function option(name) {
  const at = process.argv.indexOf(name)
  return at === -1 ? null : process.argv[at + 1]
}

// Longest first, each to the machine with the least so far.
export function shard(checks, times, index, count) {
  const loads = Array.from({ length: count }, () => ({ total: 0, ids: [] }))
  for (const check of [...checks].sort((a, b) => (times[b.id] ?? 60) - (times[a.id] ?? 60) || a.id.localeCompare(b.id))) {
    const least = loads.reduce((best, load) => load.total < best.total ? load : best)
    least.total += times[check.id] ?? 60; least.ids.push(check.id)
  }
  return checks.filter(check => loads[index - 1].ids.includes(check.id))
}

function chosen() {
  const only = option('--only'), part = option('--shard'), where = option('--where')
  if (where && !['cloud', 'local'].includes(where)) throw new Error('--where 只能是 cloud 或 local。')
  if (only) {
    const ids = only.split(','), unknown = ids.filter(id => !nativeChecks.some(check => check.id === id))
    if (unknown.length) throw new Error(`没有这些真机检查：${unknown.join('、')}`)
    return nativeChecks.filter(check => ids.includes(check.id))
  }
  const checks = where ? nativeChecks.filter(check => check.cloud === (where === 'cloud')) : nativeChecks
  if (!part) return checks
  const [index, count] = part.split('/').map(Number)
  if (!(count >= 1 && index >= 1 && index <= count)) throw new Error('--shard 写成「第几份/共几份」，比如 2/4。')
  // Seconds each took on one of GitHub's Linux machines, where the shards run.
  const times = JSON.parse(readFileSync(join(root, 'tools/native-check-times.json'), 'utf8'))
  return shard(checks, times, index, count)
}

// Its output goes to its own file: some checks print what cuts GitHub's log short.
function run(check, env) {
  const script = check.id === 'renderer-smoke' ? 'tools/renderer-smoke.mjs' : `tools/renderer-preview/${check.file}-check.mjs`
  const args = check.args.flatMap(arg => arg === '--port' ? [arg, env.HICANVAS_NATIVE_PORT] : [arg])
  const started = performance.now()
  return new Promise(resolve => {
    const log = createWriteStream(join(logs, `${check.id}.log`))
    const child = spawn(process.execPath, [script, ...args], { cwd: root, env: { ...env, ...check.part && { HICANVAS_NATIVE_PART: check.part } }, stdio: ['ignore', 'pipe', 'pipe'] })
    child.stdout.pipe(log, { end: false }); child.stderr.pipe(log, { end: false })
    // A check that hangs is a failure, not a stuck machine.
    const timer = setTimeout(() => child.kill('SIGKILL'), 10 * 60 * 1000)
    const done = code => { clearTimeout(timer); log.end(); resolve({ id: check.id, code, seconds: Math.round((performance.now() - started) / 1000) }) }
    child.once('error', error => { log.write(`${error.stack}\n`); done(1) })
    child.once('close', code => done(code ?? 1))
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const checks = chosen()
  if (process.argv.includes('--list')) { console.log(checks.map(check => check.id).join(' ')); process.exit(0) }
  const port = option('--port') || '43394'
  const electron = process.env.HICANVAS_TEST_ELECTRON || join(root, 'node_modules/electron/dist', readFileSync(join(root, 'node_modules/electron/path.txt'), 'utf8').trim())
  const env = { ...process.env, HICANVAS_TEST_ELECTRON: electron, HICANVAS_NATIVE_PORT: port, ...Object.fromEntries(ports.map(name => [`HICANVAS_${name}_PORT`, port])) }
  const results = []
  mkdirSync(logs, { recursive: true })
  for (const check of checks) {
    const result = await run(check, env)
    results.push(result)
    writeFileSync(join(logs, 'results.json'), JSON.stringify({ system, results }, null, 2))
    console.log(`NATIVE ${result.id} ${result.code === 0 ? '通过' : '失败'} ${result.seconds} 秒`)
    if (result.code !== 0) console.log(`${tail(result.id)}\n    （全部输出：.scratch/native-checks/${result.id}.log）`)
  }
  const failed = results.filter(result => result.code !== 0)
  console.log(`\n真机检查 ${results.length} 项，失败 ${failed.length} 项，共 ${results.reduce((sum, result) => sum + result.seconds, 0)} 秒。`)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `| 检查 | 结果 | 秒 |\n| --- | --- | --- |\n${results.map(r => `| ${r.id} | ${r.code === 0 ? '通过' : '**失败**'} | ${r.seconds} |`).join('\n')}\n`)
  process.exitCode = failed.length ? 1 : 0
}
