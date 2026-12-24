import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { keepBrowser, mayAsk } from './native-browser.mjs'

// Stands in for the program that keeps the browser (renderer-preview/webkit-lane.mjs): it says what it was given, and ends
// with the code the manifest names, or dies, or never ends.
const program = `process.on('message', ({ script, manifest, environment }) => {
  process.send({ said: [script, manifest, environment.HICANVAS_NATIVE_PART].join(' ') + '\\n' })
  if (manifest === 'dies') process.stderr.write('gone\\n', () => process.exit(7))
  else if (manifest !== 'hangs') process.send({ code: Number(manifest) })
})`
// Stands in for a check: what became of what it asked for, and in which process.
const asking = pathToFileURL(resolve(import.meta.dirname, 'renderer-preview/webkit-process.mjs')).href
const check = suite => `import { runWebKitProcess } from ${JSON.stringify(asking)}
const [manifest, apart] = process.argv.slice(2), told = {}
const options = { timeout: manifest === 'hangs' ? 300 : 20000, late: '太慢', started: pid => { told.pid = pid }, apart: Boolean(apart) }
await runWebKitProcess(${JSON.stringify(suite)}, manifest, options).then(code => { told.code = code }, error => { told.error = error.message })
console.log(JSON.stringify(told))`

async function lane(t) {
  const base = resolve(import.meta.dirname, '../.scratch')
  await mkdir(base, { recursive: true })
  const folder = await mkdtemp(join(base, 'native-browser-test-')), at = name => join(folder, name)
  t.after(() => rm(folder, { recursive: true, force: true }))
  await writeFile(at('program.mjs'), program)
  await writeFile(at('webkit-suite.mjs'), 'process.exit(5)')
  await writeFile(at('check.mjs'), check(at('webkit-suite.mjs')))
  const browser = keepBrowser(process.env, { start: env => spawn(process.execPath, [at('program.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] }) })
  t.after(() => browser.stop())
  return async (...asked) => {
    const env = { ...process.env, ...mayAsk, HICANVAS_NATIVE_PART: '2/3' }
    const child = spawn(process.execPath, [at('check.mjs'), ...asked], { env, stdio: ['ignore', 'pipe', 'inherit', 'ipc'] })
    let said = '', out = ''
    browser.serve(child, chunk => { said += chunk })
    child.stdout.on('data', chunk => { out += chunk })
    await once(child, 'close')
    return { ...JSON.parse(out), said }
  }
}

test('同一路的检查共用一个浏览器程序：一项接一项交给它，说的话进各自的输出，结果照给（#918）', async t => {
  const run = await lane(t), first = await run('0'), second = await run('3')
  assert.deepEqual(first, { pid: first.pid, code: 0, said: 'webkit-suite.mjs 0 2/3\n' })
  assert.deepEqual(second, { pid: first.pid, code: 3, said: 'webkit-suite.mjs 3 2/3\n' })
})

test('一项没过，浏览器跟着换新的：它可能留下一个再不应答的网页，下一项不受牵连（#918）', async t => {
  const run = await lane(t), failed = await run('3'), next = await run('0')
  assert.equal(failed.code, 3)
  assert.equal(next.code, 0)
  assert.notEqual(next.pid, failed.pid)
})

test('它自己倒了，手上那项算没过，说过的话留着；下一项换一个新的（#918）', async t => {
  const run = await lane(t), fallen = await run('dies'), next = await run('0')
  assert.equal(fallen.code, 1)
  assert.equal(fallen.said, 'webkit-suite.mjs dies 2/3\ngone\n')
  assert.equal(next.code, 0)
  assert.notEqual(next.pid, fallen.pid)
})

test('一项超时，连它一起停掉，按那项自己的话报；下一项换一个新的（#918）', async t => {
  const run = await lane(t), late = await run('hangs'), next = await run('0')
  assert.equal(late.error, '太慢')
  assert.equal(next.code, 0)
  assert.notEqual(next.pid, late.pid)
})

test('会改掉自己程序的那几段照旧单独开一个（#918）', async t => {
  const run = await lane(t), apart = await run('0', 'apart')
  assert.equal(apart.code, 5)
  assert.equal(apart.said, '')
})
