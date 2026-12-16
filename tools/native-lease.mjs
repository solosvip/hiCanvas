// The local native checks hold this Mac for minutes and the ports counted up from 43400,
// while other AIs work on it too (#335). So the checks queue on the machine's whiteboard
// themselves rather than trusting whoever starts them to: they wait while the heavy runs
// they yield to hold the machine, take their places, wait for their turn, make sure the
// ports are free, and give the places back however the run ends. Where the whiteboard is
// and what to yield to belong to this machine, not to Git: the main checkout's
// .scratch/native-local.json, kept by the scratch rules (it has no ticket number), as
//   { "board": ["python3", "<the whiteboard tool>"], "yieldTo": ["<resource>"], "electron": "<Electron binary>" }
// "board": false says no one else works on this machine. Without the file nothing runs.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

export const localConfigPath = scratch => join(scratch, 'native-local.json')

export function localConfig(scratch) {
  const path = localConfigPath(scratch)
  if (!existsSync(path)) throw new Error(`本机跑真机检查要先在占用白板排队，这台电脑的配置 ${path} 不在：写上白板命令和要让路的资源（见 README「本机真机检查排队」）；这台电脑没有别人同时干活，就写 {"board": false}。`)
  const config = JSON.parse(readFileSync(path, 'utf8'))
  if (config.board !== false && !(Array.isArray(config.board) && config.board.length)) throw new Error(`${path} 里的 board 要么是白板命令（数组），要么是 false。`)
  return { yieldTo: [], ...config }
}

// The whiteboard's command line, never Electron: (...args) => { code, out }.
const command = ([program, ...fixed]) => (...args) => {
  try { return { code: 0, out: execFileSync(program, [...fixed, ...args], { encoding: 'utf8' }) } } catch (error) { return { code: error.status ?? 1, out: `${error.stdout ?? ''}${error.stderr ?? ''}${error.status == null ? error.message : ''}` } }
}
const free = port => new Promise(resolve => { const server = createServer().once('error', () => resolve(false)).listen(port, '127.0.0.1', () => server.close(() => resolve(true))) })

async function until(ready, { wait, patience, waiting, gaveUp, log }) {
  const deadline = Date.now() + patience
  for (let told = false; ;) {
    const busy = await ready()
    if (!busy) return
    if (Date.now() >= deadline) throw new Error(gaveUp(busy))
    if (!told) { log(waiting(busy)); told = true }
    await delay(wait)
  }
}

// Whether this Mac's screen is locked (#690): the session on the console says so. The Swift shell's
// window takes no focus then, and its checks fail for that, not for what they check. What cannot be
// read counts as unlocked, so that nothing waits for ever.
const consoleUsers = () => {
  const tree = execFileSync('ioreg', ['-n', 'Root', '-d1', '-a'], { encoding: 'utf8' })
  return JSON.parse(execFileSync('plutil', ['-extract', 'IOConsoleUsers', 'json', '-o', '-', '-'], { input: tree, encoding: 'utf8' }))
}
export function screenLocked(users = consoleUsers) {
  try { return users().some(user => user.kCGSSessionOnConsoleKey === true && user.CGSSessionScreenIsLocked === true) } catch { return false }
}

// Waits while the screen is locked, saying so once; past `patience` it fails, saying why.
export const whileLocked = ({ locked = screenLocked, wait = 20_000, patience = 2 * 60 * 60_000, log = console.log } = {}) =>
  until(() => locked() && ['locked'], {
    wait, patience, log, waiting: () => '屏幕锁着，外壳检查要等解锁…', gaveUp: () => `屏幕锁了 ${patience / 60_000} 分钟，外壳检查没法跑：解锁后再跑。`,
  })

// Holds the machine for one run; returns the function that lets it go, which is safe to
// call more than once and from an exit handler.
export async function holdMachine({ config, name, resources, ports, minutes, note, board = config.board && command(config.board), portFree = free, log = console.log, wait = 20_000, patience = 60 * 60_000, portPatience = 2 * 60_000 }) {
  const taken = [], release = () => { for (const resource of taken.splice(0)) board('释放', '--名字', name, '--资源', resource) }
  const portsFree = () => until(async () => { const busy = []; for (const port of ports) if (!await portFree(port)) busy.push(port); return busy.length && busy }, {
    wait, patience: portPatience, log, waiting: busy => `端口 ${busy.join('、')} 被占着，等它空出来…`, gaveUp: busy => `端口 ${busy.join('、')} 被别的程序占着，等了 ${portPatience / 60_000} 分钟还没空出来。`,
  })
  if (!board) { await portsFree(); return release }
  const deadline = Date.now() + patience, minutesLeft = () => String(Math.max(1, Math.ceil((deadline - Date.now()) / 60_000)))
  await until(() => { const busy = board('查看').out.split('\n').filter(line => config.yieldTo.some(resource => line.startsWith(`${resource}：`))); return busy.length && busy }, {
    wait, patience, log, waiting: busy => `等别的项目让出这台 Mac：${busy.join('；')}`, gaveUp: busy => `等了 ${patience / 60_000} 分钟，这台 Mac 还被占着：${busy.join('；')}`,
  })
  // One at a time, in the callers' order (the machine, then its ports): a place's minutes run from its turn, and
  // free ports have theirs at once, so ports asked for up front ran out while the machine was still busy (#594).
  try {
    for (const resource of resources) {
      const asked = board('申请', '--名字', name, '--资源', resource, '--分钟', String(minutes), '--说明', note)
      if (asked.code) throw new Error(`占用白板登记「${resource}」没成：${asked.out.trim()}`)
      taken.push(resource)
      if (!asked.out.includes('轮到你了')) log(`排队：${asked.out.trim().split('\n')[0]}`)
      const turn = board('等待', '--名字', name, '--资源', resource, '--最多等分钟', minutesLeft())
      if (turn.code) throw new Error(`排「${resource}」没轮到：${turn.out.trim()}`)
    }
    await portsFree()
  } catch (error) { release(); throw error }
  return release
}
