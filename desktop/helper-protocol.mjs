import { desktopFault } from './words.mjs'

// How the Swift shell and its Node helper talk (ADR 0025, #617): JSON, one message a line, on the
// helper's standard input and output. The shell asks { id, method, params } and gets back either
// { id, result } or { id, error: { message } }, the message already said in the shell's 界面语言;
// the helper tells { event, ... } of its own accord. A line that is not such a request is answered
// with id null, so the shell sees the fault instead of waiting on an answer that never comes. Only
// a fault in the program sends such a line or names no method, so it gets the shell's one sentence for
// those (desktopFault); the detail goes to standard error, never to the output the shell reads.
export function createHelperProtocol({ actions, write, describe }) {
  let buffer = ''
  const answer = (id, run) => Promise.resolve().then(run)
    .then(result => write({ id, result: result ?? null }), error => write({ id, error: { message: describe(error) } }))
  function handle(line) {
    let message
    try { message = JSON.parse(line) } catch { message = null }
    const { id, method, params } = message ?? {}
    const fault = detail => () => { throw desktopFault('helper', detail) }
    if (!Number.isSafeInteger(id) || typeof method !== 'string') return answer(null, fault(`Not a request: ${line.slice(0, 80)}`))
    if (!Object.hasOwn(actions, method)) return answer(id, fault(`No such method: ${method}`))
    return answer(id, () => actions[method](params ?? {}))
  }
  return {
    // What came in on standard input; the requests on its whole lines are answered (each as it
    // finishes, so a slow one does not hold up the others). The promise is for the tests.
    receive(chunk) {
      buffer += chunk
      const lines = buffer.split('\n')
      buffer = lines.pop()
      return Promise.all(lines.filter(line => line.trim()).map(handle))
    },
    event(name, values = {}) { write({ ...values, event: name }) },
  }
}

// One message as the line written for it.
export const helperLine = message => JSON.stringify(message) + '\n'
