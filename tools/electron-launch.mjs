import { spawn } from 'node:child_process'

// After a crash or a kill macOS asks on the user's screen whether to reopen the
// windows of last time, and the next start waits for the answer until it times
// out. With this the start neither reads nor keeps that state. It stands between
// the entry and the rest: scripts read their manifest as the last argument.
export const electronArgs = ([entry, ...rest]) => [entry, '-ApplePersistenceIgnoreState', 'YES', ...rest]

// Every Electron a tool starts is started here, as an app and not as Node.
export function spawnElectron(executable, args, { env = process.env, ...options } = {}) {
  return spawn(executable, electronArgs(args), { stdio: 'inherit', ...options, env: { ...env, ELECTRON_RUN_AS_NODE: undefined } })
}
