// Chooses the local native checks a change needs (#322). Each check has a record of what it
// last ran (tools/native-coverage.mjs): the files, the lines in them and the version of
// each. A check runs again when something it ran is now different where it ran: a line it
// ran, a file it ran as a whole, a file of it that no longer reads as code. Besides, since
// the commit the record was made on: what a rule names (tools/native-select-rules.mjs),
// and any file that is not code, which a check may read without that being recorded. All
// other code it did not run can run only through a change to code it ran. Unsure means
// run it; every choice is printed with its reason.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { transformSync } from 'esbuild'
import { packageFiles, scriptPattern, selectRules } from './native-select-rules.mjs'
import { fullStamp, packLines, readRecord, unpackLines } from './native-coverage.mjs'

const day = 24 * 60 * 60 * 1000
const git = (root, args, options = {}) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['pipe', 'pipe', 'ignore'], ...options })

// The hunks of a `git diff -U0`: which old lines went, which new lines came, read by the
// counts in each hunk's head (a line of code can itself begin with "+++" or "---").
export function parseHunks(diff) {
  const hunks = []
  let removing = 0, adding = 0
  for (const line of diff.split('\n')) {
    const head = !removing && !adding && /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (head) {
      hunks.push({ oldStart: +head[1], oldCount: head[2] === undefined ? 1 : +head[2], newStart: +head[3], newCount: head[4] === undefined ? 1 : +head[4], removed: [], added: [] })
      removing = hunks.at(-1).oldCount; adding = hunks.at(-1).newCount
    } else if (removing && line.startsWith('-')) { hunks.at(-1).removed.push(line.slice(1)); removing-- }
    else if (adding && line.startsWith('+')) { hunks.at(-1).added.push(line.slice(1)); adding-- }
  }
  return hunks
}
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
// per version of a file and per pair of versions.
function workspace(root) {
  const memo = (map, key, make) => map.has(key) ? map.get(key) : map.set(key, make()).get(key)
  const changes = new Map(), blobs = new Map(), diffs = new Map()
  return {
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
        for (const path of git(root, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean)) list.push({ path, status: 'A' })
        return list
      } catch { return null }
    }),
    // The version of each file now, as git names it, all at once; null when it is not there.
    know: paths => {
      const fresh = [...new Set(paths)].filter(path => !blobs.has(path)), there = fresh.filter(path => existsSync(join(root, path)))
      const named = there.length ? git(root, ['hash-object', '-w', '--stdin-paths'], { input: there.join('\n') }).trim().split('\n') : []
      fresh.forEach(path => blobs.set(path, null)); there.forEach((path, i) => blobs.set(path, named[i]))
    },
    blob: path => blobs.get(path),
    read: path => readFileSync(join(root, path), 'utf8'),
    text: blob => git(root, ['cat-file', 'blob', blob]),
    hunks: (from, to) => memo(diffs, `${from}:${to}`, () => parseHunks(git(root, ['diff', '--no-ext-diff', '--no-textconv', '-U0', '--no-color', from, to]))),
    onlyVersion: (commit, path) => { try { const before = versionless(git(root, ['show', `${commit}:${path}`])); return before !== null && before === versionless(readFileSync(join(root, path), 'utf8')) } catch { return false } },
  }
}

// Why one check needs to run, by path: [{ path, why }] to run, [{ path, note }] for a path
// looked at that does not need it.
export function needs(record, tree, rules = selectRules) {
  const found = [], changes = tree.changedSince(record.commit)
  if (!changes) return [{ path: '（全部）', why: '记录时的提交找不到了' }]
  for (const { path, status } of [...changes, ...(record.dirty ?? []).map(path => ({ path, status: 'M' }))]) {
    if (record.files[path]) continue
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
    let then
    try { then = tree.text(entry.blob) } catch { found.push({ path, why: '记录时的文件版本找不到了' }); continue }
    const hunks = tree.hunks(entry.blob, blob), label = `${path} ${shown(hunks)}`
    if (entry.lines === '*') { found.push({ path, label, why: '加载过这个文件' }); continue }
    if (scriptPattern.test(path) && bare(tree.read(path), path) === null) { found.push({ path, label, why: '改完读不通，整份算' }); continue }
    const before = bare(then, path), live = hunks.filter(hunk => !inert(then, path, hunk, before)), ran = unpackLines(entry.lines)
    if (!live.length) found.push({ path, note: '只改了注释或空白' })
    else if (live.some(hunk => touched(hunk).some(line => ran.has(line)))) found.push({ path, label: `${path} ${shown(live)}`, why: '执行过这些行' })
    else found.push({ path, label: `${path} ${shown(live)}`, note: '这些行没有哪项检查执行过' })
  }
  return found
}

// The checks to run, and why, one line per path looked at.
export function selectChecks(root, store, checks, { now = Date.now(), rules = selectRules } = {}) {
  const ids = checks.map(check => check.id), all = why => ({ ids, lines: [why] })
  const stamp = existsSync(fullStamp(store)) ? JSON.parse(readFileSync(fullStamp(store), 'utf8')) : null
  if (!stamp) return all('还没有全部通过过一次，全跑。')
  if (now - Date.parse(stamp.at) > day) return all(`上次全部通过是 ${stamp.at.slice(0, 16).replace('T', ' ')}（UTC），超过 24 小时，全跑。`)
  const chosen = new Set(), paths = new Map(), lines = [], tree = workspace(root)
  for (const id of ids) {
    const record = readRecord(store, id)
    if (!record) { chosen.add(id); lines.push(`${id}：没有执行记录，要跑`); continue }
    for (const { path, label = path, why, note, loose } of needs(record, tree, rules)) {
      const entry = paths.get(path) || paths.set(path, { label, ids: [], whys: new Set(), notes: new Set(), loose: new Set() }).get(path)
      if (why) { chosen.add(id); entry.ids.push(id); entry.whys.add(why); entry.label = label } else { entry[loose ? 'loose' : 'notes'].add(note); if (!loose) entry.label = label }
    }
  }
  // A check that never ran a file says less about it than one that did.
  for (const [, { label, ids: by, whys, notes, loose }] of [...paths].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(by.length ? `${label}：${by.join('、')}（${[...whys].join('、')}）` : `${label}：不跑（${[...notes.size ? notes : loose].join('、')}）`)
  }
  return { ids: ids.filter(id => chosen.has(id)), lines }
}
