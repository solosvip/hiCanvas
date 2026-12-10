import { desktopFault } from './words.mjs'

// How the Swift shell and its Node helper talk (ADR 0025, #617): JSON, one message a line, on the
// helper's standard input and output. The shell asks { id, method, params } and gets back either
// { id, result } or { id, error: { message } }, the message already said in the shell's 界面语言;
// the helper tells { event, ... } of its own accord, and asks the shell the same way (#619). A line that is not such a request is answered
// with id null, so the shell sees the fault instead of waiting on an answer that never comes. Only
// a fault in the program sends such a line or names no method, so it gets the shell's one sentence for
// those (desktopFault); the detail goes to standard error, never to the output the shell reads.
export function createHelperProtocol({ actions, write, describe }) {
  let buffer = '', next = 0
  // What the helper has asked the shell (`ask`, #619), waiting for its answer.
  const asked = new Map()
  const answer = (id, run) => Promise.resolve().then(run)
    .then(result => write({ id, result: result ?? null }), error => write({ id, error: { message: describe(error) } }))
  function handle(line) {
    let message
    try { message = JSON.parse(line) } catch { message = null }
    const { id, method, params } = message ?? {}
    if (method === undefined && asked.has(id)) return settle(message)
    const fault = detail => () => { throw desktopFault('helper', detail) }
    if (!Number.isSafeInteger(id) || typeof method !== 'string') return answer(null, fault(`Not a request: ${line.slice(0, 80)}`))
    if (!Object.hasOwn(actions, method)) return answer(id, fault(`No such method: ${method}`))
    return answer(id, () => actions[method](params ?? {}))
  }
  function settle({ id, result, error }) {
    const { resolve, reject } = asked.get(id)
    asked.delete(id)
    if (error) reject(new Error(String(error.message ?? '')))
    else resolve(result ?? null)
  }
  return {
    receive(chunk) {
      buffer += chunk
      const lines = buffer.split('\n')
      buffer = lines.pop()
      return Promise.all(lines.filter(line => line.trim()).map(handle))
    },
    event(name, values = {}) { write({ ...values, event: name }) },
    // Asks the shell `method` the way the shell asks the helper (a dialog, the clipboard); its
    // answer's result, or its failure as an error with the shell's message.
    ask(method, params = {}) {
      const id = ++next
      return new Promise((resolve, reject) => {
        asked.set(id, { resolve, reject })
        write({ id, method, params })
      })
    },
  }
}

export const helperLine = message => JSON.stringify(message) + '\n'
