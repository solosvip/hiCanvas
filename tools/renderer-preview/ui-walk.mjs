// Runs the interface's walk a manifest (a file) names (tools/ui-preview/walks.mjs) to its end, in
// Electron when given its executable, else in WebKit (#622): its exit code. One that has not ended
// after `timeout` ms is stopped, and the run fails saying `late`.
import { fileURLToPath } from 'node:url'
import { runElectron } from '../electron-launch.mjs'
import { runWebKitProcess } from './webkit-process.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const entry = engine => fileURLToPath(new URL(`./ui-walk-${engine}.mjs`, import.meta.url))

export const runWalk = (manifest, { electron, timeout, late }) => electron
  ? runElectron(electron, [entry('electron'), manifest], { cwd: root, timeout, late })
  : runWebKitProcess(entry('webkit'), manifest, { timeout, late })
