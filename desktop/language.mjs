import { readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { desktopFault, desktopLanguages } from './words.mjs'

// Released with the page's languageReleased (src/new-editor/language.js, #548), which a test holds
// the same: the shell starts where the page last told it or the computer says, and keeps it. Off, it
// would stay in 简体中文 like the page and keep nothing.
export const shellLanguageReleased = true

// Where the shell's 界面语言 starts (#546): the one the page last told it, else the computer's first
// language, by the page's own rule: Chinese of any kind is 简体中文, anything else (none known too)
// English. Before the release, 简体中文.
export function startingShellLanguage({ kept, system = [], released = shellLanguageReleased }) {
  if (!released) return 'zh-cn'
  if (desktopLanguages.includes(kept)) return kept
  const first = [...(system ?? [])].find(tag => typeof tag === 'string' && tag)
  return /^zh(?:-|$)/i.test(first ?? '') ? 'zh-cn' : 'en'
}

// The shell's 界面语言: where it starts, and the page's word as it changes, kept in the shell's
// settings folder (after the release) so the next start begins there before the page has loaded.
// `onChange` follows each change: the shell builds its menu again and shows open windows in it.
export function createShellLanguage({ configDirectory, system, released = shellLanguageReleased, onChange = () => {} }) {
  const path = join(configDirectory, 'interface-language.json')
  let current = startingShellLanguage({ kept: keptLanguage(path), system, released })
  return {
    get: () => current,
    async tell(value) {
      if (!desktopLanguages.includes(value)) throw desktopFault('language', `The language must be one of ${desktopLanguages.join(', ')}.`)
      if (value === current) return
      current = value
      onChange(value)
      if (released) {
        await mkdir(configDirectory, { recursive: true })
        await writeFile(path, JSON.stringify({ language: value }) + '\n')
      }
    },
  }
}

function keptLanguage(path) {
  try { return JSON.parse(readFileSync(path, 'utf8'))?.language ?? null } catch { return null }
}
