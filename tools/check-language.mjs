import { parse } from '@babel/parser'

// The 界面语言 (spec #536): the app's words are in 简体中文 and English, each layer's in a table of
// its own with both. Two checks hold that without anyone remembering it:
// 1. Words a person sees in Chinese (string literals, template text and JSX text, outside
//    comments and tests) only stand in the text tables and the exceptions below.
// 2. Each table's English has the same names as its Chinese, and the same values to fill in
//    (a function takes the same ones as its Chinese one); a table not yet complete may leave parts out.

// Each layer's words: the Chinese original and the English, by file and export.
export const textTables = Object.freeze([
  { name: '界面层', original: ['ui/text.js', 'uiText'], english: ['ui/text-en.js', 'uiTextEn'], complete: true },
  { name: '工作室界面', original: ['ui/studio/text.js', 'studioText'], english: ['ui/studio/text-en.js', 'studioTextEn'], complete: true },
  { name: '应用层（宿主、首页、设置）', original: ['src/text.js', 'appText'], english: ['src/text-en.js', 'appTextEn'], complete: true },
  { name: '编辑层', original: ['engine/text.js', 'engineText'], english: ['engine/text-en.js', 'engineTextEn'], complete: true },
  { name: '渲染层', original: ['renderer/wording.js', 'rendererText'], english: ['renderer/wording-en.js', 'rendererTextEn'], complete: true },
  { name: '内容通道', original: ['content-channel/text.js', 'contentText'], english: ['content-channel/text-en.js', 'contentTextEn'], complete: true },
  { name: '桌面外壳', original: ['desktop/text.mjs', 'desktopText'], english: ['desktop/text-en.mjs', 'desktopTextEn'], complete: true },
  { name: '本机服务', original: ['server/text.mjs', 'serverText'], english: ['server/text-en.mjs', 'serverTextEn'], complete: true },
])

// Where Chinese stays for good, and why.
const exceptions = Object.freeze([
  ['mcp/', '写给接入的 AI 看的工具说明，不随界面语言（规格 #536 不做）'],
  ['src/agent-prompts.js', '交给 Agent 的提示词，写给 AI 看'],
  ['renderer/fonts/calibration.js', '量字体用的中文样字，不是给人看的字'],
  ['renderer/text-bidi.js', '成对括号的字符表（含全角括号），排版用，不是给人看的字'],
  ['renderer/text-fallback.js', '中文标点的字符表，排版换字体用，不是给人看的字'],
  ['server/fixed-words.mjs', '本机服务交给 AI 的提示词（Agent、生图模型）和写进画板数据的内部页名，不随界面语言'],
  ['server/test-helpers.mjs', '服务测试用的辅助代码'],
  ['server/fixtures/', '服务测试用的样本'],
  ['ui/language-names.js', '语言菜单里每种语言用它自己的字写名字，不随界面语言（#548）'],
])

// Parts whose words are not in tables yet, each with the ticket that moves them (spec #536). A
// path ending in `/` is the whole folder, `/*` only the files right in it. A ticket done takes
// its rows away. Since #548 released the language, none may be left (language-check.test.mjs).
export const pendingLanguage = Object.freeze([])

const scanned = /^(?:ui|src|engine|renderer|content-channel|server|desktop|model|bin|mcp)\/.+\.(?:[cm]?js|jsx)$/
const chinese = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/
export const hasChinese = text => chinese.test(text)
export const covers = (rule, path) => rule.endsWith('/*') ? path.startsWith(rule.slice(0, -1)) && !path.slice(rule.length - 1).includes('/')
  : rule.endsWith('/') ? path.startsWith(rule) : path === rule

export function languageScope(path) {
  if (!scanned.test(path) || /\.test\.[cm]?jsx?$/.test(path)) return 'outside'
  if (textTables.some(table => table.original[0] === path || table.english[0] === path)) return 'table'
  if (exceptions.some(([rule]) => covers(rule, path))) return 'exception'
  if (pendingLanguage.some(([rule]) => covers(rule, path))) return 'pending'
  return 'checked'
}

// Each piece of text in a source file that holds Chinese, with its line.
export function chineseText(source) {
  const found = []
  const ast = parse(source, { sourceType: 'unambiguous', plugins: ['jsx'], errorRecovery: true })
  const visit = node => {
    if (!node || typeof node.type !== 'string') return
    const text = node.type === 'StringLiteral' || node.type === 'DirectiveLiteral' || node.type === 'JSXText' ? node.value
      : node.type === 'TemplateElement' ? node.value.cooked ?? node.value.raw : null
    if (text && chinese.test(text)) found.push({ line: node.loc.start.line, text: text.trim() })
    for (const [key, value] of Object.entries(node)) {
      if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments' || key === 'innerComments') continue
      if (Array.isArray(value)) value.forEach(visit)
      else if (value && typeof value === 'object') visit(value)
    }
  }
  visit(ast.program)
  return found
}

export function checkVisibleChinese(files, contents) {
  const errors = []
  for (const path of files) {
    if (languageScope(path) !== 'checked' || !contents.has(path)) continue
    let found
    try { found = chineseText(contents.get(path)) } catch (error) {
      errors.push(`${path}：读不懂这个文件，查不了里面有没有中文（${error.message}）。`)
      continue
    }
    for (const { line, text } of found.slice(0, 3)) {
      errors.push(`${path}:${line}：给人看的中文「${text.slice(0, 30)}」要放进这一层的文字表，配上英文（规格 #536）；写给程序员的说明用英文。`)
    }
    if (found.length > 3) errors.push(`${path}：另有 ${found.length - 3} 处中文同上。`)
  }
  return errors
}

// What a sentence with values to fill in takes, as written: `count`, `{label,name}`, `(a,b)`.
function takes(sentence) {
  const source = sentence.toString()
  const listed = source.match(/^\s*(?:async\s+)?(?:function\b[^(]*)?\(([^)]*)\)/) ?? source.match(/^\s*(?:async\s+)?([\w$]+)\s*=>/)
  return (listed?.[1] ?? '').replace(/\s+/g, '')
}

// The English against the Chinese, part by part: the same names all the way down, a function
// where the Chinese has one and taking the same values. Returns what does not match.
export function compareTextTables(original, english, { complete = true, where = '' } = {}) {
  const errors = []
  const walk = (zh, en, at) => {
    if (en === undefined) { if (complete || at.includes('.')) errors.push(`${where}${at}：缺英文。`); return }
    if (typeof zh === 'function' || typeof en === 'function') {
      if (typeof zh !== typeof en) errors.push(`${where}${at}：中文和英文一个是要填值的句子、一个不是。`)
      else if (zh.length !== en.length) errors.push(`${where}${at}：中文填 ${zh.length} 个值，英文填 ${en.length} 个。`)
      else if (takes(zh) !== takes(en)) errors.push(`${where}${at}：中文填的是 ${takes(zh)}，英文填的是 ${takes(en)}。`)
      return
    }
    if (zh && typeof zh === 'object') {
      if (!en || typeof en !== 'object') { errors.push(`${where}${at}：中文是一组字，英文不是。`); return }
      for (const key of Object.keys(zh)) walk(zh[key], en[key], at ? `${at}.${key}` : key)
      for (const key of Object.keys(en)) if (!(key in zh)) errors.push(`${where}${at ? `${at}.` : ''}${key}：中文里没有这一项。`)
      return
    }
    if (typeof en !== typeof zh) errors.push(`${where}${at}：中文和英文的写法对不上。`)
    else if (typeof zh === 'string' && !en.trim() !== !zh.trim()) errors.push(`${where}${at}：英文是空的。`)
  }
  walk(original, english, '')
  return errors
}
