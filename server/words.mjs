import { describeEdit, isSaid, sentenceAt } from '../engine/words.js'
import { serverText } from './text.mjs'
import { serverTextEn } from './text-en.mjs'

// The local service's words in the 界面语言 (spec #536, ADR 0023, 0024). A request says which
// language it reads (`x-hicanvas-language`, only the new editor sends one); without it, as MCP and
// the old app ask, the answer is in 简体中文 as it always was. What one of the service's failures says
// is kept apart from how: its sentence's name in the table, under `service.`, and the values to fill
// in, said where the answer is written (describeService). Its message stays the 简体中文 sentence,
// for what reads it as it is (logs, what is kept in a job or a request).
export const serviceWords = language => language === 'en' ? serverTextEn : serverText
export const requestLanguage = req => String(req?.headers?.['x-hicanvas-language'] ?? '').trim().toLowerCase() === 'en' ? 'en' : 'zh-cn'

const prefix = 'service.'
const wording = (key, values = []) => Object.freeze({ key: prefix + key, values: Object.freeze([...values]) })
const isServiceWording = value => typeof value?.key === 'string' && value.key.startsWith(prefix)
const ownMessage = said => String(said?.message ?? '')

// What `said` says in `language`: the service's own by its table, the editing layer's by its own
// (describeEdit), anything else (text, a message of its own) as it is. A value that is itself
// something said is said the same way, in the same language.
export function describeService(said, language) {
  if (said == null || typeof said !== 'object') return String(said ?? '')
  if (!isServiceWording(said.wording)) return describeEdit(said, language, other)
  const sentence = sentenceAt(serviceWords(language), said.wording.key.slice(prefix.length))
  if (typeof sentence === 'string') return sentence
  // A name the table lacks (a test holds every name the service uses to both tables): its message,
  // or the name itself, never an empty answer.
  if (typeof sentence !== 'function') return ownMessage(said) || said.wording.key.slice(prefix.length)
  const fill = value => Array.isArray(value) ? value.map(fill) : isSaid(value) ? describeService(value, language) : value
  return sentence(...(Array.isArray(said.wording.values) ? said.wording.values : []).map(fill))
}
const other = (said, language) => isServiceWording(said?.wording) ? describeService(said, language) : ownMessage(said)

// Something said in the service's words: a notice, a message it keeps, or part of another sentence.
export function serviceSaid(key, values = []) {
  const said = { wording: wording(key, values) }
  return Object.freeze({ message: describeService(said, 'zh-cn'), ...said })
}

// A request turned down, in the service's words: answered with `status`, `extra` its other
// properties (storage, revision).
export function serviceError(key, values = [], status = 400, extra = {}) {
  const { message, wording: worded } = serviceSaid(key, values)
  return Object.assign(new Error(message), { status, ...extra, wording: worded })
}

// Something that went wrong which is not the request's doing (a damaged file, an Agent gone): no
// status, so the answer is the fixed sentence for an unexpected failure; the message stays for logs.
export function serviceFailure(key, values = []) {
  const { message, wording: worded } = serviceSaid(key, values)
  return Object.assign(new Error(message), { wording: worded })
}

// An answer's `warnings` (things said) said in `language`, as the text they always were.
export function notesIn(result, language) {
  if (!Array.isArray(result?.warnings)) return result
  return { ...result, warnings: result.warnings.map(note => describeService(note, language)) }
}
