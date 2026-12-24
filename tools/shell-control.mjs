// The Swift shell under the checks' control port (#621, desktop/mac/Sources/hiCanvas/ControlPort.swift):
// `openShell` builds the development shell into a bundle of the check's own, on its folders and port,
// starts it as this process's child and speaks to it on its standard input and output. The port is in
// the development build only; `controlPort` says whether a shell's program has it, for packing and the
// cloud's Swift check to hold the release build to having none (`node tools/shell-control.mjs
// --absent|--present <program>`).
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { buildDevApp } from './swift-shell.mjs'
import { contentScript, ownScript } from './renderer-preview/page-scripts.mjs'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))

// The port's switch, which only a program with the port names.
export const controlMarker = 'HICANVAS_SHELL_CONTROL'
// The one method that would show a window the port keeps clear: a release build names neither it nor the switch.
export const opaqueMethod = 'window.showOpaque'
export const controlPort = bytes => [controlMarker, opaqueMethod].some(name => Buffer.from(bytes).includes(name))

export function holdControlPort(program, wanted) {
  const bytes = readFileSync(program)
  if (wanted ? [controlMarker, opaqueMethod].every(name => bytes.includes(name)) : !controlPort(bytes)) return
  throw new Error(wanted ? `${program} 里没有控制口：标记 ${controlMarker} 改了名，检查就成了空过，要和 ControlPort.swift 一起改。`
    : `${program} 里有检查用的控制口（${controlMarker}）：正式版只能是 release 构建，控制口只在 #if DEBUG 里。`)
}

// A JSON object a line, as the port reads and writes them; `take` gets each whole line once.
export function lineReader(take) {
  let pending = ''
  return chunk => {
    pending += chunk
    for (let end = pending.indexOf('\n'); end !== -1; end = pending.indexOf('\n')) {
      const line = pending.slice(0, end)
      pending = pending.slice(end + 1)
      if (line.trim()) take(JSON.parse(line))
    }
  }
}

// What `promise` comes to, or null once `ms` have passed. The clock alone does not keep the check from ending: each
// of these went on for its half a minute after the last step (#884).
const within = (promise, ms) => Promise.race([promise, new Promise(done => setTimeout(done, ms, null).unref())])

// The bundles this process has made, and what for: opened again, a shell is not made again.
const made = new Map()

// Makes a shell's bundle meanwhile (#884): copying and signing it takes some two seconds, in which a check can have its
// board served. `openShell` with the same two then finds it made.
export const makeApp = ({ app, environment }) => new Promise((done, fail) => {
  const worker = new Worker(new URL('./shell-app-worker.mjs', import.meta.url), { workerData: { app, environment } })
  worker.once('error', fail)
  worker.once('exit', code => {
    if (code) return fail(new Error(`外壳没有打好包（${code}）。`))
    made.set(app, JSON.stringify(environment))
    done(app)
  })
})

// The development shell started under the port: `app` its bundle, `environment` its shell.json (the
// check's folders and port), `args` its own (a hicanvas: link). Resolves once the port is open.
export async function openShell({ app, environment, args = [], env = process.env, timeout = 60000 }) {
  const wanted = JSON.stringify(environment)
  if (made.get(app) !== wanted || !existsSync(app)) buildDevApp({ app, environment })
  made.set(app, wanted)
  // Started without the windows of last time, so that after a kill macOS does not ask on the
  // person's screen whether to reopen them.
  const program = join(app, 'Contents', 'MacOS', 'hiCanvas')
  const child = spawn(program, ['-ApplePersistenceIgnoreState', 'YES', ...args], {
    env: { ...env, [controlMarker]: '1' }, stdio: ['pipe', 'pipe', 'pipe'],
  })
  const waiting = new Map(), events = [], listeners = new Set()
  let next = 1, said = ''
  const exited = new Promise(done => child.once('exit', (code, signal) => {
    for (const { reject } of waiting.values()) reject(new Error(`外壳退出了（${code ?? signal}）。`))
    waiting.clear()
    done(code ?? signal)
  }))
  child.stderr.setEncoding('utf8').on('data', text => { said = `${said}${text}`.slice(-8000) })
  child.stdout.setEncoding('utf8').on('data', lineReader(message => {
    if (message.event) { events.push(message); for (const listener of listeners) listener(message); return }
    const entry = waiting.get(message.id)
    if (!entry) return
    waiting.delete(message.id)
    // With what the shell has told so far: the page's process ending under a step looks like the step's own fault (#948).
    if (message.error) entry.reject(new Error(`${entry.method}：${message.error.message}\n${JSON.stringify(events)}`))
    else entry.resolve(message.result)
  }))
  const request = (method, params = {}, ms = 30000) => new Promise((resolveIt, reject) => {
    const id = next++, timer = setTimeout(() => { waiting.delete(id); reject(new Error(`${method} 超过 ${ms} 毫秒没有回答。`)) }, ms)
    waiting.set(id, { method, resolve: value => { clearTimeout(timer); resolveIt(value) }, reject: error => { clearTimeout(timer); reject(error) } })
    child.stdin.write(`${JSON.stringify({ id, method, params })}\n`)
  })
  const event = (name, ms = timeout) => new Promise((resolveIt, reject) => {
    const found = events.find(message => message.event === name)
    if (found) return resolveIt(found)
    const timer = setTimeout(() => { listeners.delete(listen); reject(new Error(`等不到外壳的 ${name}。\n${said}`)) }, ms).unref()
    const listen = message => { if (message.event === name) { clearTimeout(timer); listeners.delete(listen); resolveIt(message) } }
    listeners.add(listen)
  })
  await Promise.race([event('ready'), exited.then(code => { throw new Error(`外壳没开起来就退出了（${code}）。\n${said}`) })])
  const at = (window, x, y) => ({ window, x, y })
  return {
    pid: child.pid, events, exited, request, event, said: () => said,
    // What it ended with, or null when it has not within `ms`.
    ended: (ms = 30000) => within(exited, ms),
    windows: () => request('windows'),
    screens: () => request('screens'),
    evaluate: (script, args = {}, window = 'canvas', ms) => request('evaluate', { window, script, args }, ms),
    showOpaque: (window = 'canvas') => request('window.showOpaque', { window }),
    snapshot: (window = 'canvas') => request('snapshot', { window }).then(({ png, ...size }) => ({ ...size, png: Buffer.from(png, 'base64') })),
    menu: () => request('menu'),
    // A menu bar item by its titles, as chosen with the shell's window in front.
    perform: path => request('menu.perform', { path }),
    mouse: (type, x, y, { window = 'canvas', modifiers = [] } = {}) => request('mouse', { ...at(window, x, y), type, modifiers }),
    // Over the point, then down and up `count` times, as a person clicks or double-clicks. `asks`: the click opens a
    // box that must be answered, and is not taken until then: nothing is waited for, the caller waits for the box.
    click: async (x, y, { count = 1, asks = false, ...options } = {}) => {
      await shellMouse(request, 'move', [x, y], options)
      for (let clickCount = 1; clickCount <= count; clickCount++) {
        await shellMouse(request, 'down', [x, y], { ...options, clickCount })
        await shellMouse(request, 'up', [x, y], { ...options, clickCount })
      }
      if (!asks) await taken(request, options)
    },
    // Down at the first point, through the rest held, up at the last.
    drag: async (points, options) => {
      await shellMouse(request, 'down', points[0], options)
      for (const point of points.slice(1)) await shellMouse(request, 'drag', point, options)
      await shellMouse(request, 'up', points.at(-1), options)
      await taken(request, options)
    },
    // `key` the characters it types, `code` the Mac's key code; down then up.
    press: async (key, code, modifiers = [], window = 'canvas') => {
      await request('key', { window, type: 'down', key, code, modifiers })
      await request('key', { window, type: 'up', key, code, modifiers })
    },
    wheel: (x, y, deltaX, deltaY, modifiers = [], window = 'canvas') => request('wheel', { ...at(window, x, y), deltaX, deltaY, modifiers }),
    magnify: (x, y, amount, phase, window = 'canvas') => request('magnify', { ...at(window, x, y), amount, phase }),
    // What an input method does as the person types: `mark` shows text not yet chosen (`selected` the
    // chosen part within it, a place and a length), `insert` puts the chosen text in its place.
    ime: (type, text = '', { selected, window = 'canvas' } = {}) => request('ime', { window, type, text, ...selected && { selected } }),
    // Files let go at a place, as dragged from the Finder (ControlDrag.swift): their whole paths.
    drop: (x, y, paths, window = 'canvas') => request('drop', { ...at(window, x, y), paths }),
    // The alert over a window's page (ControlPanels.swift): its words, its buttons, which Return and Escape press; null when none.
    alert: (window = 'canvas') => request('alert', { window }),
    pressAlert: (button, window = 'canvas') => request('alert.press', { window, button }),
    // How the next save or open panels are answered, in turn: { paths } (whole paths; a save panel's one,
    // where it saves) or { cancel: true }. Each is told as a 'panel' event, never shown.
    expectPanels: (...answers) => request('panels.expect', { answers }),
    // The shell's own clipboard, never the person's (ControlSystem.swift): what it holds (a picture as PNG in base64), and text put on it.
    clipboard: () => request('clipboard'),
    // What another app puts there: words alone, or any of { text, html, url, png } (png in base64).
    writeClipboard: items => request('clipboard.write', typeof items === 'string' ? { text: items } : items),
    // Ends the shell as a crash does, and waits for it to end: what it ended with (128 and the signal).
    crash: async (ms = 10000) => {
      request('crash').catch(() => {})
      const ended = await within(exited, ms)
      if (ended === null) { child.kill('SIGKILL'); throw new Error(`外壳 ${ms} 毫秒内没有崩掉。\n${said}`) }
      return ended
    },
    close: (window = 'canvas') => request('close', { window }),
    // Quit as the menu's Quit does, and wait for the shell to end; a kill when it does not.
    quit: async (ms = 30000) => {
      await request('quit').catch(() => {})
      const ended = await within(exited, ms)
      if (ended === null) { child.kill('SIGKILL'); throw new Error(`外壳 ${ms} 毫秒内没有退出。\n${said}`) }
      return ended
    },
    kill: () => { if (child.exitCode === null) child.kill('SIGKILL') },
  }
}
const shellMouse = (request, type, [x, y], { window = 'canvas', modifiers = [], clickCount } = {}) =>
  request('mouse', { window, type, x, y, modifiers, ...clickCount && { clickCount } })
// A click or a drag is done once the page has taken it, so a key pressed next comes after it (#780). Once
// for the whole gesture: waiting between a double click's two presses would pull them apart.
const taken = (request, { window = 'canvas' } = {}) => request('mouse.taken', { window })

// What the shell ran, for choosing checks by the change (#322): the project's scripts its pages loaded
// (`write` takes the addresses of all they loaded) and the shell's Swift source, each as a whole (neither
// can say which lines ran), written beside the page records the runner reads (tools/native-coverage.mjs).
// The Node helper records its own lines; it ends after the shell, so `settled` waits for its record.
export function shellRecord(folder = process.env.HICANVAS_NATIVE_COVERAGE) {
  if (!folder) return null
  const id = `${process.pid}s${Date.now()}`
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, `started-${id}`), `${process.argv[1]}\n`)
  const sources = join(root, 'desktop', 'mac', 'Sources')
  const swift = directory => readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? swift(join(directory, entry.name)) : entry.name.endsWith('.swift') ? [relative(root, join(directory, entry.name))] : [])
  return {
    write: urls => writeFileSync(join(folder, `page-${id}-${Date.now()}.json`), JSON.stringify({
      scripts: [], lost: [...new Set(urls.filter(ownScript))], failures: [], content: urls.filter(contentScript).length,
      whole: ['desktop/mac/Package.swift', ...swift(sources)],
    })),
    settled: async (ms = 10000) => {
      const nodes = join(folder, '..', 'node'), end = Date.now() + ms
      for (;;) {
        const names = existsSync(nodes) ? readdirSync(nodes) : []
        const open = names.filter(name => name.startsWith('started-') && name.slice(8) !== String(process.pid))
          .filter(name => !names.some(other => other.startsWith(`coverage-${name.slice(8)}-`)))
        if (!open.length) return
        if (Date.now() > end) throw new Error(`外壳的 Node 助手 ${ms} 毫秒内没写下执行记录。`)
        await new Promise(done => setTimeout(done, 200))
      }
    },
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [flag, program] = process.argv.slice(2)
  if (!['--absent', '--present'].includes(flag) || !program) throw new Error('用法：node tools/shell-control.mjs --absent|--present <外壳程序>')
  holdControlPort(program, flag === '--present')
  console.log(`${program}：${flag === '--present' ? '有' : '没有'}控制口，符合。`)
}
