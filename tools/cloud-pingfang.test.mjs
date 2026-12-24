import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { downloadChecked } from './cloud-pingfang-download.mjs'

test('装苹方的脚本只在 GitHub 的机器上跑：别处直接拒绝，不下载也不写系统字体目录（#754）', () => {
  const env = { ...process.env }
  delete env.GITHUB_ACTIONS
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('./cloud-pingfang.mjs', import.meta.url))], { env, encoding: 'utf8', timeout: 10000 })
  assert.equal(run.status, 1)
  assert.match(run.stderr, /只在 GitHub 的机器上跑/)
})

const font = Buffer.from('a font'), sum = createHash('sha1').update(font).digest('hex')
const answer = bytes => ({ ok: true, arrayBuffer: async () => bytes })
// Each attempt gets the next of `answers`: an error to throw, or what the server says.
function server(...answers) {
  const asked = [], said = []
  return { asked, said, options: { wait: async () => {}, say: line => said.push(line),
    fetch: async url => { asked.push(url); const next = answers.shift(); if (next instanceof Error) throw next; return next } } }
}

test('苹方下载断网、答错时再试两次，第三次拿到就照常装（#754）', async () => {
  const f = server(new Error('断网'), { ok: false, status: 503 }, answer(font))
  assert.deepEqual(await downloadChecked('https://fonts.example/pingfang.zip', sum, f.options), font)
  assert.equal(f.asked.length, 3)
  assert.deepEqual(f.said, ['苹方下载第 1 次没成（断网），再试。', '苹方下载第 2 次没成（状态 503），再试。'])
})

test('断了一分钟都没拿到对的字体才报下载没成，校验值不对的也算没拿到（#754、#935）', async () => {
  const cut = answer(Buffer.from('cut off')), waited = []
  const f = server(cut, new Error('断网'), new Error('断网'), new Error('断网'), cut, answer(font))
  await assert.rejects(downloadChecked('https://fonts.example/pingfang.zip', sum, { ...f.options, wait: async ms => { waited.push(ms) } }),
    /苹方下载没成（试了 5 次，最后一次：和记下的校验值不一致）/)
  assert.equal(f.asked.length, 5)
  assert.deepEqual(waited, [5000, 10000, 20000, 40000])
})
