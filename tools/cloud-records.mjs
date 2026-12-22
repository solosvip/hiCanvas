#!/usr/bin/env node
// What main's run on the cloud leaves for the pull requests (#329): every native check it
// ran records the code it ran (tools/run-native-checks.mjs --record), each machine its own;
// once all of them passed, this puts them together as one set, kept in GitHub's cache for
// the pull requests to choose their checks by (--select). It also keeps how often each
// check retried a screenshot or ran again (tools/run-native-checks.mjs attempt) in main's
// last runs (#337): one that keeps needing it run after run fails main's run, though every
// single run stayed within what one run allows.
//   node tools/cloud-records.mjs settle <folder>
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { markFull } from './native-coverage.mjs'

export const kept = 10, window = 5, limit = 3

// Each machine's tally of retries in a file of its own, named by the kind of checks it ran and its share: the
// first Linux machine, the first Mac and the Mac the shell has to itself are all number 1, and the last two one
// system, so a name made from the system had one tally written into another (#369, #788).
export const retriesFile = (checks, shard = '1/1') => `retries-${checks[0].where}-${shard.split('/')[0]}.json`
const retriesFiles = /^retries-[a-z]+-\d+\.json$/

// The history with this run added, newest last.
export const withRun = (history, run) => [...history, run].slice(-kept)
// The checks that retried in at least `limit` of the last `window` runs.
export function retryingAgain(history) {
  const recent = history.slice(-window), counts = new Map()
  for (const run of recent) for (const [id, retries] of Object.entries(run.retries)) if (retries > 0) counts.set(id, (counts.get(id) ?? 0) + 1)
  return [...counts].filter(([, times]) => times >= limit).map(([id, times]) => ({ id, times, of: recent.length }))
}

export function settle(folder, { commit = process.env.GITHUB_SHA ?? '', now = new Date() } = {}) {
  const file = join(folder, 'retry-history.json'), history = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [], retries = {}
  for (const name of readdirSync(folder).filter(name => retriesFiles.test(name))) {
    Object.assign(retries, JSON.parse(readFileSync(join(folder, name), 'utf8')))
    rmSync(join(folder, name))
  }
  const next = withRun(history, { commit, at: now.toISOString(), retries })
  writeFileSync(file, JSON.stringify(next, null, 1))
  markFull(folder)
  return retryingAgain(next)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, folder] = process.argv.slice(2)
  if (command !== 'settle' || !folder) { console.error('用法：node tools/cloud-records.mjs settle <文件夹>'); process.exit(2) }
  const again = settle(folder), records = readdirSync(folder).filter(name => name.endsWith('.json') && !['retry-history.json', 'last-full.json'].includes(name))
  console.log(`main 的执行记录：${records.length} 项真机检查。`)
  if (again.length) {
    console.error(again.map(({ id, times, of }) => `${id} 在 main 最近 ${of} 次整轮里有 ${times} 次要截图重试或整项重跑，不像偶发：要查。`).join('\n'))
    process.exit(1)
  }
}
