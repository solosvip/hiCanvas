#!/usr/bin/env node
// A Claude Code hook before every shell command (.claude/settings.json, #336): merging a
// pull request, pushing to main or pushing a version tag by hand is stopped, so that
// everything goes into main through node tools/merge-pr.mjs, which checks first; and a
// GitHub release is made only when tools/release-gate.mjs passes (#338). It reads the
// hook's JSON on stdin; exit 2 stops the command and shows the reason to the agent.
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const start = String.raw`(?:^|[;&|(\n]\s*)(?:[A-Za-z_]\w*=\S*\s+)*`
const merges = [new RegExp(`${start}gh\\s+pr\\s+merge\\b`), new RegExp(`${start}gh\\s+api\\b[^\\n;&|]*pulls/\\d+/merge\\b`)]
const releases = new RegExp(`${start}gh\\s+release\\s+create\\b`)
const pushes = new RegExp(`${start}git\\s+(?:-C\\s+\\S+\\s+)?push\\b([^\\n;&|]*)`, 'g')

const tail = '若本次因此发现并修正了具体问题，在 docs/agents/钩子登记册.md 本钩子名下追加一行：日期＋拦住了什么'
export const reason = what => `不许手动${what}：进 main 只走 node tools/merge-pr.mjs <PR 号>，它先核对云端全绿、本机真机检查已在这份代码上通过、版本条目都在，过了才合并，并自动打标签、删分支和工作区（#336）。${tail}`

// Why the command is stopped, or null. branch(): the branch the command's folder has out;
// release(): what stops a release there, or null.
export function stopped(command, branch, release = () => null) {
  if (merges.some(pattern => pattern.test(command))) return reason('合并 PR')
  if (releases.test(command)) { const why = release(); if (why) return `不发版：${why}（#338，发版前由 tools/release-gate.mjs 核对）。${tail}` }
  for (const [, rest] of command.matchAll(pushes)) {
    const words = rest.trim().split(/\s+/).filter(Boolean), places = words.filter(word => !word.startsWith('-'))
    if (words.some(word => /^--(?:tags|follow-tags|mirror|all)$/.test(word)) || places.some(word => /^(?:\+?(?:\S*:)?(?:refs\/heads\/)?main|\S*refs\/tags\/\S*|v\d+\.\d+\.\d+)$/.test(word))) return reason('推送 main 或版本标签')
    if (places.length <= 1 && !words.includes('--delete') && branch() === 'main') return reason('在 main 上直接推送')
  }
  return null
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}'), command = input.tool_input?.command ?? '', cwd = input.cwd || process.cwd()
  const branch = () => { try { return execFileSync('git', ['branch', '--show-current'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return '' } }
  const project = process.env.CLAUDE_PROJECT_DIR || cwd
  const release = () => { try { execFileSync(process.execPath, [join(project, 'tools/release-gate.mjs')], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return null } catch (error) { return `${error.stderr || error.message}`.trim().replace(/^不发版：/, '') } }
  const message = stopped(command, branch, release)
  if (message) {
    try { appendFileSync(join(project, 'docs/agents/钩子触发日志.log'), `${new Date().toISOString()} 合并闸门 拦住：${command.split('\n')[0].slice(0, 200)}\n`) } catch {}
    process.stderr.write(`${message}\n`)
    process.exit(2)
  }
}
