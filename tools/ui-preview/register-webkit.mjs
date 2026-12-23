// Lists in webkit-differences/<check>.json the places and sizes within a pixel of the old readings
// that the last run of <check> read (its .scratch result), in the group marked `batch`, which it
// writes anew each time; the groups written by hand stay as they are. Prints what is left, to be
// listed by hand with its reason (webkit-differences.mjs). Run from the project's root:
// node tools/ui-preview/register-webkit.mjs <check>
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { against, describe, geometry, listFile, listed } from './webkit-differences.mjs'

export const batchWhy = '字宽、行高：位置和大小差 1 像素以内'
export const resultFile = check => `.scratch/${check === 'ui-kit' ? 'ui-kit-smoke' : `${check}-check`}/result.json`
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
  const result = JSON.parse(await readFile(resultFile(check), 'utf8'))
  if (result.error) throw new Error(`上一次 ${check} 没走完，不能照它登记：${result.error.split('\n')[0]}`)
  const found = Object.fromEntries(themes.map(theme => [theme, result.themes[theme].found]))
  const groups = listWithin(found, await listed(check))
  await mkdir(new URL('.', listFile(check)), { recursive: true })
  await writeFile(listFile(check), `${JSON.stringify({ groups }, null, 2)}\n`)
  const left = themes.flatMap(theme => against(found[theme], groups, theme).map(problem => describe(theme, problem)))
  console.log(left.length ? `还有 ${left.length} 处要写明原因手工登记：\n${left.join('\n')}` : '没有剩下的。')
}
