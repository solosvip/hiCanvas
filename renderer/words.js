import { rendererText } from './wording.js'
import { rendererTextEn } from './wording-en.js'

// The renderer's words in the 界面语言 (spec #536, ADR 0023, 0024). What it draws for people takes
// its table by the language the host mounts it with (renderWords); what one of its failures says
// is kept apart from how: its sentence's name in the table, under `render.`, and the values to fill
// in, said where it is shown through describeRender. Its message stays the 简体中文 sentence. A
// public entry of its own, light on purpose: no React, no page, only the two tables, so geometry
// and the app's words can use it. The layers below share no module that could hold how a layer
// says its words, so this is the renderer's own small copy of it (as engine/words.js).
export const renderWords = language => language === 'en' ? rendererTextEn : rendererText
const languages = Object.freeze(['zh-cn', 'en'])

const prefix = 'render.'
const wording = (key, values = []) => Object.freeze({ key: prefix + key, values: Object.freeze([...values]) })
const step = (part, name) => part && typeof part === 'object' && Object.hasOwn(part, name) ? part[name] : undefined
const sentenceAt = (table, key) => key.split('.').reduce(step, table)
const isSaid = value => Boolean(value) && typeof value === 'object' && ('wording' in value || typeof value.message === 'string')
const ownMessage = said => String(said?.message ?? '')

// What `said` says in `language`. The renderer's own: its sentence, or 「这一步没做成（代码）」 with its
// code when the table has none by that name. Anything else by `other`, its own message if none. A
// value that is itself something said is said the same way, in the same language.
export function describeRender(said, language, other = ownMessage) {
  const key = said?.wording?.key
  if (typeof key !== 'string' || !key.startsWith(prefix)) return other(said, language)
  const words = renderWords(language), sentence = sentenceAt(words, key.slice(prefix.length))
  if (typeof sentence === 'string') return sentence
  if (typeof sentence !== 'function') return words.fault(said?.code || 'error')
  const fill = value => Array.isArray(value) ? value.map(fill) : isSaid(value) ? describeRender(value, language, other) : value
  return sentence(...(Array.isArray(said.wording.values) ? said.wording.values : []).map(fill))
}

// What an error says, to fill into another sentence: its message and how to say it, nothing more.
export const saidOf = error => Object.freeze({ message: String(error?.message ?? error), ...error?.wording && { wording: error.wording } })

// A failure a person can meet, in the renderer's words; `extra` are its other properties (a code,
// the sizes it was given, its cause).
export function renderError(key, values = [], { cause, ...extra } = {}) {
  const wordingOf = wording(key, values)
  const error = new Error(describeRender({ wording: wordingOf }, 'zh-cn'), cause === undefined ? undefined : { cause })
  return Object.assign(error, extra, { wording: wordingOf })
}

// A failure only a fault in the program makes (a host passing what it never should): one sentence
// with which part (`code`); what went wrong in full, in English, goes to the log and stays as
// `detail`, with the failure that led to it (`cause`) if there is one.
export function renderFault(code, detail, cause) {
  globalThis.console?.warn?.(`hiCanvas ${code}: ${detail}`)
  const fault = new Error(rendererText.fault(code), cause === undefined ? undefined : { cause })
  return Object.assign(fault, { code, detail, wording: wording('fault', [code]) })
}

// The language a mount is given: one of `languages`.
export function checkedLanguage(value) {
  if (!languages.includes(value)) throw renderFault('renderer', `The language must be one of ${languages.join(', ')}.`)
  return value
}
