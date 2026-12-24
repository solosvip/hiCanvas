// The browser the checks of a lane share (#918), as the runner sees it (run-native-checks.mjs): the program that keeps it open
// (renderer-preview/webkit-lane.mjs), started before the first check asks, and what goes between it and the check whose
// turn it is.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const program = fileURLToPath(new URL('./renderer-preview/webkit-lane.mjs', import.meta.url))
const startProgram = env => spawn(process.execPath, [program], { env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] })

// The environment that tells a check's process it may ask for it (webkit-process.mjs).
export const mayAsk = Object.freeze({ HICANVAS_KEPT_BROWSER: '1' })

export function keepBrowser(env, { start = startProgram } = {}) {
  let child = null, job = null
  const end = code => {
    const { told } = job ?? {}
    job = null
    told?.(code)
  }
  const open = () => {
    const mine = child = start(env), heard = chunk => { if (child === mine) job?.say(chunk) }
    mine.stdout.on('data', heard)
    mine.stderr.on('data', heard)
    mine.on('message', ({ said, code }) => {
      if (said !== undefined) heard(said)
      if (code === undefined || child !== mine) return
      // One that failed may have left a page that answers nothing any more, for whose end the next check would wait.
      if (code) stop(code)
      else end(code)
    })
    // Gone by itself: what it was at has failed, and the next check gets a new one.
    const gone = () => {
      if (child !== mine) return
      child = null
      end(1)
    }
    mine.on('error', gone)
    mine.once('close', gone)
  }
  // Whatever it is at is stopped, and the program with it.
  const stop = (code = 1) => {
    const mine = child
    child = null
    if (mine) {
      const hard = setTimeout(() => mine.kill('SIGKILL'), 2000)
      mine.once('close', () => clearTimeout(hard))
      mine.kill('SIGTERM')
    }
    end(code)
  }
  open()
  return {
    // Lets the process of a check ask it to run something, what that says going to `say`. The check ending first ends that too.
    serve(check, say) {
      const tell = message => { if (check.connected) check.send(message) }
      check.on('message', ({ ask, ...given }) => {
        if (ask === 'stop') return stop()
        if (ask !== 'run') return
        if (!child) open()
        job = { say, told: code => tell({ code }) }
        tell({ pid: child.pid })
        child.send(given)
      })
      check.once('close', () => { if (job?.say === say) stop() })
    },
    stop: () => stop(),
  }
}
