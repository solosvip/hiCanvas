// The new interface is held to readings of the old one (walks.mjs), taken in Electron, and is read
// in WebKit (#716). The old readings stay as they are; where WebKit reads otherwise, what it should
// read is listed in webkit-differences/<check>.json, and each reading is held to the old value or to
// the listed one, exactly. A list is groups of paths, each with `why` they differ, under `both`
// themes or one (`light`, `dark`). A group marked `batch` holds only places and sizes within a pixel
// of the old (register-webkit.mjs writes it); any other difference is listed with its own reason.
//
// That is what a Mac reads. GitHub's Linux machines, where the checks run (#886), lay the same page out
// with other fonts: what is read there and differs from what a Mac should read is listed in
// linux-differences/<check>.json, written by register-linux.mjs from a run there and held to as exactly.
import { readFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'

// WebKit's reading written as Chromium writes the same value, before it is compared with the old:
// the system face's two names, an outline's three parts in Chromium's order (colour, style, width;
// a border's are width first in both), and the tail a floating-point line height leaves in WebKit.
const outline = /^(\d+(?:\.\d+)?px) (none|solid|auto|dashed|dotted|double) (rgba?\([^()]*\))$/
function rewritten(key, text) {
  if (key === 'outline') return text.replace(outline, '$3 $2 $1')
  if (/^-?\d+\.\d{5,}px$/.test(text)) return `${Math.round(parseFloat(text) * 10000) / 10000}px`
  if (!text.endsWith('sans-serif')) return text
  return text.replace(/\bBlinkMacSystemFont\b/, '"system-ui"').replace(/(?<!")Segoe UI(?!")/, '"Segoe UI"')
}
export function written(reading, key) {
  if (typeof reading === 'string') return rewritten(key, reading)
  if (Array.isArray(reading)) return reading.map(item => written(item))
  if (!reading || typeof reading !== 'object') return reading
  return Object.fromEntries(Object.entries(reading).map(([name, value]) => [name, written(value, name)]))
}

// Listed for a path WebKit's reading has nothing at.
export const missing = '〈没有〉'
// Listed for Linux where it reads what the old interface did and a Mac does not.
export const asOld = '〈和旧版一样〉'
export const listFile = (check, on = 'webkit') => new URL(`./${on}-differences/${check}.json`, import.meta.url)

export async function listed(check, on) {
  try { return JSON.parse(await readFile(listFile(check, on), 'utf8')).groups } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

// What a theme's list says at each path.
export function registered(groups, theme) {
  const at = new Map()
  for (const group of groups) {
    if (!group.why?.trim()) throw new Error('差别清单里有一组没写原因。')
    for (const [path, value] of Object.entries({ ...group.both, ...group[theme] })) {
      if (at.has(path) || group.both && path in group.both && group[theme] && path in group[theme]) {
        throw new Error(`差别清单里 ${theme}${path} 登记了两次。`)
      }
      at.set(path, { value, why: group.why, batch: Boolean(group.batch) })
    }
  }
  return at
}

// What of the differences `found` (walks.mjs) the list does not account for: a difference not
// listed, one that reads otherwise than listed, and a listing that is no longer so. Read in stages (stages.mjs),
// only what is listed for the readings this one `gives` is held to.
export function against(found, groups, theme, gives) {
  const at = registered(groups, theme), problems = []
  for (const path of gives ? [...at.keys()] : []) if (!gives.includes(path.split('/')[1])) at.delete(path)
  for (const difference of found) {
    const entry = at.get(difference.path)
    if (!entry) problems.push({ ...difference, problem: 'unlisted' })
    else if (!isDeepStrictEqual(difference.actual === undefined ? missing : difference.actual, entry.value)) {
      problems.push({ ...difference, listed: entry.value, problem: 'changed' })
    }
    at.delete(difference.path)
  }
  return [...problems, ...[...at].map(([path, { value }]) => ({ path, listed: value, problem: 'stale' }))]
}

// What a Mac's list does not account for (`against`), as differences to hold to the Linux one: each with what was read.
export const fromMac = problems => problems.map(({ path, actual, expected, listed: value, problem }) => ({
  path, actual: problem === 'stale' ? asOld : actual, expected: problem === 'unlisted' ? expected : value,
}))

export function describe(theme, { path, actual, expected, listed: value, problem }) {
  const where = `${theme}${path}`, say = JSON.stringify
  if (problem === 'stale') return `${where}: 登记的是 ${say(value)}，实际和旧版一样：把这一条删掉`
  if (problem === 'changed') return `${where}: ${say(actual)} ≠ 登记的 ${say(value)}（旧版 ${say(expected)}）`
  return `${where}: ${say(actual)} ≠ 旧版 ${say(expected)}`
}

// How far apart two readings of a place or a size are, as those are written: a number, px lengths, or a row's
// piece (`words@left/width`); null for anything else. Numbers that mean something else (the Tab order) are not.
const lengths = text => /^(?:-?\d+(?:\.\d+)?px)(?: -?\d+(?:\.\d+)?px)*$/.test(text) ? text.split(' ').map(parseFloat) : null
const piece = text => {
  const [, words, left, width] = /^(.*)@(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/s.exec(text) ?? []
  return left === undefined ? null : { words, at: [Number(left), Number(width)] }
}
const most = (a, b) => a.length === b.length ? Math.max(...a.map((n, i) => Math.abs(n - b[i]))) : null
export function apart(path, old, now) {
  if (typeof old === 'number' && typeof now === 'number') return /\/(?:tab|tabIndex)$/.test(path) ? null : most([old], [now])
  if (typeof old !== 'string' || typeof now !== 'string') return null
  const [a, b] = [lengths(old), lengths(now)]
  if (a && b) return most(a, b)
  const [c, d] = [piece(old), piece(now)]
  return c && d && c.words === d.words ? most(c.at, d.at) : null
}
export const geometry = (path, old, now) => {
  const off = apart(path, old, now)
  return off !== null && off <= 1
}
