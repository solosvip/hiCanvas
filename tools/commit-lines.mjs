// The line rules commit by commit (#362). In the cloud each commit of a pull request is held
// to the line rules (tools/file-lines.mjs) against its own parent, not only the pull request
// as a whole: main keeps every commit (merges are not squashed), so each one is a place to
// go back to. A commit whose message has a line 「行数例外：<原因>」, written only once the
// user agreed (AGENTS.md B), is let through and named; such a commit is made with
// `git commit --no-verify`, past the local commit check.
import { execFileSync } from 'node:child_process'
import { countLines, isSourcePath, lineProblem, widthProblems } from './file-lines.mjs'
import { addedLines, parseNameStatus } from './git-diff.mjs'

export const EXCEPTION = /^行数例外[:：]\s*\S.*$/m

// { errors, excepted } for the commits after `base` up to HEAD in `root`, merges left out.
export function checkCommits(root, base) {
  const git = args => execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024,
  })
  const errors = [], excepted = []
  for (const commit of git(['rev-list', '--reverse', '--no-merges', `${base}..HEAD`]).split('\n').filter(Boolean)) {
    const message = git(['log', '-1', '--format=%B', commit])
    const name = `提交 ${commit.slice(0, 7)}「${message.split('\n')[0].slice(0, 40)}」`
    if (EXCEPTION.test(message)) {
      excepted.push(`${name}：${message.match(EXCEPTION)[0]}`)
      continue
    }
    const parent = `${commit}^`
    for (const change of parseNameStatus(git(['diff', '--name-status', '-z', '-M', parent, commit]))) {
      if (change.status === 'D' || !isSourcePath(change.path)) continue
      const count = countLines(git(['show', `${commit}:${change.path}`]))
      const previous = change.status === 'A' ? undefined : countLines(git(['show', `${parent}:${change.from ?? change.path}`]))
      const problem = lineProblem(count, previous)
      if (problem) errors.push(`${name}：${change.path}：${problem}`)
    }
    const diff = git(['diff', '-U0', '--no-color', '--no-ext-diff', '-M', parent, commit])
    for (const problem of widthProblems(addedLines(diff))) errors.push(`${name}：${problem}`)
  }
  return { errors, excepted }
}
