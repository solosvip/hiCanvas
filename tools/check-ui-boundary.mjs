import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { importSpecifiers } from './source-imports.mjs'

// The interface layer's border (ADR 0021, #437). Inside ui/ a file reaches the editing layer
// only through its public entry, the renderer only for its icons and plain geometry, and of
// packages only React, the MIT state packages, the locked Lucide and Radix (never tldraw's
// restricted ones); outside the parts' own folder (ui/kit/) it reaches them only through their
// entry (#442). The minimal interface (ui/minimal/, #444) reaches of ui/ only the parts' entry and
// the words, none of the default interface. The words' two tables are read only by ui/language.js,
// so that every part takes them in the 界面语言 (#538). The product (src/) reaches ui/ only through
// its entries and the style sheets.
const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const reachable = new Set(['engine/index.js', 'renderer/icons.js', 'renderer/geometry.js'])
const packages = /^(?:react|react-dom|@tldraw\/state|@tldraw\/state-react|lucide-react|radix-ui)(?:\/|$)/
const entries = new Set(['ui/index.js', 'ui/kit/index.js', 'ui/kit/kit.css', 'ui/ui.css', 'ui/minimal/index.js', 'ui/minimal/minimal.css'])
const minimalReach = new Set(['ui/kit/index.js', 'ui/language.js'])
const wordTables = new Set(['ui/text.js', 'ui/text-en.js'])

async function files(root, folder) {
  const found = []
  async function walk(path) {
    let list
    try { list = await readdir(join(root, path), { withFileTypes: true }) } catch (error) { if (error.code === 'ENOENT') return; throw error }
    for (const entry of list) {
      const next = join(path, entry.name)
      if (entry.isDirectory()) await walk(next)
      else if (/\.(?:m?js|jsx)$/.test(entry.name)) found.push(next)
    }
  }
  await walk(folder)
  return found
}

export async function checkUiBoundary({ root = projectRoot } = {}) {
  const problems = []
  for (const file of await files(root, 'ui')) {
    for (const specifier of importSpecifiers(await readFile(join(root, file), 'utf8'), { dynamic: true })) {
      if (specifier === null) { problems.push(`${file} 的动态引用没写明路径，查不了边界`); continue }
      if (!specifier.startsWith('.')) {
        if (!packages.test(specifier)) problems.push(`${file} 引用了界面层不允许的包：${specifier}`)
        continue
      }
      const target = relative(root, resolve(root, dirname(file), specifier)).split('\\').join('/')
      if (!target.startsWith('ui/') && !reachable.has(target)) problems.push(`${file} 越过界面层的边界引用了 ${target}`)
      else if (wordTables.has(target) && file !== 'ui/language.js') {
        problems.push(`${file} 直接引用了文字表 ${target}：界面上的字要经 ui/language.js 的 useUiText 按界面语言取`)
      }
      else if (target.startsWith('ui/kit/') && !file.startsWith('ui/kit/') && target !== 'ui/kit/index.js') {
        problems.push(`${file} 没经零件入口 ui/kit/index.js 引用了零件内部的 ${target}`)
      } else if (file.startsWith('ui/minimal/') && target.startsWith('ui/') && !target.startsWith('ui/minimal/') && !minimalReach.has(target)) {
        problems.push(`${file} 是极简界面，只能用零件入口和界面语言的字，不能引用默认界面的 ${target}`)
      }
    }
  }
  for (const file of await files(root, 'src')) {
    for (const specifier of importSpecifiers(await readFile(join(root, file), 'utf8'), { dynamic: true })) {
      if (!specifier?.startsWith('.')) continue
      const target = relative(root, resolve(root, dirname(file), specifier)).split('\\').join('/')
      if (target.startsWith('ui/') && !entries.has(target)) problems.push(`${file} 没经公开入口引用了界面层内部的 ${target}`)
    }
  }
  if (problems.length) throw new Error(`界面层边界：\n${problems.join('\n')}`)
}
