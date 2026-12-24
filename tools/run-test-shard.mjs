#!/usr/bin/env node
// One share of the tests for one CI machine: node tools/run-test-shard.mjs 2/3 runs one of three about
// as long as each other, through run-tests.mjs with the files named. The shares together are every test
// file, the same files run-tests.mjs finds by itself.
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { shareOut } from './renderer-preview/native-part.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

// The files that take two seconds or more on a cloud machine, as run-tests.mjs says at its end (#906). Any other counts
// for one: most of it is the start of its process.
export const fileTimes = JSON.parse(readFileSync(join(root, 'tools/test-file-times.json'), 'utf8'))
const deal = (files, index, count) => shareOut(files.map(id => ({ id, seconds: fileTimes[id] ?? 1 })), index, count)
export const shareOf = (...given) => deal(...given).ids
const testFiles = () => ['tools', 'server'].flatMap(dir =>
  readdirSync(join(root, dir)).filter(file => file.endsWith('.test.mjs')).map(file => `${dir}/${file}`))
// The shares a round's machines take from the same list as the native checks (tools/run-native-checks.mjs --together, #918),
// each about as long as one of those; its files one at a time, as others run beside it.
const parts = 40
export const testShares = Array.from({ length: parts }, (_, i) => ({ id: `tests-${i + 1}`, tests: true, args: [`${i + 1}/${parts}`], where: 'linux' }))
export const testTimes = () => {
  const files = testFiles()
  return Object.fromEntries(testShares.map(({ id }, i) => [id, deal(files, i + 1, parts).seconds]))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [index, count] = (process.argv[2] || '').split('/').map(Number)
  if (!(count >= 1 && index >= 1 && index <= count)) throw new Error('用法：node tools/run-test-shard.mjs 第几份/共几份，比如 2/3。')
  const child = spawn(process.execPath, ['tools/run-tests.mjs', ...shareOf(testFiles(), index, count)], { cwd: root, stdio: 'inherit' })
  child.once('error', error => { console.error(error); process.exitCode = 1 })
  child.once('exit', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0) })
}
