import { desktopText } from './text.mjs'
import { desktopTextEn } from './text-en.mjs'

// The desktop shell's words in the 界面语言 (spec #536, ADR 0023): its two tables by language
// (desktopWords). What it keeps or throws to say later (a note about the Skill, a failure) carries
// its sentence's name under `desktop.` and the values to fill in, and is said in the language in use
// when it is shown (describeDesktop); its message stays the 简体中文 sentence, as the other layers'.
export const desktopLanguages = Object.freeze(['zh-cn', 'en'])
export const desktopWords = language => language === 'en' ? desktopTextEn : desktopText

const prefix = 'desktop.'
const step = (part, name) => part && typeof part === 'object' && Object.hasOwn(part, name) ? part[name] : undefined
const sentenceAt = (table, key) => key.split('.').reduce(step, table)

// What `said` says in `language`: the shell's own by its table; anything else (a file system's
// failure, a string) as it is.
export function describeDesktop(said, language) {
  const key = said?.wording?.key
  const own = typeof said === 'string' ? said : String(said?.message ?? '')
  if (typeof key !== 'string' || !key.startsWith(prefix)) return own
  const sentence = sentenceAt(desktopWords(language), key.slice(prefix.length))
  if (typeof sentence === 'string') return sentence
  return typeof sentence === 'function' ? sentence(...(Array.isArray(said.wording.values) ? said.wording.values : [])) : own
}

// Something the shell says, kept to be said later: its 简体中文 message and how to say it.
export function desktopSaid(key, values = []) {
  const wording = Object.freeze({ key: prefix + key, values: Object.freeze([...values]) })
  return Object.freeze({ message: describeDesktop({ wording }, 'zh-cn'), wording })
}

// A failure a person can meet, in the shell's words; `options` as Error's (a cause).
export function desktopError(key, values = [], options) {
  const { message, wording } = desktopSaid(key, values)
  return Object.assign(new Error(message, options), { wording })
}
