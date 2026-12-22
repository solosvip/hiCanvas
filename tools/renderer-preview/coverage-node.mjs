// Records which code a native check runs (#322), for choosing the checks a change needs.
// Every Node process of a recorded check loads this first (NODE_OPTIONS --import, from
// tools/native-coverage.mjs recordingEnv); the entry then runs as it always does. Each marks
// itself as started next to the coverage Node writes at its end, so a process that ends
// without writing it is seen; one stopped by SIGTERM that has no handler of its own ends
// normally instead, writing it. Each notes the functions turned into text to run in a page.
// The pages are recorded by what opens them (tools/webkit-page.mjs pageRecord).
import { appendFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const coverage = process.env.NODE_V8_COVERAGE
if (coverage) {
  writeFileSync(join(coverage, `started-${process.pid}`), '')
  process.on('SIGTERM', () => { if (process.listenerCount('SIGTERM') === 1) process.exit(143) })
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
