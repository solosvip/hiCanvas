// What the checks of one lane share (#918): a program that stays, with one browser open, and runs in it the suites and walks
// they ask for, one after another. Each used to start a program and a browser of its own and end them again, some two
// seconds a check on a cloud machine with several lanes. tools/native-browser.mjs starts it and brings it what a check asks
// (webkit-process.mjs). Every page a check opens has a storage of its own and is closed after it, so nothing of it reaches
// the next one's. What changes its own process for good (output-check.mjs) does not come here.
import '../test-sandbox.mjs'
import { launchWebKit } from '../webkit-page.mjs'
import { runSuite } from './webkit-suite.mjs'
import { runWalkIn } from './ui-walk-webkit.mjs'

const programs = { 'webkit-suite.mjs': runSuite, 'ui-walk-webkit.mjs': runWalkIn }
// A check's own folders, share and lane are in its environment under these names: they are this program's while it runs it.
const ours = name => /^(?:HICANVAS|COWART)_/.test(name)
const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => ours(name)))
function take(environment) {
  for (const name of Object.keys(process.env)) if (ours(name)) delete process.env[name]
  Object.assign(process.env, environment)
}

// What is said goes the way the check's end does: all of it is in the check's log before the check is told, in its order.
for (const stream of [process.stdout, process.stderr]) {
  stream.write = (chunk, ...given) => {
    process.send({ said: String(chunk) })
    given.find(value => typeof value === 'function')?.()
    return true
  }
}

let browser = launchWebKit(), closed = Promise.resolve(), busy = false
// The one that is open; one that did not open, or has gone since, is opened again.
async function open() {
  const kept = await browser.catch(() => null)
  return kept?.isConnected() ? kept : (browser = launchWebKit())
}

process.on('message', async ({ script, manifest, environment }) => {
  busy = true
  take(environment)
  let code = 1
  try {
    await closed
    code = await programs[script](manifest, await open())
  } catch (error) { console.error(error) }
  busy = false
  take(own)
  process.send({ code })
  // The check is not kept waiting for its pages to close.
  closed = browser.then(kept => Promise.all(kept.contexts().map(context => context.close()))).catch(() => {})
})

// An error nobody caught ends this program as it would the check's own, and fails the check; one that comes from what a
// check left behind, once it has ended, is nobody's.
const lost = error => {
  if (busy) process.send({ said: `${error?.stack ?? error}\n` }, () => process.exit(1))
}
process.on('uncaughtException', lost)
process.on('unhandledRejection', lost)
// Told to end, or left alone, it ends at once: Playwright takes the browser with it.
process.once('SIGTERM', () => process.exit(143))
process.once('disconnect', () => process.exit(1))
