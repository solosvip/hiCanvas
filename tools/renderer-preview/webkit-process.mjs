// A check's page work in WebKit runs in a Node process that is not the check's (#622), as Electron's ran in its
// app: webkit-suite.mjs for the shared suite table, ui-walk-webkit.mjs for the interface's walks.
import { spawn } from 'node:child_process'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'

// In a process of its own. SIGTERM lets Playwright close its browser; SIGKILL two seconds later.
function alone(script, manifest, { started, told }) {
  const child = spawn(process.execPath, [script, manifest], { stdio: ['inherit', 'inherit', told ? 'pipe' : 'inherit'] })
  child.stderr?.on('data', chunk => {
    process.stderr.write(chunk)
    told(chunk)
  })
  started?.(child.pid)
  let hard = null
  const ended = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', resolve)
  }).finally(() => clearTimeout(hard))
  const stop = () => {
    if (child.exitCode !== null || child.signalCode !== null) return
    child.kill('SIGTERM')
    hard ??= setTimeout(() => child.kill('SIGKILL'), 2000)
  }
  return { ended, stop }
}

// In the program that keeps a browser open for the checks of this one's lane (webkit-lane.mjs), which the runner stands
// between (tools/native-browser.mjs) and which says what it says into this check's log.
const kept = new Set(['webkit-suite.mjs', 'ui-walk-webkit.mjs'])
const environment = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(?:HICANVAS|COWART)_/.test(name)))
function inTheLane(script, manifest, { started }) {
  const ended = new Promise(resolve => {
    process.on('message', function heard({ pid, code }) {
      if (pid !== undefined) started?.(pid)
      if (code === undefined) return
      process.off('message', heard)
      resolve(code)
    })
  })
  process.send({ ask: 'run', script: basename(script), manifest, environment: environment() })
  return { ended, stop: () => process.send({ ask: 'stop' }) }
}

// Runs `script` on `manifest` to its end: its exit code. One still running after `timeout` ms, or when this process is
// told to stop, is stopped and the run fails saying why. `started` is told the id of the process it runs in (a suite's
// report may name it). `told`, when given, hears what a process of its own says on stderr, which still shows here too.
// `apart`: in a process of its own whatever the lane has, for what changes its process for good.
export async function runWebKitProcess(script, manifest, { timeout, late, started, told, apart = false }) {
  const shared = !apart && process.send && process.env.HICANVAS_KEPT_BROWSER && kept.has(basename(script))
  const { ended, stop } = (shared ? inTheLane : alone)(script, manifest, { started, told })
  let reason = null
  const halt = why => {
    reason ??= why
    stop()
  }
  const timer = setTimeout(() => halt(late), timeout), interrupted = () => halt('检查被中断。')
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, interrupted)
  try {
    const code = await ended
    if (!reason) return code
  } finally {
    clearTimeout(timer)
    for (const signal of ['SIGINT', 'SIGTERM']) process.off(signal, interrupted)
  }
  if (reason === '检查被中断。') process.exitCode = 130
  throw new Error(reason)
}

// Runs the suite `manifest` (a file) names (webkit-suite.mjs) to its end: its exit code. Started from here, so that a
// check does not read what only that process needs: seven hundred files, half a second (#906).
export const runWebKitSuite = (manifest, options) => runWebKitProcess(fileURLToPath(new URL('./webkit-suite.mjs', import.meta.url)), manifest, options)
