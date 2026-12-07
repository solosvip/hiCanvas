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
  return spawn(executable, electronArgs(args), { stdio: 'inherit', ...options, env: { ...env, ...recorded, ELECTRON_RUN_AS_NODE: undefined } })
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
      yes(code)
    })
  })
}
