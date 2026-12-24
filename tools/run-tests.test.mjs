import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import test, { describe } from 'node:test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { watchdogLimits } from './test-watchdog.mjs'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'hicanvas-gate-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return (name, content) => {
    const file = join(dir, name)
    writeFileSync(file, content)
    return file
  }
}
// Runs `node` with these arguments and waits without holding up the other tests; a run that is not over in time fails.
async function run(args, options = {}) {
  const env = { ...process.env, ...options.env }
  delete env.NODE_TEST_CONTEXT
  const child = spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'], timeout: options.timeout || 8000 })
  let stdout = '', stderr = ''
  child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk })
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk })
  const [status, signal] = await once(child, 'close')
  assert.equal(signal, null, `没按时结束：${args.at(-1)}\n${stdout.slice(-3000)}${stderr.slice(-3000)}`)
  return { status, stdout, stderr }
}
const entry = resolve('tools/run-tests.mjs')
const sandbox = resolve('tools/test-sandbox.mjs')
const preload = resolve('tools/test-report-preload.mjs')
const reporter = pathToFileURL(resolve('tools/test-reporter.mjs')).href

// Each of these starts processes of its own on files of its own and mostly waits for them: several go at once (#918).
describe('运行器', { concurrency: 6 }, () => {
  // The test processes' half: what they ran reaches `node --test` before they force-exit (the
  // preload). The report goes to a file, so a slow reader of `node --test` itself is the other
  // test's matter, not this one's (#419).
  test('强制退出时长报告完整送达：2项实际执行与报告相符，连续5轮', async t => {
    const make = fixture(t)
    const long = (name, marker) => make(name, `
      import test from 'node:test'
      import { appendFileSync } from 'node:fs'
      for(let i=0;i<2;i++) test('case '+i+'，'.repeat(10000),()=>appendFileSync(${JSON.stringify(marker)},'x'))
      setInterval(()=>{},1000) // 保留现有强制结束能力，不因悬挂句柄永远不退出。
    `)
    await Promise.all(Array.from({ length: 5 }, async (_, i) => {
      const marker = make(`ran-${i}.txt`, ''), report = make(`report-${i}.tap`, ''), file = long(`long-${i}.mjs`, marker)
      const tap = ['--test-reporter=tap', `--test-reporter-destination=${report}`]
      const result = await run(['--import', sandbox, '--import', preload, '--test', '--test-force-exit', ...tap, file])
      const reported = readFileSync(report, 'utf8')
      assert.equal(result.status, 0, reported.slice(-3000) + result.stderr)
      assert.equal(readFileSync(marker, 'utf8'), 'xx')
      assert.equal((reported.match(/^ok \d+ /gm) || []).length, 2, '强制退出不能丢掉已经执行的测试结果')
    }))
    const result = await run([entry, long('long.mjs', make('ran.txt', ''))])
    assert.equal(result.status, 0, result.stdout.slice(-3000) + result.stderr)
    assert.match(result.stdout, /登记 2，完成 2/)
    assert.match(result.stdout, /1 个文件，2 项测试/)
  })

  test('真实报告管线人为丢掉1个完成事件：即使Node结果成功也非零退出', async t => {
    const make = fixture(t)
    const file = make('lost.mjs', `import test from 'node:test'; test('first',()=>{}); test('second',()=>{})`)
    const dropReporter = make('drop.mjs', `
      import report from ${JSON.stringify(reporter)}
      async function* drop(source) { for await(const event of source) {
        if(event.type==='test:pass' && event.data.entryFile && event.data.name==='second') continue
        yield event
      }}
      export default source => report(drop(source))
    `)
    const result = await run(['--import', sandbox, '--import', preload, '--test', '--test-force-exit', `--test-reporter=${dropReporter}`, file], {
      env: { HICANVAS_TEST_ENTRY_FILES: JSON.stringify([file]) },
    })
    assert.equal(result.status, 1, result.stdout + result.stderr)
    assert.match(result.stdout, /lost\.mjs.*少 1 项/)
    assert.match(result.stdout, /测试数量核对失败/)
  })

  test('测试文件主动exit(0)丢掉尾部：缺少文件汇总仍然报红', async t => {
    const make = fixture(t)
    const file = make('early.mjs', `import test from 'node:test'; test('never',()=>{}); process.exit(0)`)
    const result = await run([entry, file])
    assert.equal(result.status, 1, result.stdout + result.stderr)
    assert.match(result.stdout, /early\.mjs.*最终汇总/)
  })

  test('导入的测试归到入口文件，套件、子测试和跳过计数一致', async t => {
    const make = fixture(t)
    const helper = make('helper.mjs', `import test from 'node:test'; test('imported',()=>{})`)
    const file = make('nested.mjs', `
      import ${JSON.stringify(pathToFileURL(helper).href)}
      import test, { describe, it } from 'node:test'
      describe('suite',()=>{it('same',()=>{});it.skip('same',()=>{})})
      test('outer',async t=>{await t.test('inner',()=>{})})
    `)
    const result = await run([entry, file])
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.match(result.stdout, /登记 6，完成 6（测试 5，套件 1）/)
  })

  test('测试和 npm run dev 一样跑在开发模式：外面设成正式模式也一样，交给画板的对象被冻结（#412）', async t => {
    const make = fixture(t), model = JSON.stringify(pathToFileURL(resolve('model/index.js')).href)
    const file = make('mode.mjs', `import test from 'node:test'; import assert from 'node:assert/strict'
      import { createCanvasStore } from ${model}
      test('mode', () => {
        assert.equal(process.env.NODE_ENV, 'development')
        const page = { id: 'page:mode', typeName: 'page', name: 'mode', index: 'a1', meta: {} }
        createCanvasStore().put([page])
        assert.ok(Object.isFrozen(page))
      })`)
    const result = await run([entry, file], { env: { NODE_ENV: 'production' } })
    assert.equal(result.status, 0, result.stdout + result.stderr)
  })

  test('空文件不能代替测试执行，真实断言失败仍非零退出', async t => {
    const make = fixture(t)
    const empty = make('empty.mjs', '')
    const good = await run([entry, empty])
    assert.equal(good.status, 1, good.stdout + good.stderr)
    assert.match(good.stdout, /empty\.mjs.*最终汇总/)
    const failed = make('failed.mjs', `import test from 'node:test'; test('broken',()=>{throw Error('expected failure')})`)
    const bad = await run([entry, failed])
    assert.equal(bad.status, 1, bad.stdout + bad.stderr)
    assert.match(bad.stdout, /expected failure/)
    assert.match(bad.stdout, /最终汇总报告失败/)
  })

  // The real hang (#248) was a worker-thread join after exit() had begun; a blocked exit
  // listener stops the process at the same stage, without CPU. `once` hangs only the first
  // time the file runs, as the real one does.
  const hang = `process.on('exit',()=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0))`
  const hangingFile = (make, name, { once = false, body = `test('passes',()=>{})` } = {}) => {
    const marker = `${make('.keep', '')}-${name}.hung`
    return make(name, `import test from 'node:test'; import { existsSync, writeFileSync } from 'node:fs'
      ${body}
      ${once ? `if (!existsSync(${JSON.stringify(marker)})) { writeFileSync(${JSON.stringify(marker)}, ''); ${hang} }` : hang}`)
  }
  const stuckRun = { env: { HICANVAS_TEST_EXIT_LIMIT_MS: '1000' }, timeout: 20000 }

  test('测试都跑完但进程退不出去：限时内结束它、报文件名与退出阶段；重跑还卡就失败', async t => {
    const make = fixture(t)
    const stuck = hangingFile(make, 'stuck-exit.mjs')
    const good = make('fine.mjs', `import test from 'node:test'; test('fine',()=>{})`)
    const result = await run([entry, stuck, good], stuckRun)
    const output = result.stdout + result.stderr
    assert.equal(result.status, 1, output)
    assert.match(output, /stuck-exit\.mjs.*卡在退出阶段/)
    assert.match(result.stdout, /✔ fine/, '其他文件照常跑完并报告')
    assert.match(output, /自动单独重跑一次/)
    assert.match(output, /重跑仍不通过，本次检查不通过/)
  })

  test('只卡第一次的文件：自动单独重跑一次，重跑通过就算通过，并说清楚卡过', async t => {
    const make = fixture(t)
    const stuck = hangingFile(make, 'stuck-once.mjs', { once: true })
    const good = make('fine.mjs', `import test from 'node:test'; test('fine',()=>{})`)
    const result = await run([entry, stuck, good], stuckRun)
    const output = result.stdout + result.stderr
    assert.equal(result.status, 0, output)
    assert.match(output, /stuck-once\.mjs.*卡在退出阶段/)
    assert.match(output, /stuck-once\.mjs 的测试全部通过，只是进程卡在退出阶段（#248），自动单独重跑一次/)
    assert.match(output, /重跑通过，本次检查通过/)
    assert.equal(result.stdout.match(/✔ fine/g).length, 1, '只重跑卡住的文件')
    assert.equal(result.stdout.match(/✔ passes/g).length, 2)
  })

  test('卡在退出之外还有别的失败，或卡住的文件自己有失败的测试：不重跑，直接失败', async t => {
    const make = fixture(t)
    const stuck = hangingFile(make, 'stuck-once.mjs', { once: true })
    const failed = make('failed.mjs', `import test from 'node:test'; test('broken',()=>{throw Error('expected failure')})`)
    const exitsBadly = make('exits-badly.mjs', `import test from 'node:test'; test('ok',()=>{}); process.on('exit',()=>{ process.exitCode = 1 })`)
    const brokenStuck = hangingFile(make, 'broken-once.mjs', { once: true, body: `test('broken',()=>{throw Error('expected failure')})` })
    const [withOther, withBadExit, alone] = await Promise.all([run([entry, stuck, failed], stuckRun),
      run([entry, hangingFile(make, 'stuck-again.mjs', { once: true }), exitsBadly], stuckRun), run([entry, brokenStuck], stuckRun)])
    assert.equal(withOther.status, 1, withOther.stdout + withOther.stderr)
    assert.equal(/自动单独重跑/.test(withOther.stdout + withOther.stderr), false)
    // Its tests pass but its process fails: only the runner's entry for the file says so.
    assert.equal(withBadExit.status, 1, withBadExit.stdout + withBadExit.stderr)
    assert.equal(/自动单独重跑/.test(withBadExit.stdout + withBadExit.stderr), false)
    assert.equal(alone.status, 1, alone.stdout + alone.stderr)
    assert.match(alone.stdout + alone.stderr, /broken-once\.mjs.*卡在退出阶段/)
    assert.equal(/自动单独重跑/.test(alone.stdout + alone.stderr), false)
  })

  test('测试文件超过整体时限还没结束：结束它并报文件名，不冒充退出阶段', async t => {
    const make = fixture(t)
    const busy = make('busy.mjs', `import test from 'node:test'
      test('never yields',()=>{ Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0) })`)
    const result = await run([entry, busy], { env: { HICANVAS_TEST_FILE_LIMIT_MS: '1500' } })
    assert.equal(result.status, 1, result.stdout + result.stderr)
    assert.match(result.stdout + result.stderr, /busy\.mjs.*超过单个文件时限/)
    assert.equal(/卡在退出阶段/.test(result.stdout + result.stderr), false)
  })

  test('时限只能调短不能调长，非法值按默认；正常文件不受影响', async t => {
    const make = fixture(t)
    const good = make('fine.mjs', `import test from 'node:test'; test('fine',()=>{})`)
    for (const value of ['', 'abc', '-1', '0', 'Infinity', '999999999']) {
      assert.deepEqual(watchdogLimits({ HICANVAS_TEST_EXIT_LIMIT_MS: value, HICANVAS_TEST_FILE_LIMIT_MS: value }), watchdogLimits({}))
    }
    const result = await run([entry, good])
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.match(result.stdout, /看门狗：最慢的测试文件是 .*fine\.mjs，约 [\d.]+ 秒（单个文件时限 300 秒）/)
    assert.equal(/卡在退出阶段|超过单个文件时限/.test(result.stdout + result.stderr), false)
  })

  // #756: a failure nobody waited for surfaces after its test has passed, and the force exit ended
  // the process before it did, so the whole run stayed green. Each of these passed that way.
  const late = {
    '没等的异步回调里断言失败': `test('以为测了取消', () => { (async () => { assert.equal(1, 2, 'late-assert') })() })`,
    '过一会儿定时器里才抛错': `test('以为测了定时的一步', () => { setTimeout(() => { throw new Error('late-timer') }, 200) })`,
    '测试文件自己的收尾里没等的失败': `after(() => { (async () => { await null; throw new Error('late-cleanup') })() })
      describe('套件', () => { test('本身是过的', () => {}) })`,
  }
  for (const [shape, body] of Object.entries(late)) test(`测试结束后才报的错整轮报红，并说出是哪一条：${shape}（#756）`, async t => {
    const file = fixture(t)('late.mjs', `import test, { after, describe } from 'node:test'; import assert from 'node:assert/strict'\n${body}`)
    const result = await run([entry, file], { timeout: 20000 })
    assert.equal(result.status, 1, result.stdout + result.stderr)
    assert.match(result.stdout + result.stderr, /没人接住的错误[^\n]*late-(assert|timer|cleanup)/)
  })

  test('测完还挂着长定时器、或把定时器换成假的：不算错，也不一直等（#756）', async t => {
    const make = fixture(t)
    const lingering = make('lingering.mjs', `import test from 'node:test'; test('过', () => { setTimeout(() => {}, 60000) })`)
    const mocked = make('mocked.mjs', `import test, { mock } from 'node:test'; mock.timers.enable({ apis: ['setTimeout', 'setImmediate'] })
      test('过', () => { setTimeout(() => { throw new Error('never') }, 5) })`)
    const result = await run([entry, lingering, mocked], { timeout: 20000 })
    assert.equal(result.status, 0, result.stdout + result.stderr)
  })
})

// Seen 2026-12-04 (#419): `node --test` runs --import preloads only in the test processes, never
// in its own, so a slow reader of its output (a busy machine) cut the report at the pipe's size
// when it force-exited. The report must arrive whole however slowly it is read.
test('读报告的一方很忙、晚读半秒：运行器的报告照样完整送达', async t => {
  const make = fixture(t), marker = make('ran.txt', '')
  const file = make('wide.mjs', `
    import test from 'node:test'
    import { appendFileSync } from 'node:fs'
    for(let i=0;i<2;i++) test('case '+i+'，'.repeat(15000),()=>appendFileSync(${JSON.stringify(marker)},'x'))
    setInterval(()=>{},1000)
  `)
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  const child = spawn(process.execPath, [entry, file], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = '', err = ''
  child.stdout.setEncoding('utf8').on('data', chunk => { out += chunk })
  child.stderr.setEncoding('utf8').on('data', chunk => { err += chunk })
  const closed = once(child, 'close')
  // Busy: this process reads nothing until both tests have run, and half a second more.
  const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms), until = Date.now() + 10000
  while (readFileSync(marker, 'utf8') !== 'xx' && Date.now() < until) sleep(20)
  sleep(500)
  const [code] = await closed
  assert.equal(code, 0, out.slice(-3000) + err)
  assert.match(out, /登记 2，完成 2/)
  assert.match(out, /1 个文件，2 项测试/)
})
