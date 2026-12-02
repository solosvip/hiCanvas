#!/usr/bin/env node
// One share of the tests for one CI machine: node tools/run-test-shard.mjs 2/3 runs every
// third test file, from the second on, through run-tests.mjs with the files named. The
// shares together are every test file, the same files run-tests.mjs finds by itself.
import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))

export function shareOf(files, index, count) {
  return [...files].sort().filter((_, at) => at % count === index - 1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [index, count] = (process.argv[2] || '').split('/').map(Number)
  if (!(count >= 1 && index >= 1 && index <= count)) throw new Error('用法：node tools/run-test-shard.mjs 第几份/共几份，比如 2/3。')
  const files = ['tools', 'server'].flatMap(dir => readdirSync(join(root, dir)).filter(file => file.endsWith('.test.mjs')).map(file => `${dir}/${file}`))
  const child = spawn(process.execPath, ['tools/run-tests.mjs', ...shareOf(files, index, count)], { cwd: root, stdio: 'inherit' })
  child.once('error', error => { console.error(error); process.exitCode = 1 })
  child.once('exit', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0) })
}
