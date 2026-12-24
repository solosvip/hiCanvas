// Lists in webkit-differences/<check>.json the places and sizes within a pixel of the old readings
// that the last run of <check> read (its .scratch result), in the group marked `batch`, which it
// writes anew each time; the groups written by hand stay as they are. Prints what is left, to be
// listed by hand with its reason (webkit-differences.mjs). Run from the project's root:
// node tools/ui-preview/register-webkit.mjs <check>
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { against, describe, geometry, listFile, listed } from './webkit-differences.mjs'

export const batchWhy = '字宽、行高：位置和大小差 1 像素以内'
// What a run of <check> read, by theme, from the project's `.scratch` (`folder`): in one go, or in shares, each with
// some of its pieces (stages.mjs), every one of which must be there.
export async function readResult(folder, check) {
  const whole = `${check === 'ui-kit' ? 'ui-kit-smoke' : `${check}-check`}`
  const read = name => readFile(join(folder, name, 'result.json'), 'utf8').then(JSON.parse, () => null)
  const splits = (await readdir(folder)).filter(name => name.startsWith(`${whole}-1-of-`)).map(name => Number(name.split('-').at(-1)))
  if (splits.length > 1) throw new Error(`${check} 有分 ${splits.join(' 份、')} 份的几次读数，先只留要用的那一次。`)
  const names = splits.length ? Array.from({ length: splits[0] }, (_, index) => `${whole}-${index + 1}-of-${splits[0]}`) : [whole]
  const results = await Promise.all(names.map(read)), taken = {}
  if (results.includes(null)) throw new Error(`没有 ${check} 的全部读数，不能登记。`)
  const [error] = results.flatMap(one => [one.error, ...one.refused].filter(Boolean))
  for (const [theme, one] of results.flatMap(({ themes }) => Object.entries(themes))) {
    const all = taken[theme] ??= { found: [], actual: {} }
    all.found.push(...one.found)
    Object.assign(all.actual, one.actual)
  }
  if (error) throw new Error(`这一次 ${check} 没走完，不能照它登记：${error.split('\n')[0]}`)
  if (!themes.every(theme => taken[theme])) throw new Error(`没有 ${check} 浅色、深色两份读数，不能登记。`)
  return taken
}
const themes = ['light', 'dark']
const sorted = entries => Object.fromEntries(Object.entries(entries).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })))

// A group of `head` (its reason) with what each theme's list holds, what is the same in both once; null if there is nothing.
export function gathered(head, { light, dark }) {
  const both = Object.fromEntries(Object.entries(light).filter(([path, value]) => isDeepStrictEqual(dark[path], value)))
  const rest = theme => sorted(Object.fromEntries(Object.entries(theme).filter(([path]) => !(path in both))))
  const held = Object.entries({ both: sorted(both), light: rest(light), dark: rest(dark) }).filter(([, paths]) => Object.keys(paths).length)
  return held.length ? { ...head, ...Object.fromEntries(held) } : null
}

// The groups with the batch group made anew from each theme's differences `found`.
export function listWithin(found, groups) {
  const byHand = groups.filter(group => !group.batch), batch = {}
  for (const theme of themes) {
    batch[theme] = Object.fromEntries(against(found[theme], byHand, theme)
      .filter(({ path, actual, expected, problem }) => problem === 'unlisted' && geometry(path, expected, actual))
      .map(({ path, actual }) => [path, actual]))
  }
  return [...byHand, gathered({ why: batchWhy, batch: true }, batch)].filter(Boolean)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv[2]
  if (!check) throw new Error('要写检查的名字：node tools/ui-preview/register-webkit.mjs navigation')
  const taken = await readResult('.scratch', check), found = Object.fromEntries(themes.map(theme => [theme, taken[theme].found]))
  const groups = listWithin(found, await listed(check))
  await mkdir(new URL('.', listFile(check)), { recursive: true })
  await writeFile(listFile(check), `${JSON.stringify({ groups }, null, 2)}\n`)
  const left = themes.flatMap(theme => against(found[theme], groups, theme).map(problem => describe(theme, problem)))
  console.log(left.length ? `还有 ${left.length} 处要写明原因手工登记：\n${left.join('\n')}` : '没有剩下的。')
}
