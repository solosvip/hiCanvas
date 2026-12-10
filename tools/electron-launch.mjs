import { spawn } from 'node:child_process'
import { withRecorder } from './native-coverage.mjs'

// After a crash or a kill macOS asks on the user's screen whether to reopen the
// windows of last time, and the next start waits for the answer until it times
// out. With this the start neither reads nor keeps that state. It stands between
// the entry and the rest: scripts read their manifest as the last argument.
export const electronArgs = ([entry, ...rest]) => [entry, '-ApplePersistenceIgnoreState', 'YES', ...rest]

// Every Electron a tool starts is started here, as an app and not as Node. When the code
// the check runs is being recorded (#322), the recorder is loaded before the entry, also
// when the tool did not pass its own environment on.
export function spawnElectron(executable, args, { env = process.env, ...options } = {}) {
  const recorded = env.HICANVAS_NATIVE_COVERAGE ? { NODE_OPTIONS: withRecorder(env.NODE_OPTIONS) } : {}
  const own = options.stdio === undefined
  const child = spawn(executable, electronArgs(args), {
    ...options, stdio: own ? ['inherit', 'inherit', 'pipe'] : options.stdio, env: { ...env, ...recorded, ELECTRON_RUN_AS_NODE: undefined },
  })
  return endOnLoadError(child, own)
}

// An Electron that cannot load its entry (a syntax error, a throw at the top) says so on stderr
// and then stays up with no window, so a check waited out its whole time before failing (#610).
// Its stderr is watched (and passed on when the caller left it to us): on that line the error,
// with the lines after it, is kept as `child.loadError` and the run is ended at once.
const LOAD_FAILED = 'App threw an error during load'
function endOnLoadError(child, forward) {
  let text = ''
  child.stderr?.on('data', data => {
    if (forward) process.stderr.write(data)
    if (child.loadError !== undefined) return void (child.loadError = `${child.loadError}${data}`.trim())
    text = `${text}${data}`.slice(-4000)
    if (!text.includes(LOAD_FAILED)) return
    child.loadError = text.slice(text.indexOf(LOAD_FAILED)).trim()
    setTimeout(() => child.kill('SIGKILL'), 200)
  })
  return child
}

// Runs `args` in Electron to its end, as spawnElectron starts it; its exit code. One that has not
// ended after `timeout` ms is killed, and the run fails saying `late`.
export function runElectron(executable, args, { timeout, late, ...options }) {
  return new Promise((yes, no) => {
    const child = spawnElectron(executable, args, options)
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      no(new Error(late))
    }, timeout)
    child.once('error', error => {
      clearTimeout(timer)
      no(error)
    })
    child.once('exit', code => {
      clearTimeout(timer)
      if (child.loadError) no(new Error(`Electron 载入入口脚本出错：\n${child.loadError}`))
      else yes(code)
    })
  })
}
