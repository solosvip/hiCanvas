// Writes linux-differences/<check>.json: what GitHub's Linux machines read otherwise than a Mac should
// (webkit-differences.mjs), every value taken from a run there, none by hand. Each is put under the reason it
// belongs to below; one that belongs to none is printed and nothing is written, until it is looked into and
// its place given with its reason. Run from the project's root on what a trial run brought back (its .scratch):
//   gh run download <run> -n try -D <folder>
//   node tools/ui-preview/register-linux.mjs <folder> <check> [--why <path's end> <reason>]
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { against, apart, asOld, fromMac, listFile, listed } from './webkit-differences.mjs'
import { oldOf } from './walks.mjs'
import { gathered, resultFile } from './register-webkit.mjs'

const themes = ['light', 'dark']
export const at = (reading, path) => path.split('/').slice(1).reduce((value, key) => value?.[key], reading)

// How far a place or a size may be off for the fonts to account for it: the widest line of a panel, some 80 long, was
// 4 off and the menu of four rows 8 in its height when the lists were first written (2026-12-23).
export const farthest = 10
// `off`: how far off a place or a size is, null for anything else; `mac` and `now`: what a Mac should read, what was read.
export const reasons = [
  { why: 'Linux 上的字和 Mac 不是同一套，字宽、行高不同：位置和大小差 1 像素以内', batch: true, is: ({ off }) => off !== null && off <= 1 },
  { why: 'Linux 上的字和 Mac 不是同一套，字宽、行高不同：跟着一整行字或好几行字走的位置和大小', is: ({ off }) => off !== null && off <= farthest },
  { why: 'Linux 的 WebKit 不认苹果的系统字样，样式表里只给苹果的那一段不生效：文字的渲染方式和旧版一样（#708）',
    is: ({ mac, now }) => /optimizelegibility/i.test(now) && String(now).replace(/optimizelegibility/i, 'auto') === mac },
  { why: 'Linux 的 WebKit 点了按钮会把焦点给它，和旧版一样，按钮收起后焦点落到页面上；Mac 的不给',
    is: ({ path }) => /\/(?:focus|active)$/.test(path) },
]

// The groups for what each theme's `problems` (fromMac) hold, `old` the old interface's readings; and those of no reason.
export function listLinux(problems, old, given = []) {
  const under = [...reasons, ...given].map(reason => ({ ...reason, light: {}, dark: {} })), left = []
  for (const theme of themes) {
    for (const one of problems[theme]) {
      const now = one.actual === asOld ? at(old[theme], one.path) : one.actual
      const reason = under.find(({ is }) => is({ path: one.path, mac: one.expected, now, off: apart(one.path, one.expected, now) }))
      if (reason) reason[theme][one.path] = one.actual
      else left.push(`${theme}${one.path}: ${JSON.stringify(now)}，Mac 上该是 ${JSON.stringify(one.expected)}`)
    }
  }
  return { groups: under.map(({ why, batch, light, dark }) => gathered({ why, ...batch && { batch } }, { light, dark })).filter(Boolean), left }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder, check, ...rest] = process.argv.slice(2), given = []
  if (!check) throw new Error('要写云端带回来的文件夹和检查的名字：node tools/ui-preview/register-linux.mjs <文件夹> navigation')
  for (let i = 0; i < rest.length; i += 3) {
    if (rest[i] !== '--why' || !rest[i + 2]?.trim()) throw new Error('--why 后面要写路径的结尾和原因。')
    given.push({ why: rest[i + 2], is: ({ path }) => path.endsWith(rest[i + 1]) })
  }
  const result = JSON.parse(await readFile(join(folder, resultFile(check).replace('.scratch/', '')), 'utf8'))
  if (result.error || result.refused.length) throw new Error(`这一次 ${check} 没走完，不能照它登记：${result.error?.split('\n')[0] ?? result.refused}`)
  const mac = await listed(check), problems = {}, old = {}
  for (const theme of themes) {
    problems[theme] = fromMac(against(result.themes[theme].found, mac, theme))
    old[theme] = await oldOf(check, theme)
  }
  const { groups, left } = listLinux(problems, old, given)
  if (left.length) {
    console.error(`${check} 有 ${left.length} 处说不出原因，先查清：\n${left.join('\n')}`)
    process.exit(1)
  }
  const file = listFile(check, 'linux')
  await mkdir(new URL('.', file), { recursive: true })
  await (groups.length ? writeFile(file, `${JSON.stringify({ groups }, null, 2)}\n`) : rm(file, { force: true }))
  console.log(`${check}：${themes.map(theme => problems[theme].length).join('、')} 处${groups.length ? '' : '，不用清单'}`)
}
