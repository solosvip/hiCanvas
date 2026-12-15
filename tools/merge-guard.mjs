#!/usr/bin/env node
// A Claude Code hook before every shell command (.claude/settings.json, #336): merging a
// pull request, pushing to main or pushing a version tag by hand is stopped, so that
// everything goes into main through node tools/merge-pr.mjs, which checks first; and a
// GitHub release is made only when tools/release-gate.mjs passes (#338). It reads the
// hook's JSON on stdin; exit 2 stops the command and shows the reason to the agent.
// It looks after hiCanvas only (#667): a command naming another repository, or run in a
// folder of another repository, is that project's business; one whose target it cannot
// tell is stopped as before.
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const start = String.raw`(?:^|[;&|(\n]\s*)(?:[A-Za-z_]\w*=\S*\s+)*`
const word = String.raw`("[^"]*"|'[^']*'|[^\s;&|]+)`
const merges = [new RegExp(`${start}gh\\s+pr\\s+merge\\b`, 'g'), new RegExp(`${start}gh\\s+api\\b[^\\n;&|]*pulls/\\d+/merge\\b`, 'g')]
const releases = new RegExp(`${start}gh\\s+release\\s+create\\b`, 'g')
const pushes = new RegExp(`${start}git\\s+(?:-C\\s+${word}\\s+)?push\\b([^\\n;&|]*)`, 'g')
const changesFolder = new RegExp(`${start}cd\\s+${word}`, 'g')

const tail = '若本次因此发现并修正了具体问题，在 docs/agents/钩子登记册.md 本钩子名下追加一行：日期＋拦住了什么'
export const reason = what => `不许手动${what}：进 main 只走 node tools/merge-pr.mjs <PR 号>，`
  + `它先核对云端全绿、本机真机检查已在这份代码上通过、版本条目都在，过了才合并，并自动打标签、删分支和工作区（#336）。${tail}`

// owner/name of a repository however it is written: an -R value, a remote's URL.
export function repoSlug(text) {
  const parts = String(text).trim().replace(/\.git$/, '').replace(/\/+$/, '').split(/[/:]/).filter(Boolean)
  return parts.slice(-2).join('/').toLowerCase()
}

const unquote = text => text.replace(/^(["'])(.*)\1$/, '$2')

// The command from a match up to the next separator: where its own flags are.
const segmentAt = (command, index) => command.slice(index).replace(/^[;&|(\n\s]+/, '').split(/[\n;&|]/)[0]

// The folder the last cd before index went to, or undefined.
function folderBefore(command, index) {
  const folders = [...command.slice(0, index).matchAll(changesFolder)]
  return folders.length ? unquote(folders.at(-1)[1]) : undefined
}

// Which repository a gh command at index works on: { repo } named in it, or { dir } it runs in.
function ghTarget(command, index) {
  const segment = segmentAt(command, index)
  const named = segment.match(/(?:^|\s)(?:-R|--repo)(?:\s+|=)(\S+)/) ?? segment.match(/repos\/([^/\s]+\/[^/\s]+)\/pulls\//)
  if (named) return { repo: unquote(named[1]) }
  const dir = folderBefore(command, index)
  return dir === undefined ? {} : { dir }
}

// Why the command is stopped, or null. branch(dir): the branch the folder has out (the
// session's own folder when dir is undefined); release(): what stops a release there, or
// null; ours(target): whether { repo } or { dir } (neither: the session's folder) is hiCanvas.
export function stopped(command, branch, release = () => null, ours = () => true) {
  for (const pattern of merges) {
    for (const match of command.matchAll(pattern)) if (ours(ghTarget(command, match.index))) return reason('合并 PR')
  }
  for (const match of command.matchAll(releases)) {
    if (!ours(ghTarget(command, match.index))) continue
    const why = release()
    if (why) return `不发版：${why}（#338，发版前由 tools/release-gate.mjs 核对）。${tail}`
  }
  for (const match of command.matchAll(pushes)) {
    const dir = match[1] === undefined ? folderBefore(command, match.index) : unquote(match[1])
    if (!ours(dir === undefined ? {} : { dir })) continue
    const words = match[2].trim().split(/\s+/).filter(Boolean), places = words.filter(text => !text.startsWith('-'))
    const mainOrTag = /^(?:\+?(?:\S*:)?(?:refs\/heads\/)?main|\S*refs\/tags\/\S*|v\d+\.\d+\.\d+)$/
    if (words.some(text => /^--(?:tags|follow-tags|mirror|all)$/.test(text)) || places.some(text => mainOrTag.test(text))) {
      return reason('推送 main 或版本标签')
    }
    if (places.length <= 1 && !words.includes('--delete') && branch(dir) === 'main') return reason('在 main 上直接推送')
  }
  return null
}

const quiet = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }

function gitIn(folder, args) {
  try { return execFileSync('git', args, { ...quiet, cwd: folder }).trim() } catch { return '' }
}

// The repository a folder belongs to, one for all its worktrees; '' outside any.
function commonDir(folder) {
  const found = gitIn(folder, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  try { return found && realpathSync(found) } catch { return found }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}'), command = input.tool_input?.command ?? '', cwd = input.cwd || process.cwd()
  const project = process.env.CLAUDE_PROJECT_DIR || cwd
  const folder = dir => (dir === undefined ? cwd : resolve(cwd, dir))
  const branch = dir => gitIn(folder(dir), ['branch', '--show-current'])
  const projectRepo = commonDir(project), projectSlug = repoSlug(gitIn(project, ['remote', 'get-url', 'origin']))
  const ours = ({ repo, dir }) => {
    if (repo) return !projectSlug || repoSlug(repo) === projectSlug
    const repoThere = commonDir(folder(dir))
    return !repoThere || !projectRepo || repoThere === projectRepo
  }
  const release = () => {
    try {
      execFileSync(process.execPath, [join(project, 'tools/release-gate.mjs')], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      return null
    } catch (error) { return `${error.stderr || error.message}`.trim().replace(/^不发版：/, '') }
  }
  const message = stopped(command, branch, release, ours)
  if (message) {
    const line = `${new Date().toISOString()} 合并闸门 拦住：${command.split('\n')[0].slice(0, 200)}\n`
    try { appendFileSync(join(project, 'docs/agents/钩子触发日志.log'), line) } catch {}
    process.stderr.write(`${message}\n`)
    process.exit(2)
  }
}
