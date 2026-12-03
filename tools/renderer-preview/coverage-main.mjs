// Records which code a native check runs (#322), for choosing the checks a change needs.
// Every Node and Electron process of a recorded check loads this first (NODE_OPTIONS
// --import, from tools/native-coverage.mjs recordingEnv); the entry then runs as it always
// does. Each marks itself as started next to the coverage Node writes at its end, so a
// process that ends without writing it is seen; one stopped by SIGTERM that has no handler
// of its own ends normally instead, writing it. Each notes the functions turned into text to
// run in a page. An Electron one also records its pages.
//
// The browser is opened for debugging on a port of its own, so the check's own use of
// webContents.debugger is left alone; tools/renderer-preview/coverage-helper.mjs, a process
// of its own, talks to it, so this process connects to nothing (some checks deny that
// here). It is asked to take what the pages ran before a page is loaded or reloaded, a
// window goes, and at exit. Whatever goes wrong is written down, so that the record is not
// trusted.
import { spawn } from 'node:child_process'
import { appendFileSync, writeFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const folder = process.env.HICANVAS_NATIVE_COVERAGE, coverage = process.env.NODE_V8_COVERAGE
if (coverage) {
  writeFileSync(join(coverage, `started-${process.pid}`), '')
  if (process.type !== 'browser') process.on('SIGTERM', () => { if (process.listenerCount('SIGTERM') === 1) process.exit(143) })
  // A function a check turns into text (fn.toString(), `${fn}`, String(fn): all of them
  // ask this) runs elsewhere, in a page: here only the line it is declared on ran. Each
  // text is written down once, as it is made, and the lines it came from count as run.
  const texts = new Set(), file = join(coverage, `strings-${process.pid}.ndjson`)
  Function.prototype.toString = new Proxy(Function.prototype.toString, { apply(target, self, args) {
    const text = Reflect.apply(target, self, args)
    if (!texts.has(text) && !text.endsWith('{ [native code] }')) { texts.add(text); appendFileSync(file, `${JSON.stringify(text)}\n`) }
    return text
  } })
}
if (process.type === 'browser' && folder) record((await import('electron')).app)

function record(app) {
  app.commandLine.appendSwitch('remote-debugging-port', '0')
  // A process that ends without leaving its record is seen by this.
  writeFileSync(join(folder, `started-${process.pid}`), `${process.argv[1]}\n`)

  const helper = spawn(process.execPath, [fileURLToPath(new URL('./coverage-helper.mjs', import.meta.url))], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: undefined }, stdio: ['pipe', 'pipe', 'inherit'] })
  const answers = new Map(), waits = []
  let next = 0, failed = null
  createInterface({ input: helper.stdout }).on('line', line => { const { id, error } = JSON.parse(line); answers.get(id)?.(error); answers.delete(id) })
  helper.once('exit', () => { for (const [, answer] of answers) answer('记录进程退出了'); answers.clear() })
  helper.stdin.on('error', () => { failed ||= '记录进程退出了' })
  const ask = (task, rest = {}, ms = 10000) => new Promise(resolve => {
    const id = ++next, timer = setTimeout(() => { answers.delete(id); resolve(`${task} 超时`) }, ms)
    answers.set(id, error => { clearTimeout(timer); resolve(error) })
    helper.stdin.write(`${JSON.stringify({ id, task, ...rest })}\n`)
  }).then(error => { if (error) failed ||= error })

  // The entry waits for ready; it now also waits for the helper to be connected.
  // Chromium writes the port file a moment after ready, at times after it (seen on Linux,
  // #329): wait for it, up to 5 s.
  const portFile = async (file, until = Date.now() + 5000) => {
    for (;;) { try { return await readFile(file, 'utf8') } catch (error) { if (error.code !== 'ENOENT' || Date.now() > until) throw error; await new Promise(resolve => setTimeout(resolve, 50)) } }
  }
  const ready = app.whenReady().then(async () => {
    const [port, path] = (await portFile(join(app.getPath('userData'), 'DevToolsActivePort'))).trim().split('\n')
    await ask('connect', { port, path })
  }).catch(error => { failed ||= error.message })
  app.whenReady = () => ready
  app.on('web-contents-created', (event, contents) => {
    const load = contents.loadURL.bind(contents)
    contents.loadURL = async (...args) => { await ready; await ask('take'); return load(...args) }
    for (const name of ['reload', 'reloadIgnoringCache']) { const reload = contents[name].bind(contents); contents[name] = () => { ask('take').finally(reload) } }
  })
  app.on('browser-window-created', (event, window) => {
    const destroy = window.destroy.bind(window)
    window.destroy = () => { waits.push(ask('take').finally(destroy)) }
  })
  const exit = app.exit.bind(app)
  app.exit = code => {
    Promise.allSettled(waits).then(() => ask('write', {}, 30000))
      .then(() => failed && writeFile(join(folder, `failed-${process.pid}.txt`), `${failed}\n`))
      .catch(error => console.error('执行记录没写下：', error)).finally(() => exit(code))
  }
}
