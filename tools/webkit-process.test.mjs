import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { runWebKitProcess } from './renderer-preview/webkit-process.mjs'

test('WebKit 进程：给了 told 就把它在 stderr 说的话交给它，退出码照给；标注检查的路径红例靠它看为什么停（#622）', async t => {
  const base = resolve(import.meta.dirname, '../.scratch')
  await mkdir(base, { recursive: true })
  const directory = await mkdtemp(join(base, 'webkit-process-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const script = join(directory, 'says.mjs')
  await writeFile(script, "process.stderr.write(`said on stderr: ${process.argv.at(-1)}\\n`)\nprocess.exit(3)\n")
  const heard = []
  const code = await runWebKitProcess(script, 'synthetic-manifest.json', { timeout: 10000, late: '太慢', told: chunk => heard.push(String(chunk)) })
  assert.equal(code, 3)
  assert.equal(heard.join(''), 'said on stderr: synthetic-manifest.json\n')
})
