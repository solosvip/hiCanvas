import { uiText } from '../../ui/text.js'
import { uiTextEn } from '../../ui/text-en.js'
import { appText } from '../../src/text.js'
import { appTextEn } from '../../src/text-en.js'

// The interface's and the host's words in both languages, side by side (#539): for walking the
// steps of the parts' checks (readings-parts.mjs, written in Chinese) in English, and for finding
// an interface word still shown in Chinese there. A sentence with values is tried with the values
// the steps use (a page's or a picture's number, a percentage).
const han = /[\u3400-\u9fff]/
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
const all = [...pairs(uiText, uiTextEn), ...pairs(appText, appTextEn)].filter(([zh, en]) => han.test(zh) && zh !== en)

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

// The Chinese an English page must not show: every word of two characters or more.
export const chineseWords = [...englishOf.keys()].filter(zh => zh.length >= 2)

// Where Chinese is still expected, until the ticket named brings the English (spec #536): its
// words are listed apart and do not fail the check; words cut off or sticking out there still do.
// A ticket that brings its part's English takes its line out.
const pending = {
  '#541 画板首页、设置、图片结果、模型设置、画板菜单': '.hc-model-dialog, .hc-board-home',
  '#545 渲染层的文字格式条': '[data-text-toolbar]',
}
export const pendingAreas = Object.values(pending).join(', ')
