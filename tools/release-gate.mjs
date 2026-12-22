#!/usr/bin/env node
// A release is held to what used to rest on whoever made it remembering (#338): run before
// npm run desktop:pack builds the app, and before a GitHub release is made by hand
// (tools/merge-guard.mjs). It passes only when the code has nothing uncommitted, all the
// local native checks passed in one go on exactly this code (the fingerprint the run left,
// tools/native-coverage.mjs), where any check is left for this Mac, and every cloud check on this
// commit passed.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { cloudVerdict } from './merge-pr.mjs'
import { coverageStore, fingerprint, fullStamp, snapshot } from './native-coverage.mjs'
import { nativeChecks } from './run-native-checks.mjs'

// What stops the release, or null. `local`: whether any check is left that only this Mac runs
// (#716: none at present); with none there is no full pass here to ask for.
export function releaseVerdict({ dirty, stamp, code, checks, local = true }) {
  if (dirty) return `有没提交的改动，发版只发提交过的代码：\n${dirty}`
  if (local && !stamp?.code) return '本机还没有在这份代码上全部通过过真机检查：先运行 npm run check:native -- --where local --all。'
  if (local && stamp.code !== code) {
    const at = stamp.at.slice(0, 16).replace('T', ' ')
    return `本机上次全部通过（${at} UTC）是在别的代码上：先在当前代码上运行 npm run check:native -- --where local --all。`
  }
  const cloud = cloudVerdict(checks, '发版')
  return cloud && `当前提交上${cloud}`
}

// GitHub's check runs of a commit, in the shape cloudVerdict reads.
export const asRollup = runs => runs.map(run => ({ name: run.name, status: run.status.toUpperCase(), conclusion: run.conclusion?.toUpperCase() ?? null }))

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.cwd(), git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
  const store = coverageStore(root), stamp = existsSync(fullStamp(store)) ? JSON.parse(readFileSync(fullStamp(store), 'utf8')) : null
  let checks
  try { checks = asRollup(JSON.parse(execFileSync('gh', ['api', `repos/{owner}/{repo}/commits/${git(['rev-parse', 'HEAD']).trim()}/check-runs?per_page=100`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })).check_runs) } catch (error) { console.error(`不发版：问不到 GitHub 上这个提交的云端检查（${error.message.split('\n')[0]}）。`); process.exit(1) }
  const local = nativeChecks.some(check => check.where === 'local')
  const dirty = git(['status', '--porcelain']).trimEnd()
  const verdict = releaseVerdict({ dirty, stamp, code: fingerprint(snapshot(root)), checks, local })
  if (verdict) { console.error(`不发版：${verdict}`); process.exit(1) }
  console.log(`发版核对通过：代码都已提交，${local ? '本机真机检查在这份代码上全部通过' : '本机没有要跑的检查'}，云端检查全绿。`)
}
