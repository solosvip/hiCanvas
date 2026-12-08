// Chooses the local native checks a change needs (#322). Each check has records of what it
// ran (tools/native-coverage.mjs), one per branch that ran it or was let off by another's
// (#557): the files, the lines in them and the version of each. A check that one of them
// shows nothing has reached since need not run. One runs again when something it ran is now
// different where it ran: a line it ran, a file it ran as a whole, a file of it that no
// longer reads as code. Besides, since the commit the record was made on: what a rule names
// (tools/native-select-rules.mjs), and any file that is not code, which a check may read
// without that being recorded. All other code it did not run can run only through a change
// to code it ran. Unsure means run it; every choice is printed with its reason.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { transformSync } from 'esbuild'
import { packageFiles, scriptPattern, selectRules } from './native-select-rules.mjs'
import { fullStamp, packLines, readRecords, recordSlot, unpackLines, versionsOf } from './native-coverage.mjs'
import { parseHunks } from './git-diff.mjs'

const day = 24 * 60 * 60 * 1000
const git = (root, args, options = {}) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['pipe', 'pipe', 'ignore'], ...options })

// A hunk that changes only comments or spacing changes nothing that runs: the old file
// with only this hunk applied reads the same once esbuild drops comments and spacing (text
// in strings and templates stays, so a blank line there still counts). A file that does
// not read as code at all is null.
export const bare = (text, path) => { try { return transformSync(text, { loader: path.endsWith('.jsx') ? 'jsx' : 'js', minifyWhitespace: true, legalComments: 'none' }).code } catch { return null } }
export function inert(text, path, hunk, before = bare(text, path)) {
  const lines = text.split('\n'), at = hunk.oldCount ? hunk.oldStart - 1 : hunk.oldStart
  return before !== null && bare([...lines.slice(0, at), ...hunk.added, ...lines.slice(at + hunk.oldCount)].join('\n'), path) === before
}
// The old lines a hunk touches: the ones it changes, or for an insertion the two it goes
// between; and the new lines, to show.
const touched = hunk => hunk.oldCount ? Array.from({ length: hunk.oldCount }, (_, i) => hunk.oldStart + i) : [hunk.oldStart, hunk.oldStart + 1]
const shown = hunks => `第 ${packLines(new Set(hunks.flatMap(hunk => hunk.newCount ? Array.from({ length: hunk.newCount }, (_, i) => hunk.newStart + i) : [hunk.newStart]))).replaceAll(',', '、').replaceAll('-', '–')} 行`

// Every piece of work moves the version (版本管理.md); only a change besides it in the
// package files can change what runs.
const versionless = text => { try { const data = JSON.parse(text); delete data.version; delete data.packages?.['']?.version; return JSON.stringify(data) } catch { return null } }

// What is now in the working tree against what a record saw, worked out once per commit,
// per version of a file and per pair of versions, for all the records of all the checks
// (#557: several records of a check mostly hold the same versions). `work` counts what was
// read, stripped and compared.
export function workspace(root) {
  const memo = (map, key, make) => map.has(key) ? map.get(key) : map.set(key, make()).get(key)
  const changes = new Map(), blobs = new Map(), diffs = new Map(), texts = new Map(), stripped = new Map(), alive = new Map(), versions = new Map()
  const work = { reads: 0, strips: 0, compares: 0 }
  let untracked = null
  const text = blob => memo(texts, blob, () => { work.reads++; try { return git(root, ['cat-file', 'blob', blob]) } catch { return null } })
  const loader = path => path.endsWith('.jsx') ? 'jsx' : 'js'
  const stripOf = (blob, path) => memo(stripped, `${blob}:${loader(path)}`, () => {
    work.strips++
    return text(blob) === null ? null : bare(text(blob), path)
  })
  const hunks = (from, to) => memo(diffs, `${from}:${to}`,
    () => parseHunks(git(root, ['diff', '--no-ext-diff', '--no-textconv', '-U0', '--no-color', from, to])))
  return {
    work,
    // The paths changed since a commit, the uncommitted and new ones included; null when
    // the commit is gone. A move is the old path gone and the new one come.
    changedSince: commit => memo(changes, commit, () => {
      try {
        const fields = git(root, ['diff', '--no-ext-diff', '--name-status', '-z', '-M', commit]).split('\0').filter(Boolean), list = []
        for (let i = 0; i < fields.length;) {
          const status = fields[i++][0]
          if (status === 'R') list.push({ path: fields[i++], status: 'D' }, { path: fields[i++], status: 'A' })
          else list.push({ path: fields[i++], status })
        }
        untracked ??= git(root, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean)
        for (const path of untracked) list.push({ path, status: 'A' })
        return list
      } catch { return null }
    }),
    // The version of each file now, as git names it, all at once (null: it is not there),
    // also kept in git's store, so that it reads like any other version.
    know: paths => {
      for (const [path, blob] of versionsOf(root, [...new Set(paths)].filter(path => !blobs.has(path)), { write: true })) blobs.set(path, blob)
    },
    blob: path => blobs.get(path),
    // A version's text; null when git no longer has it.
    text,
    // A version as it reads with comments and spacing dropped; null when it is not code.
    bare: stripOf,
    hunks,
    // The hunks from one version to another that change more than comments or spacing.
    live: (from, to, path) => memo(alive, `${from}:${to}:${loader(path)}`, () => {
      work.compares++
      const then = text(from), before = stripOf(from, path)
      return hunks(from, to).filter(hunk => !inert(then, path, hunk, before))
    }),
    onlyVersion: (commit, path) => memo(versions, `${commit}:${path}`, () => {
      try {
        const before = versionless(git(root, ['show', `${commit}:${path}`]))
        return before !== null && before === versionless(readFileSync(join(root, path), 'utf8'))
      } catch { return false }
    }),
  }
}

// Why one check needs to run, by path: [{ path, why }] to run, [{ path, note }] for a path
// looked at that does not need it.
export function needs(record, tree, rules = selectRules) {
  const found = [], changes = tree.changedSince(record.commit)
  if (!changes) return [{ path: '（全部）', why: '记录时的提交找不到了' }]
  // Each path once: changed since the commit, or changed on top of it when the record was made,
  // with its version then (null: gone). A record of before #535 names these without their
  // versions: read as versions unknown, which no file matches.
  const dirty = Array.isArray(record.dirty) ? Object.fromEntries(record.dirty.map(path => [path, undefined])) : record.dirty ?? {}
  const dirtyThen = path => Object.hasOwn(dirty, path)
  const paths = new Map([...Object.keys(dirty).map(path => [path, { path, status: 'M' }]), ...changes.map(change => [change.path, change])])
  tree.know([...paths.keys()].filter(path => dirtyThen(path) && !record.files[path]))
  for (const { path, status } of paths.values()) {
    if (record.files[path]) continue
    // As it was then: what ran, committed since or not (#535).
    if (dirtyThen(path) && tree.blob(path) === dirty[path]) {
      found.push({ path, note: '跑的时候已经是这一版' })
      continue
    }
    const rule = rules.find(([pattern]) => pattern.test(path))
    if (packageFiles.test(path) && status === 'M' && tree.onlyVersion(record.commit, path)) found.push({ path, note: '只改了版本号' })
    else if (rule) found.push({ path, [rule[1] === 'all' ? 'why' : 'note']: rule[2] })
    else if (!scriptPattern.test(path)) found.push({ path, why: '不是代码的文件，检查可能读它而不留记录' })
    else found.push({ path, note: status === 'A' ? '新文件，要被改动的代码引用才会执行' : '没有哪项检查执行过它', loose: true })
  }
  tree.know(Object.keys(record.files))
  for (const [path, entry] of Object.entries(record.files)) {
    const blob = tree.blob(path)
    if (blob === entry.blob) continue
    if (blob === null) { found.push({ path, why: '执行过的文件删掉或挪走了' }); continue }
    if (tree.text(entry.blob) === null) { found.push({ path, why: '记录时的文件版本找不到了' }); continue }
    const hunks = tree.hunks(entry.blob, blob), label = `${path} ${shown(hunks)}`
    if (entry.lines === '*') { found.push({ path, label, why: '加载过这个文件' }); continue }
    if (scriptPattern.test(path) && tree.bare(blob, path) === null) { found.push({ path, label, why: '改完读不通，整份算' }); continue }
    const live = tree.live(entry.blob, blob, path), ran = unpackLines(entry.lines)
    if (!live.length) found.push({ path, note: '只改了注释或空白' })
    else if (live.some(hunk => touched(hunk).some(line => ran.has(line)))) found.push({ path, label: `${path} ${shown(live)}`, why: '执行过这些行' })
    else found.push({ path, label: `${path} ${shown(live)}`, note: '这些行没有哪项检查执行过' })
  }
  return found
}

// The record a check is held to (#557): this branch's own first, then the most recently kept;
// the first that shows nothing has reached the check since will do. When none does, the
// closest, whose reasons are given: of those that can be compared (their commit is still
// there), the one with the fewest paths that make it run. { record, found, count }
export function bestRecord(records, own, tree, rules = selectRules) {
  let best = null
  for (const record of [...records].sort((a, b) => (b.slot === own) - (a.slot === own))) {
    const found = needs(record, tree, rules), count = found.filter(item => item.why).length
    const score = tree.changedSince(record.commit) ? count : Infinity
    if (!best || score < best.score) best = { record, found, count, score }
    if (!count) break
  }
  return best
}
// Which record, for a check that must run: its branch (null: one kept as a single file, from
// before #557 here, the only kind main's cloud run keeps), when it ran, and whose run it was
// when another branch's was kept for this one.
const named = ({ slot, measured, from }) =>
  `${slot ?? '一项一份的旧记录'}，${String(measured).slice(0, 16).replace('T', ' ')}（UTC）${from ? `，${from} 跑的` : ''}`

// The checks to run, and why, one line per path looked at; and for those left out by a record
// another branch made (held), that record, for a run to keep under this branch too (#557).
export function selectChecks(root, store, checks, { now = Date.now(), rules = selectRules, tree = workspace(root) } = {}) {
  const ids = checks.map(check => check.id), all = why => ({ ids, lines: [why], held: [] })
  const stamp = existsSync(fullStamp(store)) ? JSON.parse(readFileSync(fullStamp(store), 'utf8')) : null
  if (!stamp) return all('还没有全部通过过一次，全跑。')
  if (now - Date.parse(stamp.at) > day) return all(`上次全部通过是 ${stamp.at.slice(0, 16).replace('T', ' ')}（UTC），超过 24 小时，全跑。`)
  const chosen = new Set(), paths = new Map(), lines = [], held = [], own = recordSlot(root)
  for (const id of ids) {
    const records = readRecords(store, id)
    if (!records.length) { chosen.add(id); lines.push(`${id}：没有执行记录，要跑`); continue }
    const { record, found, count } = bestRecord(records, own, tree, rules)
    if (!count && record.slot !== own) held.push({ id, record })
    if (count && records.length > 1) lines.push(`${id}：${records.length} 份记录都对不上，理由按最接近的一份（${named(record)}）`)
    for (const { path, label = path, why, note, loose } of found) {
      const entry = paths.get(path) || paths.set(path, { label, ids: [], whys: new Set(), notes: new Set(), loose: new Set() }).get(path)
      if (why) { chosen.add(id); entry.ids.push(id); entry.whys.add(why); entry.label = label } else { entry[loose ? 'loose' : 'notes'].add(note); if (!loose) entry.label = label }
    }
  }
  // A check that never ran a file says less about it than one that did.
  for (const [, { label, ids: by, whys, notes, loose }] of [...paths].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(by.length ? `${label}：${by.join('、')}（${[...whys].join('、')}）` : `${label}：不跑（${[...notes.size ? notes : loose].join('、')}）`)
  }
  return { ids: ids.filter(id => chosen.has(id)), lines, held }
}
