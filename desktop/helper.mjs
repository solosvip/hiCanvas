import { fileURLToPath } from 'node:url'
import { createShellActions } from './helper-actions.mjs'
import { createHelperProtocol, helperLine } from './helper-protocol.mjs'

// The Swift shell's Node helper (ADR 0025, #617), started by the shell with the Node it carries: it
// answers the shell's requests on standard input and output (helper-protocol.mjs) and ends when the
// shell closes its input. What it starts (the background service) runs on by itself.
const write = message => process.stdout.write(helperLine(message))
const { requests, describe } = createShellActions({
  appRoot: fileURLToPath(new URL('../', import.meta.url)), tell: (event, values) => protocol.event(event, values),
  ask: (method, params) => protocol.ask(method, params),
})
const protocol = createHelperProtocol({ actions: requests, write, describe })
process.stdin.setEncoding('utf8')
process.stdin.on('data', chunk => { protocol.receive(chunk) })
process.stdin.on('end', () => process.exit(0))
