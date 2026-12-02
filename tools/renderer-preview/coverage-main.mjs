// Records which code the pages of a native check run (#322), for choosing the checks a
// change needs. tools/electron-launch.mjs loads this before the check's own Electron entry
// (NODE_OPTIONS --import) when HICANVAS_NATIVE_COVERAGE names a folder; the entry then runs
// as it always does. Processes started from it get the same option and are left alone.
//
// The browser is opened for debugging on a port of its own, so the check's own use of
// webContents.debugger is left alone; tools/renderer-preview/coverage-helper.mjs, a process
// of its own, talks to it, so this process connects to nothing (some checks deny that
// here). It is asked to take what the pages ran before a page is loaded or reloaded, a
// window goes, and at exit. Whatever goes wrong is written down, so that the record is not
// trusted.
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const folder = process.env.HICANVAS_NATIVE_COVERAGE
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
  const ready = app.whenReady().then(async () => {
    const [port, path] = (await readFile(join(app.getPath('userData'), 'DevToolsActivePort'), 'utf8')).trim().split('\n')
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
