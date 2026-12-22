// Keeps the main checkout's .scratch from growing without end (#325). On 2026-12-02 the
// user chose that it is cleared by these rules, without being asked each time:
//  1. a run of an old-version observation (<name>-observation/runs/<run>) goes once it is
//     older than 7 days and nothing on main names it;
//  2. the evidence of a ticket (证据/<name>-<number>) and its own folder or file
//     (<name>-<number>…) go once that issue or pull request is closed;
//  3. whatever main names, is newer than 7 days, belongs to an open ticket or has no ticket
//     number in its name stays.
// Added with #474: 4. the evidence a failed local native check left (native-failures/<run>,
//     tools/native-failures.mjs) goes once it is older than 14 days.
// The merge command runs it after a merge, and local native checks beside them, at most once a day
// between them, and print what went (--daily, tools/merge-pr.mjs, tools/run-native-checks.mjs); run
// without options it clears now, with --dry it only lists.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { failuresFolder } from './native-failures.mjs'

const day = 24 * 60 * 60 * 1000, limit = 2 * 1024 * 1024 // kB
const git = (cwd, args, options = {}) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], { cwd, encoding: 'utf8', maxBuffer: 64 << 20, ...options })

export const mainScratch = root => join(dirname(git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']).trim()), '.scratch')
// The ticket a name belongs to: the first "-<2 to 4 digits>" standing alone in it, not the
// share of a check ("…-3-of-10").
export const ticketOf = name => { const found = /(?<!-of)-(\d{2,4})(?=$|[-.])/.exec(name); return found ? Number(found[1]) : null }

// Which of these names main's files mention.
export function namedOnMain(root, names) {
  if (!names.length) return new Set()
  const folder = mkdtempSync(join(tmpdir(), 'scratch-prune-')), patterns = join(folder, 'names')
  try {
    writeFileSync(patterns, `${names.join('\n')}\n`)
    return new Set(git(root, ['grep', '-F', '-o', '-h', '--no-color', '-f', patterns, 'main', '--']).split('\n').filter(Boolean))
  } catch (error) {
    if (error.status === 1) return new Set()
    throw error
  } finally { rmSync(folder, { recursive: true, force: true }) }
}

// The closed issues and pull requests, or null when GitHub cannot be asked: then nothing
// of a ticket goes.
export function closedTickets(root) {
  try {
    const list = kind => JSON.parse(execFileSync('gh', [kind, 'list', '--state', 'all', '--limit', '2000', '--json', 'number,state'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 }))
    return new Set([...list('issue'), ...list('pr')].filter(item => item.state !== 'OPEN').map(item => item.number))
  } catch { return null }
}

// What may go, by the rules above: [{ path (in .scratch), why }].
export function pruneList(scratch, { named, closed, now = Date.now() }) {
  const entries = folder => existsSync(folder) ? readdirSync(folder) : [], candidates = []
  for (const name of entries(scratch)) {
    if (name.endsWith('-observation')) for (const run of entries(join(scratch, name, 'runs'))) candidates.push({ path: `${name}/runs/${run}`, name: run, run: true })
    else if (name === failuresFolder) {
      for (const run of entries(join(scratch, name))) candidates.push({ path: `${name}/${run}`, name: run, failure: true })
    }
    else if (name === '证据') for (const item of entries(join(scratch, name))) candidates.push({ path: `证据/${item}`, name: item })
    else candidates.push({ path: name, name })
  }
  const mentioned = named(candidates.map(item => item.name)), list = []
  for (const { path, name, run, failure } of candidates) {
    if (mentioned.has(name)) continue
    const ticket = ticketOf(name), age = () => now - statSync(join(scratch, path)).mtimeMs
    if (run && age() > 7 * day) list.push({ path, why: '超过 7 天、没被引用的观察记录' })
    else if (failure && age() > 14 * day) list.push({ path, why: '超过 14 天的真机检查失败证据' })
    else if (!run && !failure && ticket && closed?.has(ticket)) list.push({ path, why: `#${ticket} 已关` })
  }
  return list
}

const sizes = (scratch, paths) => paths.length ? Object.fromEntries(execFileSync('du', ['-sk', ...paths], { cwd: scratch, encoding: 'utf8' }).trim().split('\n').map(line => { const [kb, ...path] = line.split('\t'); return [path.join('\t'), Number(kb)] })) : {}
const gb = kb => `${(kb / 1024 / 1024).toFixed(1)} GB`

// Still over 2 GB after clearing: the biggest things in it, for a person to look at.
export function sizeWarning(scratch, most = limit) {
  const top = sizes(scratch, readdirSync(scratch)), total = Object.values(top).reduce((sum, kb) => sum + kb, 0)
  if (total <= most) return null
  const biggest = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([path, kb]) => `${path} ${gb(kb)}`).join('、')
  return `⚠ 主目录 .scratch 清完还有 ${gb(total)}（超过 ${gb(most)}），最大的是：${biggest}。规则管不到的要人看一眼，规则在 tools/scratch-prune.mjs。`
}

const stampOf = scratch => join(scratch, 'scratch-prune.json')
export const due = (scratch, now = Date.now()) => { try { return now - Date.parse(JSON.parse(readFileSync(stampOf(scratch), 'utf8')).at) > day } catch { return true } }

// Clears by the rules and says what went.
export function pruneScratch(root, { scratch = mainScratch(root), named = names => namedOnMain(root, names), closed = closedTickets(root), now = Date.now(), dry = false } = {}) {
  if (!existsSync(scratch)) return []
  const list = pruneList(scratch, { named, closed, now }), size = sizes(scratch, list.map(item => item.path))
  if (!dry) for (const { path } of list) rmSync(join(scratch, path), { recursive: true, force: true })
  if (!dry) writeFileSync(stampOf(scratch), JSON.stringify({ at: new Date(now).toISOString() }))
  const freed = Object.values(size).reduce((sum, kb) => sum + kb, 0), lines = []
  if (list.length) lines.push(`清理主目录 .scratch：${dry ? '要删' : '删了'} ${list.length} 项，${gb(freed)}。`, ...list.slice(0, 8).map(({ path, why }) => `  ${path}（${why}）`), ...list.length > 8 ? [`  …还有 ${list.length - 8} 项`] : [])
  if (closed === null) lines.push('没问到 GitHub 上哪些工单关了，这次工单的东西先不删。')
  const warning = sizeWarning(scratch)
  if (warning) lines.push(warning)
  return lines
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url))
  if (!process.argv.includes('--daily') || due(mainScratch(root))) {
    const lines = pruneScratch(root, { dry: process.argv.includes('--dry') })
    if (lines.length) console.log(lines.join('\n'))
  }
}
