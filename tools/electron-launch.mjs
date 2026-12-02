import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

// After a crash or a kill macOS asks on the user's screen whether to reopen the
// windows of last time, and the next start waits for the answer until it times
// out. With this the start neither reads nor keeps that state. It stands between
// the entry and the rest: scripts read their manifest as the last argument.
export const electronArgs = ([entry, ...rest]) => [entry, '-ApplePersistenceIgnoreState', 'YES', ...rest]

// Every Electron a tool starts is started here, as an app and not as Node. When the code
// the check runs is being recorded (#322), the recorder is loaded before the entry.
const recorder = pathToFileURL(fileURLToPath(new URL('./renderer-preview/coverage-main.mjs', import.meta.url))).href
export function spawnElectron(executable, args, { env = process.env, ...options } = {}) {
  const recorded = env.HICANVAS_NATIVE_COVERAGE ? { NODE_OPTIONS: `${env.NODE_OPTIONS ?? ''} --import=${recorder}`.trim() } : {}
  return spawn(executable, electronArgs(args), { stdio: 'inherit', ...options, env: { ...env, ...recorded, ELECTRON_RUN_AS_NODE: undefined } })
}
