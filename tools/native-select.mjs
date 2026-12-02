// Chooses the local native checks a change needs (#322): the files changed since this work
// left main, matched against tools/native-select-rules.mjs and against the records of what
// each check ran (tools/native-coverage.mjs). Unsure means run it; every choice is printed
// with its reason.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { transformSync } from 'esbuild'
import { selectRules, scriptPattern } from './native-select-rules.mjs'
import { packLines, unpackLines } from './native-coverage.mjs'

const day = 24 * 60 * 60 * 1000
const git = (root, args, options = {}) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, ...options })

// The hunks of a `git diff -U0`: which old lines went, which new lines came.
export function parseHunks(diff) {
  const hunks = []
  for (const line of diff.split('\n')) {
    const head = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (head) hunks.push({ oldStart: +head[1], oldCount: head[2] === undefined ? 1 : +head[2], newStart: +head[3], newCount: head[4] === undefined ? 1 : +head[4], removed: [], added: [] })
    else if (hunks.length && line.startsWith('-') && !line.startsWith('---')) hunks.at(-1).removed.push(line.slice(1))
    else if (hunks.length && line.startsWith('+') && !line.startsWith('+++')) hunks.at(-1).added.push(line.slice(1))
  }
  return hunks
}
// A hunk that changes only comments or spacing changes nothing that runs: the main-side
// file with only this hunk applied reads the same once esbuild drops comments and spacing
// (text in strings and templates stays, so a blank line there still counts).
const bare = (text, path) => { try { return transformSync(text, { loader: path.endsWith('.jsx') ? 'jsx' : 'js', minifyWhitespace: true, legalComments: 'none' }).code } catch { return null } }
export function inert(text, path, hunk, before = bare(text, path)) {
  const lines = text.split('\n'), at = hunk.oldCount ? hunk.oldStart - 1 : hunk.oldStart
  return before !== null && bare([...lines.slice(0, at), ...hunk.added, ...lines.slice(at + hunk.oldCount)].join('\n'), path) === before
}

// From a diff of an older version to a newer one: the older line of each newer line, or
// null for a newer line that the older version did not have.
export function olderLine(hunks) {
  return line => {
    let shift = 0
    for (const hunk of hunks) {
      const first = hunk.newCount ? hunk.newStart : hunk.newStart + 1
      if (line < first) break
      if (hunk.newCount && line < hunk.newStart + hunk.newCount) return null
      shift += hunk.oldCount - hunk.newCount
    }
    return line + shift
  }
}

// The lines of the main-side version a hunk touches: the ones it changes, or for an
// insertion the two it goes between.
const touched = hunk => hunk.oldCount ? Array.from({ length: hunk.oldCount }, (_, i) => hunk.oldStart + i) : [hunk.oldStart, hunk.oldStart + 1]
const span = lines => `第 ${packLines(new Set(lines)).replaceAll(',', '、').replaceAll('-', '–')} 行`

// For the main-side version of a file (base:path): the line each of its lines had in the
// version a record was made from, or null where that version did not have it. Records
// mostly share a version, so each is compared once.
function versions(root, base, path) {
  const now = git(root, ['rev-parse', `${base}:${path}`]).trim(), known = new Map([[now, line => line]])
  return blob => {
    if (!known.has(blob)) {
      try { known.set(blob, olderLine(parseHunks(git(root, ['diff', '-U0', '--no-color', blob, now], { stdio: ['ignore', 'pipe', 'ignore'] })))) } catch { known.set(blob, null) }
    }
    return known.get(blob)
  }
}
// Why a check's record says it may run these lines of the main-side version, or null.
function reaches(entry, older, lines) {
  if (entry.lines === '*') return '加载过这个文件'
  const map = older(entry.blob), ran = unpackLines(entry.lines)
  if (!map) return '记录时的文件版本找不到了'
  for (const line of lines) {
    const then = map(line)
    if (then === null) return '记录时的版本没有这几行'
    if (ran.has(then)) return '执行过这些行'
  }
  return null
}

// Every piece of work moves the version (版本管理.md); only a change besides it in the
// package files can change what runs.
const versionless = text => { try { const data = JSON.parse(text); delete data.version; delete data.packages?.['']?.version; return JSON.stringify(data) } catch { return null } }
const onlyVersion = (root, base, path) => {
  const before = versionless(git(root, ['show', `${base}:${path}`]))
  return before !== null && before === versionless(readFileSync(join(root, path), 'utf8'))
}

// What each changed file asks for: { ids: [...] or 'all', why }.
export function decide(root, { path, status, base }, records, readHunks) {
  if (/^package(-lock)?\.json$/.test(path) && status === 'M' && onlyVersion(root, base, path)) return { ids: [], why: '只改了版本号', label: path }
  const rule = selectRules.find(([pattern]) => pattern.test(path))
  if (rule) return { ids: rule[1] === 'all' ? 'all' : [], why: rule[2], label: path }
  const loaders = Object.entries(records).filter(([, record]) => record?.files[path])
  if (!scriptPattern.test(path)) {
    if (!loaders.length) return { ids: 'all', why: '检查不记录它被谁用到', label: path }
    return { ids: loaders.map(([id]) => id), why: '加载过它', label: path }
  }
  if (status === 'A') return { ids: [], why: '新文件，要被改动的代码引用才会执行', label: `${path}（新文件）` }
  if (!loaders.length) return { ids: [], why: '没有哪项检查执行过它', label: path }
  if (status === 'D') return { ids: loaders.map(([id]) => id), why: '删掉的文件，这些检查加载过', label: `${path}（删掉）` }
  const text = git(root, ['show', `${base}:${path}`]), before = bare(text, path), hunks = readHunks().filter(hunk => !inert(text, path, hunk, before))
  if (!hunks.length) return { ids: [], why: '只改了注释或空白', label: path }
  const lines = [...new Set(hunks.flatMap(touched))].sort((a, b) => a - b), older = versions(root, base, path), ids = [], whys = new Set()
  for (const [id, record] of loaders) {
    const why = reaches(record.files[path], older, lines)
    if (why) { ids.push(id); whys.add(why) }
  }
  return { ids, why: ids.length ? [...whys].join('、') : '这些行没有哪项检查执行过', label: `${path} ${span(hunks.flatMap(hunk => hunk.oldCount ? touched(hunk) : [hunk.oldStart]))}` }
}

// The files changed since this work left main, the uncommitted and new ones included.
export function changedFiles(root, base) {
  const files = [], fields = git(root, ['diff', '--name-status', '-z', '-M', base]).split('\0').filter(Boolean)
  for (let i = 0; i < fields.length;) {
    const status = fields[i++][0]
    if (status === 'R') { const from = fields[i++], to = fields[i++]; files.push({ path: from, status: 'D', base }, { path: to, status: 'A', base }) }
    else files.push({ path: fields[i++], status: status === 'A' ? 'A' : status === 'D' ? 'D' : 'M', base })
  }
  for (const path of git(root, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean)) files.push({ path, status: 'A', base })
  return files
}

export const fullStamp = store => join(store, 'last-full.json')
export function markFull(store, root) {
  mkdirSync(store, { recursive: true })
  writeFileSync(fullStamp(store), JSON.stringify({ at: new Date().toISOString(), commit: git(root, ['rev-parse', 'HEAD']).trim() }))
}

// The checks to run, and why, one line per changed file.
export function selectChecks(root, store, checks, { now = Date.now(), base = git(root, ['merge-base', 'HEAD', 'main']).trim() } = {}) {
  const ids = checks.map(check => check.id), all = why => ({ ids, lines: [why] })
  const stamp = existsSync(fullStamp(store)) ? JSON.parse(readFileSync(fullStamp(store), 'utf8')) : null
  if (!stamp) return all('还没有全部通过过一次，全跑。')
  if (now - Date.parse(stamp.at) > day) return all(`上次全部通过是 ${stamp.at.slice(0, 16).replace('T', ' ')}（UTC），超过 24 小时，全跑。`)
  const records = Object.fromEntries(ids.map(id => [id, existsSync(join(store, `${id}.json`)) ? JSON.parse(readFileSync(join(store, `${id}.json`), 'utf8')) : null]))
  const chosen = new Set(ids.filter(id => !records[id])), lines = chosen.size ? [`没有执行记录，要跑：${[...chosen].join('、')}`] : []
  for (const file of changedFiles(root, base)) {
    const result = decide(root, file, records, () => parseHunks(git(root, ['diff', '-U0', '--no-color', base, '--', file.path])))
    if (result.ids === 'all') return { ids, lines: [...lines, `${result.label}：全跑（${result.why}）`] }
    result.ids.forEach(id => chosen.add(id))
    lines.push(`${result.label}：${result.ids.length ? result.ids.join('、') : '不跑'}（${result.why}）`)
  }
  return { ids: ids.filter(id => chosen.has(id)), lines }
}
