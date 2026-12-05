import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

// Where a failed local native check leaves its evidence (#474): the main checkout's .scratch,
// out of the ticket's work copy that merging deletes, one folder for each failure, so that
// running the check again does not write over it either. tools/scratch-prune.mjs clears them
// after 14 days.
export const failuresFolder = 'native-failures'
// A folder bigger than this (an Electron profile, recorded video) is named, not copied.
const most = 100 * 1024 // kB

// The .scratch folders a check's output names (its results and screenshots), but the runner's own.
// A name ends at a slash, a space, a quote, a bracket or punctuation, a full stop after it included.
export const namedFolders = output => [...new Set([...output.matchAll(/\.scratch\/([^/\s'"`)）,，:：;；。、!！?？]+)/g)]
  .map(found => found[1].replace(/\.+$/, '')))].filter(name => name && !['native-checks', 'native-coverage-run'].includes(name))

// When, by this machine's clock, in a name with no "-<digits>" a ticket number could be read from.
const stamp = now => {
  const two = n => String(n).padStart(2, '0')
  return `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}T${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`
}
const kilobytes = path => Number(execFileSync('du', ['-sk', path], { encoding: 'utf8' }).split('\t')[0])

// Copies check `id`'s output (each of its logs under .scratch/native-checks, a run recorded and
// run again leaving two) and the folders it names from the work copy `root` into `scratch`, with
// `note` (which work copy, branch and commit) beside them. Returns the folder.
export function keepFailure({ root, id, scratch, note = '', now = new Date() }) {
  const logs = join(root, '.scratch/native-checks'), folder = join(scratch, failuresFolder, `${stamp(now)} ${id}`)
  mkdirSync(folder, { recursive: true })
  const names = existsSync(logs) ? readdirSync(logs).filter(name => name === `${id}.log` || name.startsWith(`${id}-recorded`)) : []
  let output = ''
  for (const name of names) {
    const text = readFileSync(join(logs, name), 'utf8')
    writeFileSync(join(folder, name), text); output += `${text}\n`
  }
  const left = []
  for (const name of namedFolders(output)) {
    const from = join(root, '.scratch', name)
    if (!existsSync(from)) continue
    if (kilobytes(from) > most) { left.push(name); continue }
    cpSync(from, join(folder, name), { recursive: true })
  }
  const big = left.length ? `\n太大没存（超过 ${most / 1024} MB）：${left.join('、')}` : ''
  writeFileSync(join(folder, '来源.txt'), `${note}${big}\n`)
  return folder
}
