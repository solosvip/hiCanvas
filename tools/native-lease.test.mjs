import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { holdMachine, localConfig, localConfigPath, screenLocked, whileLocked } from './native-lease.mjs'
import { pruneList } from './scratch-prune.mjs'

// The local native checks queue on this Mac's whiteboard themselves (#335): a fake
// whiteboard answers like the real one and keeps what it was asked.
function whiteboard({ views = [], refuse = null, late = null } = {}) {
  const calls = []
  const board = (verb, ...args) => {
    const resource = args[args.indexOf('--资源') + 1]
    calls.push(verb === '查看' ? verb : `${verb} ${resource}`)
    if (verb === '查看') return { code: 0, out: views.shift() ?? '' }
    if (verb === '申请' && resource === refuse) return { code: 1, out: '资源名不对' }
    if (verb === '申请') return { code: 0, out: `${resource}：${resource === late ? '还没轮到，前面还有 1 个' : '轮到你了，可以开始'}\n` }
    if (verb === '等待' && resource === late) return { code: 2, out: `${resource}：等了 1 分钟还没轮到` }
    return { code: 0, out: '' }
  }
  return { board, calls }
}
const run = (board, more = {}) => holdMachine({
  config: { board: ['whiteboard'], yieldTo: ['other 全量检查'] }, board, name: 'hiCanvas 检查 wt', resources: ['hiCanvas 全量检查', 'hiCanvas 端口 43400-43401'],
  ports: [43400, 43401], minutes: 10, note: '本机真机检查', wait: 0, log: () => {}, portFree: async () => true, ...more,
})

test('本机检查：先等要让路的项目，再一项项登记、排到再登记下一项（端口在轮到机器后才登记，排队时不会到期，#594），跑完释放；释放两次也只释放一次', async () => {
  const { board, calls } = whiteboard({ views: ['other 全量检查：himind 占用中，到 12:08\n', 'other 全量检查：himind 占用中，到 12:08\nmine 全量检查：x 占用中', 'mine 全量检查：x 占用中\n'] })
  const lines = [], release = await run(board, { log: line => lines.push(line) })
  assert.deepEqual(calls, ['查看', '查看', '查看', '申请 hiCanvas 全量检查', '等待 hiCanvas 全量检查', '申请 hiCanvas 端口 43400-43401', '等待 hiCanvas 端口 43400-43401'])
  assert.equal(lines.length, 1, '等让路只说一次'); assert.match(lines[0], /himind 占用中/)
  release(); release()
  assert.deepEqual(calls.slice(7), ['释放 hiCanvas 全量检查', '释放 hiCanvas 端口 43400-43401'])
})

test('本机检查：登记不成、排不到、等让路等太久、端口一直被占，都不跑并放回已登记的', async () => {
  let board = whiteboard({ refuse: 'hiCanvas 端口 43400-43401' })
  await assert.rejects(run(board.board), /登记「hiCanvas 端口 43400-43401」没成/)
  assert.deepEqual(board.calls.slice(-1), ['释放 hiCanvas 全量检查'])
  board = whiteboard({ late: 'hiCanvas 全量检查' })
  const lines = []
  await assert.rejects(run(board.board, { log: line => lines.push(line) }), /没轮到/)
  assert.match(lines[0], /^排队：.*还没轮到/)
  assert.deepEqual(board.calls.slice(-1), ['释放 hiCanvas 全量检查'])
  assert.ok(!board.calls.includes('申请 hiCanvas 端口 43400-43401'), '没轮到机器就不登记端口')
  board = whiteboard({ views: Array(9).fill('other 全量检查：himind 占用中\n') })
  await assert.rejects(run(board.board, { patience: 0 }), /还被占着/)
  assert.ok(!board.calls.some(call => call.startsWith('申请')), '没轮到让路就不登记')
  board = whiteboard()
  await assert.rejects(run(board.board, { portFree: async port => port !== 43401, portPatience: 0 }), /端口 43401 被别的程序占着/)
  assert.deepEqual(board.calls.slice(-2), ['释放 hiCanvas 全量检查', '释放 hiCanvas 端口 43400-43401'])
})

test('本机检查：端口暂时被占就等它空出来；这台电脑写明没人共用时不碰白板、照样核对端口', async () => {
  let checks = 0
  const { board } = whiteboard(), release = await run(board, { portFree: async () => ++checks > 2 })
  assert.equal(checks, 4); release()
  const free = []
  const none = await holdMachine({ config: { board: false, yieldTo: [] }, ports: [43400], wait: 0, log: () => {}, portFree: async port => { free.push(port); return true } })
  assert.deepEqual(free, [43400]); none()
})

test('本机检查：没有这台电脑的配置就不跑，配置写错也不跑；自动清理不会删掉它', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'native-lease-'))
  try {
    assert.throws(() => localConfig(scratch), /native-local\.json 不在/)
    writeFileSync(localConfigPath(scratch), '{"board": "python3"}')
    assert.throws(() => localConfig(scratch), /board 要么是白板命令/)
    writeFileSync(localConfigPath(scratch), '{"board": false}')
    assert.deepEqual(localConfig(scratch), { board: false, yieldTo: [] })
    const pruned = pruneList(scratch, { named: () => new Set(), closed: new Set(Array.from({ length: 9999 }, (_, i) => i)), now: Date.now() + 365 * 864e5 })
    assert.deepEqual(pruned, [])
  } finally { rmSync(scratch, { recursive: true, force: true }) }
})

// The Swift shell's window takes no focus while the screen is locked, and its checks fail for that
// (#690): the session on the console says whether it is; what cannot be read counts as unlocked.
test('锁屏：只看坐在屏幕前的那个会话锁没锁，读不到按没锁', () => {
  const session = (onConsole, locked) => ({ kCGSSessionOnConsoleKey: onConsole, CGSSessionScreenIsLocked: locked })
  assert.equal(screenLocked(() => [session(true, true)]), true)
  assert.equal(screenLocked(() => [session(true, false)]), false)
  assert.equal(screenLocked(() => [session(false, true), session(true, false)]), false)
  assert.equal(screenLocked(() => [session(true, undefined)]), false)
  assert.equal(screenLocked(() => []), false)
  assert.equal(screenLocked(() => { throw new Error('ioreg 读不到') }), false)
})

test('锁屏：外壳检查等到解锁，只说一次；锁太久就带着原因失败', async () => {
  const said = [], answers = [true, true, false]
  await whileLocked({ locked: () => answers.shift(), wait: 0, log: line => said.push(line) })
  assert.deepEqual(said, ['屏幕锁着，外壳检查要等解锁…'])
  assert.equal(answers.length, 0)
  await assert.rejects(whileLocked({ locked: () => true, wait: 0, patience: 0, log: () => {} }), /屏幕锁了 0 分钟，外壳检查没法跑/)
  // Only the shell's checks wait: the others run as the screen is.
  const source = readFileSync(new URL('./run-native-checks.mjs', import.meta.url), 'utf8')
  assert.match(source, /if \(check\.browser === 'swift'\) \{\n\s+try \{\n\s+if \(locked\) throw locked\n\s+await whileLocked\(\)\n/)
  // And before the run takes the machine, so that waiting holds no place on the whiteboard.
  const waits = source.indexOf("if (order.some(check => check.browser === 'swift')) {\n    try { await whileLocked() }")
  assert.ok(waits > 0 && waits < source.indexOf('await holdMachine('), '有外壳检查时没在占白板之前等解锁')
})

