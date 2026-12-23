// A check's page work in WebKit runs in a Node process of its own (#622), as Electron's ran in its
// app: webkit-suite.mjs for the shared suite table, ui-walk-webkit.mjs for the interface's walks.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Runs `script` on `manifest` in a Node process of its own to its end: its exit code. One still
// running after `timeout` ms, or when this process is told to stop, is stopped (Playwright closes
// its browser on SIGTERM; SIGKILL two seconds later) and the run fails saying why. `started` is told
// the process's id (a suite's report may name it). `told`, when given, hears what the process says on
// stderr, which still shows here too.
export function runWebKitProcess(script, manifest, { timeout, late, started, told }) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, manifest], { stdio: ['inherit', 'inherit', told ? 'pipe' : 'inherit'] })
    child.stderr?.on('data', chunk => {
      process.stderr.write(chunk)
      told(chunk)
    })
    started?.(child.pid)
    let reason = null, hard = null
    const stop = why => {
      reason ??= why
      if (child.exitCode !== null || child.signalCode !== null) return
      child.kill('SIGTERM'); hard ??= setTimeout(() => child.kill('SIGKILL'), 2000)
    }
    const timer = setTimeout(() => stop(late), timeout)
    const signals = { SIGINT: () => stop('检查被中断。'), SIGTERM: () => stop('检查被中断。') }
    for (const [signal, handler] of Object.entries(signals)) process.on(signal, handler)
    const done = () => { clearTimeout(timer); clearTimeout(hard); for (const [signal, handler] of Object.entries(signals)) process.off(signal, handler) }
    child.once('error', error => { done(); reject(error) })
    child.once('close', code => {
      done()
      if (!reason) return resolve(code)
      if (reason === '检查被中断。') process.exitCode = 130
      reject(new Error(reason))
    })
  })
}

// Runs the suite `manifest` (a file) names (webkit-suite.mjs) in its own process to its end: its exit code. Started
// from here, so that a check does not read what only that process needs: seven hundred files, half a second (#906).
export const runWebKitSuite = (manifest, options) => runWebKitProcess(fileURLToPath(new URL('./webkit-suite.mjs', import.meta.url)), manifest, options)
