import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

test('装苹方的脚本只在 GitHub 的机器上跑：别处直接拒绝，不下载也不写系统字体目录（#754）', () => {
  const env = { ...process.env }
  delete env.GITHUB_ACTIONS
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('./cloud-pingfang.mjs', import.meta.url))], { env, encoding: 'utf8', timeout: 10000 })
  assert.equal(run.status, 1)
  assert.match(run.stderr, /只在 GitHub 的机器上跑/)
})
