// What became of the board's requests to the Agent (#399, feature list H33): read every 2 s
// from the local service, each new state of a request told once, as the old app does
// (src/editor/AgentRequestFeedback.jsx, same words). Requests already finished when the
// window first reads them are not told again; a request's notice is replaced as it moves on.
// Waiting for an Agent and failing stay up until closed. A failed read says nothing: saving
// problems have their own notice. A read still out when the next is due is waited for, so
// answers come in order (the old app does not wait).
export const REQUEST_READ_EVERY = 2000

// The notice for a request in its current state, its words in the 界面语言 (toasts.js); what the
// Agent or the service said about it as they said it.
export function requestNotice(request) {
  const waiting = request.status === 'pending' && request.delivery?.status === 'waiting'
  const done = request.status === 'completed', failed = request.status === 'failed'
  const state = failed ? 'failed' : done ? 'done' : waiting ? 'waiting' : request.status === 'working' ? 'working' : 'sent'
  const hint = waiting ? 'waitingHint' : done ? 'doneHint' : 'sentHint'
  return {
    id: `request-${request.id}`, title: words => words.requests[state], description: request.message || (words => words.requests[hint]),
    severity: failed ? 'error' : 'info', keepOpen: waiting || failed,
  }
}

// `read()` resolves to the board's latest requests; `toasts` shows the notices (toasts.js).
// Returns the function that stops reading.
export function followRequests({ read, toasts, setTimer = setInterval, clearTimer = clearInterval }) {
  const told = new Map()
  let stopped = false, reading = false
  async function check() {
    if (reading) return
    let requests
    reading = true
    try { requests = await read() } catch { return } finally { reading = false }
    if (stopped) return
    for (const request of requests.slice(-20)) {
      const state = `${request.status}/${request.delivery?.status}`
      if (told.get(request.id) === state) continue
      const first = !told.has(request.id)
      told.set(request.id, state)
      if (first && ['completed', 'failed'].includes(request.status)) continue
      toasts.show(requestNotice(request))
    }
  }
  void check()
  const timer = setTimer(check, REQUEST_READ_EVERY)
  return () => { stopped = true; clearTimer(timer) }
}
