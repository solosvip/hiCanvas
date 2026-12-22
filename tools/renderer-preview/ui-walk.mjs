// Runs the interface's walk a manifest (a file) names (tools/ui-preview/walks.mjs) to its end, in
// WebKit (ui-walk-webkit.mjs): its exit code. One that has not ended after `timeout` ms is stopped,
// and the run fails saying `late`.
import { fileURLToPath } from 'node:url'
import { runWebKitProcess } from './webkit-process.mjs'

const entry = fileURLToPath(new URL('./ui-walk-webkit.mjs', import.meta.url))

export const runWalk = (manifest, { timeout, late }) => runWebKitProcess(entry, manifest, { timeout, late })
