import { desktopText } from './text.mjs'
import { desktopTextEn } from './text-en.mjs'

// The desktop shell's words in the 界面语言 (spec #536, ADR 0023, 0024): its two tables by language
// (desktopWords). What it keeps or throws to say later (a note about the Skill, a failure) carries
// its sentence's name under `desktop.` and the values to fill in, and is said in the language in use
// when it is shown (describeDesktop); its message stays the 简体中文 sentence, as the other layers'.
export const desktopLanguages = Object.freeze(['zh-cn', 'en'])
export const desktopWords = language => language === 'en' ? desktopTextEn : desktopText

// The shell shares no module with the page's layers, so this is its own small copy of how a layer
// says its words (engine/words.js, renderer/words.js).
const prefix = 'desktop.'
const step = (part, name) => part && typeof part === 'object' && Object.hasOwn(part, name) ? part[name] : undefined
const sentenceAt = (table, key) => key.split('.').reduce(step, table)

// What `said` says in `language`: the shell's own by its table (「这一步没做成（代码）」 when the
// table has no sentence by that name); anything else (a file system's failure, a string) as it is.
export function describeDesktop(said, language) {
  const key = said?.wording?.key
  if (typeof key !== 'string' || !key.startsWith(prefix)) return typeof said === 'string' ? said : String(said?.message ?? '')
  const words = desktopWords(language), sentence = sentenceAt(words, key.slice(prefix.length))
  if (typeof sentence === 'string') return sentence
  if (typeof sentence !== 'function') return words.fault(said?.code || 'error')
  return sentence(...(Array.isArray(said.wording.values) ? said.wording.values : []))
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

// A failure only a fault in the program makes (the page passing what it never should): one sentence
// with which part (`code`); what went wrong in full, in English, goes to the log and stays as `detail`.
export function desktopFault(code, detail) {
  globalThis.console?.warn?.(`hiCanvas ${code}: ${detail}`)
  const wording = Object.freeze({ key: `${prefix}fault`, values: Object.freeze([code]) })
  return Object.assign(new Error(desktopText.fault(code)), { code, detail, wording })
}
