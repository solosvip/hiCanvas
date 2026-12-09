// The switch's formal performance measurement (#585, 架构说明.md section 8 item 5), run only
// in a window the machine can give it. The user chose on 2026-12-08 how that window is found,
// and this file is where those rules live, so no one has to remember them:
//  - start only when the 1-minute load is at most 12;
//  - a batch with any sample that started above 15 does not count, and the wait starts again;
//  - queue on the machine's whiteboard and yield to the heavy runs it names (tools/native-lease.mjs);
//  - after two days without such a window stop and say so, so the user can give it a night.
// One batch is both tools, each alternating old and new three rounds: tools/perf-baseline.mjs
// (500, 2000 and 5000 mixed elements) and tools/perf/strokes.mjs (strokes, #96). It builds first,
// keeps its data and reports under this worktree's .scratch/perf-acceptance/, and writes
// summary.md for the ticket. Exit 0: all within budget; 1: measured, something over budget;
// 3: no window in time. --try measures 500 elements once, to see the chain work; it never counts.
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

export const rules = Object.freeze({ startLoad: 12, voidLoad: 15, giveUpHours: 48, pollSeconds: 60 })

// Samples that started above the limit, or whose load was not recorded: either way the batch
// cannot show that the machine was quiet.
export const voidedSamples = (samples, limit = rules.voidLoad) => samples
  .filter(sample => !(Number(sample.loadBefore?.[0]) <= limit))
  .map(sample => ({ renderer: sample.renderer, count: sample.count, repeat: sample.repeat, load: sample.loadBefore?.[0] ?? null }))

// Waits until the load is at most the start limit; false once the deadline has passed.
export async function waitForQuiet({
  load = () => os.loadavg()[0], sleep = ms => delay(ms), now = Date.now, deadline,
  limit = rules.startLoad, pollMs = rules.pollSeconds * 1000, log = console.log,
}) {
  for (let told = false; ;) {
    const current = load()
    if (current <= limit) return true
    if (now() >= deadline) return false
    if (!told) { log(`机器负载 ${current.toFixed(1)}，超过 ${limit}，等它降下来…`); told = true }
    await sleep(pollMs)
  }
}

const percent = value => typeof value === 'number' ? `${(value * 100).toFixed(1)}%` : '—'
// A batch counts only if each tool called its own report formal: two production hosts, every size, three rounds.
export const informalReports = results => results.filter(({ report }) => report.metadata?.formal !== true).map(({ title }) => title)

export function summaryTable(title, report) {
  const rows = (report.comparisons || []).map(item => {
    const ratios = [item.openRatio, item.panPaintRatio, item.zoomPaintRatio, item.dragPaintRatio].map(percent)
    return `| ${item.count} | ${ratios.join(' | ')} | ${item.pass ? '达标' : '不达标'} | ${item.basis || ''} |`
  })
  const head = ['| 规模 | 打开（≤110%） | 平移（≥90%） | 缩放（≥90%） | 拖动（≥90%） | 结论 | 依据 |', '| --- | --- | --- | --- | --- | --- | --- |']
  return [`### ${title}`, '', ...head, ...rows].join('\n')
}

const option = (args, name, fallback) => { const at = args.indexOf(name); return at < 0 ? fallback : args[at + 1] }
const evidence = /(?:原始样本、画面与环境记录|笔迹证据)：(.+)$/m

// Runs one of the measuring tools with this very Node; they start Electron themselves.
function runTool(args, { cwd, env }) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }), out = []
    for (const stream of [child.stdout, child.stderr]) stream.on('data', part => { out.push(part); process.stdout.write(part) })
    child.once('error', reject)
    child.once('close', code => resolve({ code, out: Buffer.concat(out).toString() }))
  })
}

async function main(args) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..'), { localConfig, holdMachine } = await import('./native-lease.mjs')
  const { mainScratch } = await import('./scratch-prune.mjs')
  const config = localConfig(mainScratch(root))
  const port = Number(option(args, '--port', 43392)), previewPort = Number(option(args, '--preview-port', 43393))
  const deadline = Date.now() + Number(option(args, '--hours', rules.giveUpHours)) * 3600_000
  const trial = args.includes('--try'), sizes = trial ? ['--sizes', '500', '--runs', '1'] : []
  const base = join(root, '.scratch/perf-acceptance'), data = join(base, 'data')
  const env = { ...process.env, HICANVAS_TEST_ELECTRON: process.env.HICANVAS_TEST_ELECTRON || config.electron }
  const folders = [['PROJECT', 'project'], ['CANVAS', 'canvas'], ['SETTINGS', 'settings'], ['DESKTOP_CONFIG', 'desktop']]
  for (const [name, folder] of folders) {
    env[`HICANVAS_${name}_DIR`] = join(data, folder); mkdirSync(env[`HICANVAS_${name}_DIR`], { recursive: true })
  }
  const jobs = [
    ['混合元素（perf-baseline）', ['tools/perf-baseline.mjs', '--renderer', 'both']],
    ['笔迹（strokes）', ['tools/perf/strokes.mjs']],
  ]
  for (let batch = 1; ; batch++) {
    if (!await waitForQuiet({ deadline })) {
      console.log(`等了 ${rules.giveUpHours} 小时，没有负载不超过 ${rules.startLoad} 的时段。按约定请用户给一个夜里的时段（#585）。`)
      return 3
    }
    const release = await holdMachine({
      config, name: 'hiCanvas 性能正式测量', resources: ['hiCanvas 全量检查', `hiCanvas 端口 ${port}-${previewPort}`],
      ports: [port, previewPort], minutes: 60, note: '切换前正式性能测量 #585',
    })
    try {
      if (os.loadavg()[0] > rules.startLoad) { console.log('排到时负载又上去了，回去等。'); continue }
      execFileSync('npm', ['run', '-s', 'build'], { cwd: root, stdio: 'ignore' })
      const results = []
      for (const [title, job] of jobs) {
        const note = `#585 第 ${batch} 批，开跑前负载 ${os.loadavg()[0].toFixed(1)}`
        const ports = ['--port', String(port), '--preview-port', String(previewPort)]
        const { code, out } = await runTool([...job, ...sizes, ...ports, '--load-note', note], { cwd: root, env })
        const folder = evidence.exec(out)?.[1]?.trim()
        if (!folder) throw new Error(`${title} 没有产出报告（退出码 ${code}）。`)
        results.push({ title, folder, report: JSON.parse(readFileSync(join(folder, 'report.json'), 'utf8')) })
      }
      const voided = results.flatMap(({ title, report }) => voidedSamples(report.samples || []).map(sample => ({ title, ...sample })))
      if (voided.length) { console.log(`第 ${batch} 批作废：有样本开跑前负载超过 ${rules.voidLoad}：${JSON.stringify(voided)}`); continue }
      const informal = trial ? [] : informalReports(results)
      if (informal.length) throw new Error(`${informal.join('、')} 的报告不是正式对照（要两边都是正式构建、三档三轮完整），这一批不能当正式结果。`)
      const passed = results.every(({ report }) => (report.comparisons || []).every(item => item.pass))
      const out = join(base, new Date().toISOString().replace(/[:.]/g, '-')); mkdirSync(out, { recursive: true })
      const tables = results.flatMap(({ title, folder, report }) => [summaryTable(title, report), '', `证据：${folder}`, ''])
      const kind = trial ? '试跑，不算正式' : `第 ${batch} 批`
      const text = [`## 正式性能测量（${kind}，${passed ? '全部达标' : '有不达标'}）`, '', ...tables].join('\n')
      writeFileSync(join(out, 'summary.md'), text); console.log(text)
      return passed ? 0 : 1
    } finally { release() }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2))
