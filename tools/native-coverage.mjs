// Which lines of the project's own files each native check runs (#322), so that a change
// runs only the checks that run what it changed. A check run with recording on leaves V8
// coverage of its Node and Electron processes (NODE_V8_COVERAGE) and of its pages
// (tools/renderer-preview/coverage-main.mjs); this turns it into a record per check.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

// The records are kept by the main checkout, for every worktree to use.
export function coverageStore(root) {
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim()
  return join(dirname(common), '.scratch/native-coverage')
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

const ownPath = (root, file) => { const path = relative(root, file); return !path.startsWith('..') && !path.split(sep).includes('node_modules') && existsSync(file) ? path.split(sep).join('/') : null }

// The project file a preview server served at this address.
const served = (root, url) => { const pathname = decodeURIComponent(new URL(url).pathname); return ownPath(root, pathname.startsWith('/@fs/') ? pathname.slice(4) : join(root, pathname)) }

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
  for (const name of list('node')) {
    for (const { url, functions } of JSON.parse(readFileSync(join(folder, 'node', name), 'utf8')).result) {
      if (!url.startsWith('file:')) continue
      const path = ownPath(root, fileURLToPath(url))
      if (path) add(path, readFileSync(join(root, path), 'utf8'), functions)
    }
  }
  const pages = list('page'), started = pages.filter(name => name.startsWith('started-')).map(name => name.slice(8))
  const failed = pages.find(name => name.startsWith('failed-')), missing = started.filter(pid => !pages.some(name => name.startsWith(`page-${pid}-`)))
  if (!started.length) throw new Error('页面没有留下记录')
  if (failed) throw new Error(readFileSync(join(folder, 'page', failed), 'utf8').trim())
  if (missing.length) throw new Error(`${missing.length} 个窗口进程没留下记录`)
  let frames = 0
  for (const name of pages.filter(name => name.startsWith('page-'))) {
    const page = JSON.parse(readFileSync(join(folder, 'page', name), 'utf8'))
    if (page.failures.length) throw new Error(`页面没记全：${page.failures[0].error}`)
    frames += page.frames
    // Loaded, but gone before what it ran could be taken: as a whole.
    for (const url of page.lost) { const path = served(root, url); if (path) unknown.add(path) }
    for (const { url, text, takes } of page.scripts) {
      const path = served(root, url)
      if (!path) continue
      if (text === null) { unknown.add(path); continue }
      for (const functions of takes) add(path, text, functions)
    }
  }
  // Content instances ran the content side, which they are served as whole files and bundles.
  if (frames) for (const path of await contentSide(root)) unknown.add(path)
  return { files, unknown }
}
async function contentSide(root) {
  const { CHILD_ASSETS } = await import('../content-channel/index.js'), { channelBundleFiles } = await import('../server/content-channel-assets.mjs')
  return [...CHILD_ASSETS.map(name => join(root, 'content-channel', name)), ...await channelBundleFiles()].map(file => ownPath(root, file)).filter(Boolean)
}

// The record of a check: for each file it ran, which lines ('*': the whole file), and the
// file as it was then, kept by git as a blob so that later versions can be matched to it
// line by line (git keeps a blob no commit holds for two weeks; records are renewed daily).
export function saveRecord(store, check, root, { files, unknown }) {
  mkdirSync(store, { recursive: true })
  const paths = [...new Set([...files.keys(), ...unknown])].sort()
  const blobs = execFileSync('git', ['hash-object', '-w', '--stdin-paths'], { cwd: root, input: paths.join('\n'), encoding: 'utf8' }).trim().split('\n')
  const record = { check, measured: new Date().toISOString(), commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), files: {} }
  paths.forEach((path, i) => { record.files[path] = { blob: blobs[i], lines: unknown.has(path) ? '*' : packLines(files.get(path)) } })
  const target = join(store, `${check}.json`)
  writeFileSync(`${target}.tmp`, JSON.stringify(record, null, 1)); renameSync(`${target}.tmp`, target)
  return record
}
