#!/usr/bin/env node
// After main's run on the cloud (#329): the pull request ran only what its change touched,
// so main runs everything as the net for what that choice missed. When main's run fails
// this opens an issue labelled main-broken (or adds the run to the one open), and
// tools/merge-pr.mjs merges nothing until it is closed, but the pull request that closes it;
// when main's run passes again, the open ones are closed. A run cancelled by the next push
// to main says nothing: that one runs on everything since.
//   node tools/main-alarm.mjs '<the needs of the job as JSON>'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const label = 'main-broken'

// What to do: { act: 'open' | 'add' | 'close' | 'none', failed: [job names] }.
export function decide(results, open) {
  const values = Object.values(results).map(need => need.result)
  if (values.includes('cancelled')) return { act: 'none', failed: [] }
  const failed = Object.entries(results).filter(([, need]) => need.result === 'failure').map(([name]) => name)
  if (failed.length) return { act: open.length ? 'add' : 'open', failed }
  return { act: open.length ? 'close' : 'none', failed }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
  const results = JSON.parse(process.argv[2] || '{}'), run = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
  const open = JSON.parse(gh('issue', 'list', '--label', label, '--state', 'open', '--json', 'number')).map(issue => issue.number)
  const { act, failed } = decide(results, open), commit = (process.env.GITHUB_SHA ?? '').slice(0, 7)
  const what = `main 的提交 ${commit} 上整轮检查没过（${failed.join('、')}）：${run}`
  if (act === 'open') {
    gh('label', 'create', label, '--color', 'B60205', '--description', 'main 上的整轮检查没过，修好或撤销前不合并别的', '--force')
    console.log(gh('issue', 'create', '--label', label, '--title', `main 上的整轮检查没过（${commit}）`, '--body', `${what}\n\nPR 只跑了改动碰得到的检查，main 上全跑是兜底（#329）。这张工单开着时，\`node tools/merge-pr.mjs\` 只合并写了 Closes #<本工单> 的 PR：修好它，或撤销出问题的那次合并。main 再次全过时自动关闭。`))
  } else if (act === 'add') for (const number of open) gh('issue', 'comment', String(number), '--body', `又一次没过：${what}`)
  else if (act === 'close') for (const number of open) gh('issue', 'close', String(number), '--comment', `main 的提交 ${commit} 上整轮检查全过了：${run}`)
  console.log(`main 整轮检查：${{ open: '没过，开了工单', add: '没过，记进开着的工单', close: '全过，关掉了工单', none: '没有要处理的' }[act]}`)
}
