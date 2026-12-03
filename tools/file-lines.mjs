// The one place the source line rules live (AGENTS.md B): a source file has at most 900
// lines, one already over 500 may only get shorter, and a line written or changed has at
// most 160 characters (#361), so the line count cannot be dodged by packing several
// statements or properties into one line. Long lines left untouched are not reported; a
// changed one is laid out again. The commit check (tools/check.mjs, before each commit and
// in the cloud) and the commit questions (tools/commit-quiz.mjs) both ask this module, so
// the numbers are written once.
export const MAX_LINES = 900
export const SHRINK_ONLY_OVER = 500

export function isSourcePath(path) {
  return /\.(?:[cm]?js|jsx|tsx?|py|sh|swift|rs|css)$/.test(path)
}

export function countLines(content) {
  return content === '' ? 0 : content.split('\n').length - Number(content.endsWith('\n'))
}

// What is wrong with a source file of `count` lines that had `previous` lines before
// (undefined for a new file), or null.
export function lineProblem(count, previous) {
  if (count > MAX_LINES) return `${count} 行，超过源码 ${MAX_LINES} 行上限。`
  if (previous > SHRINK_ONLY_OVER && count > previous) return `原文件已超过 ${SHRINK_ONLY_OVER} 行，本次仍在增长。`
  return null
}

export const MAX_WIDTH = 160
// What cannot be broken: an address or data: URL, a long encoded run (a hash, base64).
const unbreakable = /(?:https?:\/\/|data:)\S{40,}|[A-Za-z0-9+/=_-]{80,}/

// Characters, as an editor counts its columns: a Chinese character is one.
export function lineWidth(text) {
  return [...text.replace(/\r$/, '')].length
}

export function isTooWide(text) {
  return lineWidth(text) > MAX_WIDTH && !unbreakable.test(text)
}

// What is wrong with the added lines: "path 第 N 行：M 个字符，…" for each source line too wide.
export function widthProblems(added) {
  return added.filter(entry => isSourcePath(entry.path) && isTooWide(entry.text))
    .map(({ path, line, text }) => `${path} 第 ${line} 行：${lineWidth(text)} 个字符，超过行宽 ${MAX_WIDTH}。`)
}
