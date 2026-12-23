// The values table holds every value and nothing else does: names used but not written, written but not used, values left
// in another sheet; classes styled but never given.
import { readFileSync, readdirSync } from 'node:fs'
import { styleLiterals } from '../../style-values.mjs'

const read = path => readFileSync(path, 'utf8'),
  all = (folder, kind) =>
    readdirSync(folder)
      .filter(name => kind.test(name))
      .map(name => [name, read(`${folder}/${name}`)])
const sheets = all('tools/studio-preview/css', /\.css$/),
  code = [...all('ui/studio', /\.js$/), ...all('tools/studio-preview', /\.(js|css|html)$/)],
  files = [...sheets, ...code],
  text = files.map(([, one]) => one).join('\n'),
  table = Object.fromEntries(sheets)['tokens.css']
const names = (from, pattern) => new Set([...from.matchAll(pattern)].map(([, name]) => name))
const project = ['src/styles/tokens.css', 'src/styles/ui-tokens.css'].map(read).join('\n'),
  // Radix sets some itself; the interface sets one by its name.
  written = new Set([...names(project, /(--[\w-]+)\s*:/g), ...names(text, /(--[\w-]+)['"]?\s*:/g), ...names(text, /setProperty\('(--[\w-]+)'/g)]),
  own = [...names(table, /(--st-[\w-]+)\s*:/g)],
  used = names(text, /var\((--[\w-]+)/g),
  // Named in part, the rest filled in: `var(--st-paper${…})`.
  begun = [...names(text, /var\((--[\w-]+)\$\{/g)]
const styled = names(sheets.map(([, sheet]) => sheet.replace(/\/\*[\s\S]*?\*\//g, '')).join('\n'), /\.(st-[\w-]+)/g),
  given = code.map(([, one]) => one).join('\n')

const wrong = [
  ['用到了、表里没有', [...used].filter(name => !written.has(name) && !begun.includes(name) && !name.startsWith('--radix-'))],
  ['表里有、没人用', own.filter(name => !used.has(name) && !begun.some(one => name.startsWith(one)) && !new RegExp(`['"\`]${name}`).test(text))],
  [
    '别的样式里还写着数值',
    sheets
      .filter(([name]) => name !== 'tokens.css')
      .flatMap(([name, sheet]) => styleLiterals(name, sheet).map(one => `${name} ${JSON.stringify(one)}`)),
  ],
  ['写了样式、界面里没有这个类', [...styled].filter(name => !new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(given))],
].filter(([, list]) => list.length)
for (const [what, list] of wrong) console.log(`✗ ${what}：${list.slice(0, 30).join('、')}`)
console.log(wrong.length ? `${wrong.length} 处不对` : `都对，表里 ${own.length} 个数值`)
process.exitCode = wrong.length ? 1 : 0
