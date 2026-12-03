// The one place the source line rules live (AGENTS.md B): a source file has at most 900
// lines, and one already over 500 may only get shorter. The commit check (tools/check.mjs)
// and the commit questions (tools/commit-quiz.mjs) both ask this module, so the numbers
// are written once.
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
