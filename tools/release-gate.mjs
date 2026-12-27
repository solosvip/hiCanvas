#!/usr/bin/env node
// A release is held to what used to rest on whoever made it remembering (#338): run before
// npm run desktop:pack builds the app, and before a GitHub release is made by hand
// (tools/merge-guard.mjs). It passes only when the code has nothing uncommitted, all the
// local native checks passed in one go on exactly this code (the fingerprint the run left,
// tools/native-coverage.mjs), where any check is left for this Mac, every cloud check on this
// commit passed, and one round there ran every check whatever had changed (#906): the round after a
// merge leaves out those of a Mac's second looks that the change does not reach (tools/native-later.mjs).
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { cloudVerdict } from './merge-pr.mjs'
import { coverageStore, fingerprint, fullStamp, snapshot } from './native-coverage.mjs'
import { nativeChecks } from './run-native-checks.mjs'

// What stops the release, or null. `local`: whether any check is left that only this Mac runs
// (#716: none at present); with none there is no full pass here to ask for. `rounds`: those of this commit.
export function releaseVerdict({ dirty, stamp, code, checks, rounds, local = true }) {
  if (dirty) return `有没提交的改动，发版只发提交过的代码：\n${dirty}`
  if (local && !stamp?.code) return '本机还没有在这份代码上全部通过过真机检查：先运行 npm run check:native -- --where local --all。'
  if (local && stamp.code !== code) {
    const at = stamp.at.slice(0, 16).replace('T', ' ')
    return `本机上次全部通过（${at} UTC）是在别的代码上：先在当前代码上运行 npm run check:native -- --where local --all。`
  }
  const cloud = cloudVerdict(checks, '发版')
  if (cloud) return `当前提交上${cloud}`
  // Named so by the workflow when it is started by hand (run-name in checks.yml).
  if (rounds.some(round => round.display_title === '整轮 full' && round.conclusion === 'success')) return null
  return '当前提交在 GitHub 上还没有整轮全跑、全过的一次：先运行 gh workflow run checks.yml --ref main -f mode=full，等它全绿。'
}

// Fetch all check runs for a commit, paginating until every one is retrieved.
// ask(path) returns the parsed JSON. Throws if GitHub's reported total exceeds what was actually received.
export function everyCheck(ask, commit) {
  const runs = []
  let page = 1
  let total = null
  while (true) {
    const data = ask(`commits/${commit}/check-runs?per_page=100&page=${page}`)
    const batch = data.check_runs || []
    if (total === null) total = data.total_count
    runs.push(...batch)
    if (batch.length === 0 || runs.length >= (total ?? Infinity)) break
    page++
  }
  if (total !== null && runs.length < total) {
    throw new Error(`GitHub 说有 ${total} 条检查结果，只给了 ${runs.length} 条`)
  }
  return runs
}

// GitHub's check runs of a commit, in the shape cloudVerdict reads.
export const asRollup = runs => runs.map(run => ({ name: run.name, status: run.status.toUpperCase(), conclusion: run.conclusion?.toUpperCase() ?? null }))

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.cwd(), git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
  const store = coverageStore(root), stamp = existsSync(fullStamp(store)) ? JSON.parse(readFileSync(fullStamp(store), 'utf8')) : null
  const commit = git(['rev-parse', 'HEAD']).trim(), ask = path =>
    JSON.parse(execFileSync('gh', ['api', `repos/{owner}/{repo}/${path}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))
  let checks, rounds
  try {
    checks = asRollup(everyCheck(ask, commit))
    rounds = ask(`actions/workflows/checks.yml/runs?head_sha=${commit}`).workflow_runs
  } catch (error) {
    console.error(`不发版：问不到 GitHub 上这个提交的云端检查（${error.message.split('\n')[0]}）。`)
    process.exit(1)
  }
  const local = nativeChecks.some(check => check.where === 'local')
  const dirty = git(['status', '--porcelain']).trimEnd()
  const verdict = releaseVerdict({ dirty, stamp, code: fingerprint(snapshot(root)), checks, rounds, local })
  if (verdict) { console.error(`不发版：${verdict}`); process.exit(1) }
  console.log(`发版核对通过：代码都已提交，${local ? '本机真机检查在这份代码上全部通过' : '本机没有要跑的检查'}，云端检查全绿、整轮全跑过。`)
}
