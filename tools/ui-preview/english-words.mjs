import { uiText } from '../../ui/text.js'
import { uiTextEn } from '../../ui/text-en.js'
import { appText } from '../../src/text.js'
import { appTextEn } from '../../src/text-en.js'

// The interface's and the host's words in both languages, side by side (#539): for walking the
// steps of the parts' checks (readings-parts.mjs, written in Chinese) in English. A sentence with
// values is tried with the values the steps use (a page's or a picture's number, a percentage).
const chineseLetter = /[\u3400-\u9fff]/
const samples = [...Array.from({ length: 12 }, (_, i) => [i + 1]), ...[10, 25, 50, 75, 100, 125, 150, 200, 400, 800].map(n => [`${n}%`])]
function pairs(zh, en, out = []) {
  if (typeof zh === 'string' && typeof en === 'string') out.push([zh, en])
  else if (typeof zh === 'function' && typeof en === 'function' && zh.length === 1) {
    for (const values of samples) {
      try { pairs(zh(...values), en(...values), out) } catch { /* not a value this sentence takes */ }
    }
  } else if (zh && en && typeof zh === 'object' && typeof en === 'object') {
    for (const key of Object.keys(zh)) if (Object.hasOwn(en, key)) pairs(zh[key], en[key], out)
  }
  return out
}
const all = [...pairs(uiText, uiTextEn), ...pairs(appText, appTextEn)].filter(([zh, en]) => chineseLetter.test(zh) && zh !== en)

// Each Chinese word or sentence with its English, the first where a word has two (each place
// keeps its own; the steps look for the first).
export const englishOf = new Map()
for (const [zh, en] of all) if (!englishOf.has(zh)) englishOf.set(zh, en)

// A step's script with the Chinese words it looks for in English: each a whole string in quotes,
// or a name before its keys (「复制副本 — ⌘ D」), so a word inside another sentence (one whose
// English another ticket brings) is left alone; the longest first; written so it stays the same
// inside any kind of quotes.
const escape = text => text.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')
const alternatives = [...englishOf.keys()].sort((a, b) => b.length - a.length).map(escape).join('|')
const words = new RegExp(`(?<=['"\`])(?:${alternatives})(?=\\\\?['"\`]| — )`, 'g')
const quoted = text => text.replace(/[\\'"`]/g, '\\$&').replaceAll('\n', '\\n')
export const inEnglish = script => script.replace(words, zh => quoted(englishOf.get(zh)))

