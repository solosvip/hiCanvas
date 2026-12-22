// Which lines of the project's own files each native check runs (#322), so that a change
// runs only the checks that run what it changed. A check run with recording on leaves V8
// coverage of its Node processes (NODE_V8_COVERAGE, tools/renderer-preview/coverage-node.mjs)
// and of its pages (tools/webkit-page.mjs pageRecord); this turns it into a record per check,
// kept with the version of every file in it.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { mainScratch } from './scratch-prune.mjs'

const git = (root, args, options = {}) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, ...options })

// The records are kept by the main checkout, for every worktree to use: each holds the
// version of what it ran, so one made on other code is matched against it line by line. Each
// check keeps one per branch (`slot`: <id>/<branch>.json), the `keptRecords` most recently
// kept, so that a run in one worktree does not take away what another's run found (#557).
// A single <id>.json is one record per check: here one left from before #557, read as one of
// them until newer ones push it out; in the store main's cloud run leaves for the pull
// requests (.scratch/cloud-records, tools/cloud-records.mjs), the only kind.
export const coverageStore = root => join(mainScratch(root), 'native-coverage')
export const keptRecords = 8
export const recordPath = (store, id, slot = null) => slot ? join(store, id, `${encodeURIComponent(slot)}.json`) : join(store, `${id}.json`)
// The branch a worktree's records are kept under; its folder when no branch is out.
export function recordSlot(root) {
  try { return git(root, ['symbolic-ref', '--short', '-q', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return `(${basename(root)})` }
}
// Every record of a check, the most recently kept first (`saved`: when kept for this branch,
// if after it ran), each with its slot (null: one per check). One that cannot be read is
// left out: one record fewer can only make the check run.
const keptAt = record => String(record.saved ?? record.measured)
function recordFiles(store, id) {
  const folder = join(store, id), named = existsSync(folder) ? readdirSync(folder).filter(name => name.endsWith('.json')) : []
  const files = [...existsSync(recordPath(store, id)) ? [{ path: recordPath(store, id), slot: null }] : [],
    ...named.map(name => ({ path: join(folder, name), slot: decodeURIComponent(name.slice(0, -5)) }))]
  return files.flatMap(file => { try { return [{ ...file, record: JSON.parse(readFileSync(file.path, 'utf8')) }] } catch { return [] } })
    .sort((a, b) => keptAt(b.record).localeCompare(keptAt(a.record)))
}
export const readRecords = (store, id) => recordFiles(store, id).map(({ slot, record }) => ({ ...record, slot }))
// Puts a record where it belongs (with a slot, the oldest beyond keptRecords then go).
function writeRecord(store, check, record, slot) {
  const target = recordPath(store, check, slot)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(`${target}.tmp`, JSON.stringify(record, null, 1)); renameSync(`${target}.tmp`, target)
  if (slot) for (const { path } of recordFiles(store, check).slice(keptRecords)) rmSync(path, { force: true })
  return record
}
// A record that let a check be left out on this branch, made by another (as readRecords gives
// it), kept under this branch's slot as well, as it is (`from`: whose run it was): another run
// on that branch then cannot take it away (#557).
export function keepRecord(store, check, { slot: from, ...record }, slot, now = new Date()) {
  return writeRecord(store, check, { ...record, from: record.from ?? from ?? undefined, saved: now.toISOString() }, slot)
}
// When all the local checks last passed in one go, and on what code: the fingerprint of the
// version of every file then (snapshot below), which a release is held to (#338,
// tools/release-gate.mjs). None when the code changed while they ran.
export const fullStamp = store => join(store, 'last-full.json')
export const fingerprint = files => createHash('sha256').update([...files].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([path, blob]) => `${path} ${blob}`).join('\n')).digest('hex')
export function markFull(store, code = null) {
  mkdirSync(store, { recursive: true })
  writeFileSync(fullStamp(store), JSON.stringify({ at: new Date().toISOString(), ...code && { code } }))
}

// The folder one check's run is recorded in, and what its processes are given for it: Node
// writes its coverage to node/, and every process loads coverage-node.mjs first, which marks
// it as started there; what opens the pages records them in page/.
const recorder = pathToFileURL(fileURLToPath(new URL('./renderer-preview/coverage-node.mjs', import.meta.url))).href
export const withRecorder = options => options?.includes(recorder) ? options : `${options ?? ''} --import=${recorder}`.trim()
export function recordingEnv(folder, env = process.env) {
  for (const part of ['node', 'page']) mkdirSync(join(folder, part), { recursive: true })
  return { NODE_V8_COVERAGE: join(folder, 'node'), HICANVAS_NATIVE_COVERAGE: join(folder, 'page'), NODE_OPTIONS: withRecorder(env.NODE_OPTIONS) }
}

// Lines (from 1) on which something ran. V8 gives ranges, inner ones within outer ones:
// painted outer first, each place ends with the count of the innermost range over it. A
// line ran when any place on it, its line break included, did. A function that was never
// called was still declared where its surroundings ran: its first line counts as run,
// since renaming it there breaks what refers to it.
export function executedLines(text, functions) {
  const ran = new Uint8Array(text.length + 1)
  const ranges = functions.flatMap(entry => entry.ranges).sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset)
  for (const range of ranges) ran.fill(range.count > 0 ? 1 : 0, range.startOffset, Math.min(range.endOffset, text.length))
  const declared = functions.map(entry => entry.ranges[0].startOffset).filter(start => start > 0 && start < text.length && ran[start - 1])
  for (const start of declared) ran[start] = 1
  const lines = new Set()
  for (let at = 0, line = 1, hit = false; at <= text.length; at++) {
    hit ||= ran[at] === 1
    if (at === text.length || text[at] === '\n') { if (hit) lines.add(line); line++; hit = false }
  }
  return lines
}

// The preview servers serve a file on the same lines, rewriting only what imports, exports
// from and import.meta name: paths, packages unpacked on the same line, addresses next to
// import.meta.url; its last line break may go into the source map note it adds. Any other
// line must be the same, or the file cannot be read line by line: it counts as run as a whole.
const imports = /\bimport\b|\bfrom\s*['"]/
const unmapped = text => text.replace(/\n?\/\/# sourceMappingURL=[^\n]*\s*$/, '').replace(/\n$/, '').split('\n')
export function sameLines(served, own) {
  const a = unmapped(served), b = unmapped(own)
  return a.length === b.length && a.every((line, i) => line === b[i] || (imports.test(b[i]) && imports.test(line)))
}

// "1-3,7" for {1,2,3,7}, and back.
export const packLines = lines => [...lines].sort((a, b) => a - b).reduce((runs, line) => {
  const last = runs.at(-1)
  if (last && last[1] === line - 1) last[1] = line; else runs.push([line, line])
  return runs
}, []).map(([a, b]) => a === b ? `${a}` : `${a}-${b}`).join(',')
export const unpackLines = text => new Set(text ? text.split(',').flatMap(run => { const [a, b = a] = run.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i) }) : [])

// A file of the project: not a package, not what a check made under .scratch.
const ownPath = (root, file) => { const path = relative(root, file).split(sep); return path[0] !== '..' && path[0] !== '.scratch' && !path.includes('node_modules') && existsSync(file) ? path.join('/') || null : null }

// The project file a preview server served at this address; null for none (a page's own
// address), false for a script that is no file of the project (a check's own build).
const served = (root, url) => {
  const pathname = decodeURIComponent(new URL(url).pathname)
  return ownPath(root, pathname.startsWith('/@fs/') ? pathname.slice(4) : join(root, pathname)) ?? (/\.(m?js|cjs|jsx|tsx?)$/.test(pathname) ? false : null)
}
// What a bundle a check built and served holds: the files esbuild notes before each
// module (`// path`, from the project root), or that its source map lists.
function bundleSources(root, text) {
  const paths = new Set([...text.matchAll(/^\/\/ (\S+\.(?:m?js|cjs|jsx|tsx?|json|css))$/gm)].map(match => match[1]))
  const map = /\/\/# sourceMappingURL=data:application\/json;(?:charset=[^;,]+;)?base64,([A-Za-z0-9+/=]+)\s*$/.exec(text)
  if (map) try { for (const source of JSON.parse(Buffer.from(map[1], 'base64').toString()).sources) paths.add(source.replace(/^(\.\.?\/)+/, '')) } catch { /* no usable map */ }
  return [...paths].map(path => ownPath(root, join(root, path))).filter(Boolean)
}
// Page code that turns a function into code text to run elsewhere (`(${fn})(` or
// `${fn.toString()}`): what runs there is not this page's, so the file counts as a whole.
// The checks' own Node code needs no such guess (coverage-node.mjs notes every such text).
export const servesFunctionText = text => /\$\{\s*[A-Za-z_$][\w$.]*\.toString\(\)\s*\}|\(\$\{\s*[A-Za-z_$][\w$.]*\s*\}\)\s*\(|\.toString\(\)\s*\}\)\s*\(/.test(text)

// The lines of a file that a text taken from it covers, wherever it is in it.
function linesOf(own, text) {
  const lines = []
  for (let at = own.indexOf(text); at !== -1; at = own.indexOf(text, at + 1)) {
    const first = own.slice(0, at).split('\n').length, last = first + text.split('\n').length - 1
    for (let line = first; line <= last; line++) lines.push(line)
  }
  return lines
}

// What one check ran, from the folder its recording was written to. A process that left
// no record, or noted that something went wrong, makes the whole of it untrusted.
export async function readCoverage(root, folder) {
  const files = new Map(), unknown = new Set(), list = part => existsSync(join(folder, part)) ? readdirSync(join(folder, part)) : []
  const add = (path, text, functions) => {
    const own = readFileSync(join(root, path), 'utf8')
    if (text !== own && !sameLines(text, own)) { unknown.add(path); return }
    const lines = files.get(path) || files.set(path, new Set()).get(path)
    for (const line of executedLines(text, functions)) lines.add(line)
  }
  const nodes = list('node'), nodePaths = new Set(), lostNodes = nodes.filter(name => name.startsWith('started-')).map(name => name.slice(8)).filter(pid => !nodes.some(name => name.startsWith(`coverage-${pid}-`)))
  // A process killed before it could write what it ran.
  if (lostNodes.length) throw new Error(`${lostNodes.length} 个进程没写下执行记录`)
  for (const name of nodes.filter(name => name.startsWith('coverage-'))) {
    for (const { url, functions } of JSON.parse(readFileSync(join(folder, 'node', name), 'utf8')).result) {
      if (!url.startsWith('file:')) continue
      const path = ownPath(root, fileURLToPath(url))
      if (path) { add(path, readFileSync(join(root, path), 'utf8'), functions); nodePaths.add(path) }
    }
  }
  // Functions turned into text to run in a page ran there, every line of them.
  const texts = new Set(nodes.filter(name => name.startsWith('strings-')).flatMap(name => readFileSync(join(folder, 'node', name), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))))
  if (texts.size) for (const path of nodePaths) {
    if (!files.has(path)) continue
    const own = readFileSync(join(root, path), 'utf8'), lines = files.get(path)
    for (const text of texts) for (const line of linesOf(own, text)) lines.add(line)
  }
  const pages = list('page'), started = pages.filter(name => name.startsWith('started-')).map(name => name.slice(8))
  const failed = pages.find(name => name.startsWith('failed-')), missing = started.filter(pid => !pages.some(name => name.startsWith(`page-${pid}-`)))
  if (!started.length) throw new Error('页面没有留下记录')
  if (failed) throw new Error(readFileSync(join(folder, 'page', failed), 'utf8').trim())
  if (missing.length) throw new Error(`${missing.length} 个窗口进程没留下记录`)
  let content = 0
  const foreign = (url, text) => {
    const sources = text ? bundleSources(root, text) : []
    if (!sources.length) throw new Error(`页面加载了对不上仓库文件的脚本：${url}`)
    for (const path of sources) unknown.add(path)
  }
  for (const name of pages.filter(name => name.startsWith('page-'))) {
    const page = JSON.parse(readFileSync(join(folder, 'page', name), 'utf8'))
    if (page.failures.length) throw new Error(`页面没记全：${page.failures[0].error}`)
    content += page.content
    // Files a check ran that cannot say which lines (the Swift shell's, #621): each as a whole.
    for (const path of page.whole ?? []) { const own = ownPath(root, join(root, path)); if (own) unknown.add(own) }
    // Loaded, but gone before what it ran could be taken: as a whole.
    for (const url of page.lost) { const path = served(root, url); if (path) unknown.add(path); else if (path === false) foreign(url, null) }
    for (const { url, text, takes } of page.scripts) {
      const path = served(root, url)
      if (path === false) foreign(url, text)
      if (!path) continue
      if (text === null || servesFunctionText(text)) { unknown.add(path); continue }
      for (const functions of takes) add(path, text, functions)
    }
  }
  // Content instances ran the content side, which they are served as whole files and bundles.
  if (content) for (const path of await contentSide(root)) unknown.add(path)
  return { files, unknown }
}
async function contentSide(root) {
  const { CHILD_ASSETS } = await import('../content-channel/index.js'), { channelBundleFiles } = await import('../server/content-channel-assets.mjs')
  return [...CHILD_ASSETS.map(name => join(root, 'content-channel', name)), ...await channelBundleFiles()].map(file => ownPath(root, file)).filter(Boolean)
}

// The version of each file now as git names it, all at once (null: not there); `write` puts
// it into git's store too, so that it can be read back later.
export function versionsOf(root, paths, { write = false } = {}) {
  const there = paths.filter(path => existsSync(join(root, path)))
  const named = there.length ? git(root, ['hash-object', ...write ? ['-w'] : [], '--stdin-paths'], { input: there.join('\n') }).trim().split('\n') : []
  return new Map([...paths.map(path => [path, null]), ...there.map((path, i) => [path, named[i]])])
}

// The version of every file of the project now, to hold a record to the code that ran.
export function snapshot(root) {
  const paths = git(root, ['ls-files', '-co', '--exclude-standard', '-z']).split('\0').filter(Boolean)
  return new Map([...versionsOf(root, paths)].filter(([, blob]) => blob))
}

// The record of a check: for each file it ran, which lines ('*': the whole file), and the
// file as it was then, kept by git as a blob so that later versions can be compared with
// it line by line (git keeps a blob no commit holds for about two weeks: a record older
// than that may name versions no longer there, and then its check runs). Also the commit
// it was made on and what was changed on top of it, for the files it does not hold, with
// the version of each when the run began (before; null: gone), so that the same work
// committed later is known to be what ran (#535); one changed during the run then differs
// from it, and runs again. A file the check ran that changed since the run began may not be
// what ran: then there is no record. With a `slot` it replaces only that branch's record,
// and the oldest beyond `keptRecords` go.
export function saveRecord(store, check, root, { files, unknown }, before = null, { slot = null, now = new Date() } = {}) {
  const paths = [...new Set([...files.keys(), ...unknown])].sort()
  const blobs = versionsOf(root, paths, { write: true })
  const moved = before ? paths.filter(path => before.get(path) !== blobs.get(path)) : []
  if (moved.length) throw new Error(`跑的过程中这些文件改过：${moved.slice(0, 3).join('、')}${moved.length > 3 ? ` 等 ${moved.length} 个` : ''}`)
  const changed = [...git(root, ['diff', '--name-only', '-z', 'HEAD']).split('\0'),
    ...git(root, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0')].filter(Boolean)
  const then = before ?? versionsOf(root, changed)
  const dirty = Object.fromEntries(changed.map(path => [path, then.get(path) ?? null]))
  const record = { check, measured: now.toISOString(), commit: git(root, ['rev-parse', 'HEAD']).trim(), dirty, files: {} }
  paths.forEach(path => { record.files[path] = { blob: blobs.get(path), lines: unknown.has(path) ? '*' : packLines(files.get(path)) } })
  return writeRecord(store, check, record, slot)
}
