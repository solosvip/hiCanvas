// The side of tools/renderer-preview/coverage-main.mjs that talks to the browser (#322). It
// runs as a process of its own, so that the check's Electron process makes no connection
// of its own: some checks deny every connection there and count one as a failure.
// Asked over stdin, one JSON line each: connect to the browser, take what the pages ran,
// write it all down; it answers each on stdout, by the same id.
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const folder = process.env.HICANVAS_NATIVE_COVERAGE
const sessions = new Map(), pages = [], taken = new Map(), failures = [], replies = new Map()
let socket, next = 0, content = 0

// Nothing may hold a check up: what does not answer in time is given up, and noted.
const within = (promise, ms, what) => Promise.race([promise, new Promise((resolve, reject) => setTimeout(() => reject(new Error(`${what} 超时`)), ms))])
function send(method, params = {}, sessionId, ms = 20000) {
  const reply = new Promise((resolve, reject) => {
    const id = ++next
    replies.set(id, { resolve, reject })
    socket.send(JSON.stringify({ id, method, params, ...sessionId && { sessionId } }))
  })
  return ms ? within(reply, ms, method) : reply
}
// Only the project's own files, as the preview servers serve them.
const own = url => /^http:\/\/127\.0\.0\.1:\d+\//.test(url) && !/\/(node_modules|@vite|@id|@react-refresh)\//.test(url)

// Every page is held at its start: coverage goes on before its first script. A page
// answers only once its renderer runs, which for a window loaded later is later, so
// everything is sent at once, taken in order, and waited for without a limit: a page that
// has not answered has run nothing. A frame of its own is a content instance, each in a
// process that ends with it, often before anything could be taken: only counted, as is a
// script a page loads from the content host; the record then holds the content side as a
// whole.
//
// What a document ran goes with it when it is left or removed, and while a page moves to a
// new document the browser holds what is sent to it for the new one: a page that leaves by
// itself cannot be taken first. Every script a page loads is noted as it loads, by the
// document it came in (a new top document starts a new one) and its id there; one that no
// take ever saw is recorded as run as a whole.
async function attached({ sessionId, targetInfo, waitingForDebugger }) {
  const steps = [], page = { url: targetInfo.url, frame: targetInfo.targetId, on: false, document: 0, loaded: new Map(), seen: new Set() }
  if (targetInfo.type === 'iframe') content++
  // A page that ran before it could be held, or a worker (none so far), runs what is not recorded.
  if (/worker/.test(targetInfo.type) || (targetInfo.type === 'page' && !waitingForDebugger)) failures.push({ when: 'start', url: targetInfo.url, error: `${targetInfo.type} 没能从头记录` })
  if (targetInfo.type === 'page') {
    sessions.set(sessionId, page); pages.push(page)
    steps.push(send('Profiler.enable', {}, sessionId, 0), send('Profiler.startPreciseCoverage', { callCount: false, detailed: true }, sessionId, 0).then(() => { page.on = true }),
      send('Runtime.enable', {}, sessionId, 0), send('Debugger.enable', {}, sessionId, 0), send('Debugger.setSkipAllPauses', { skip: true }, sessionId, 0),
      send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sessionId, 0))
  }
  if (waitingForDebugger) steps.push(send('Runtime.runIfWaitingForDebugger', {}, sessionId, 0))
  const settled = await Promise.allSettled(steps), failed = settled.find(step => step.status === 'rejected')
  if (failed && sessions.has(sessionId)) failures.push({ when: 'start', url: page.url, error: failed.reason.message })
}
function event({ method, params, sessionId }) {
  const page = sessions.get(sessionId)
  if (method === 'Target.attachedToTarget') attached(params)
  else if (method === 'Target.detachedFromTarget') sessions.delete(params.sessionId)
  else if (!page) return
  else if (method === 'Runtime.executionContextCreated' && params.context.auxData?.isDefault && params.context.auxData.frameId === page.frame) page.document++
  else if (method === 'Debugger.scriptParsed' && own(params.url)) page.loaded.set(`${page.document}:${params.scriptId}`, params.url)
  else if (method === 'Debugger.scriptParsed' && /^https?:\/\/[^/]+\.localhost[:/]/.test(params.url)) content++
}

async function connect({ port, path }) {
  socket = new WebSocket(`ws://127.0.0.1:${port}${path}`)
  await within(new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('调试连接没连上')) }), 5000, '调试连接')
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data), reply = replies.get(message.id)
    if (reply) { replies.delete(message.id); message.error ? reply.reject(new Error(message.error.message)) : reply.resolve(message.result) }
    else event(message)
  }
  await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true })
}

async function take() {
  await Promise.all([...sessions].filter(([, page]) => page.on).map(async ([sessionId, page]) => {
    try {
      const { result } = await send('Profiler.takePreciseCoverage', {}, sessionId)
      for (const { scriptId, url, functions } of result) if (own(url)) { page.seen.add(`${page.document}:${scriptId}`); taken.set(url, [...taken.get(url) || [], functions]) }
    } catch (error) { if (sessions.has(sessionId)) failures.push({ when: 'take', url: page.url, error: error.message }) }
  }))
}

async function write() {
  await take()
  // The files as the page got them, a few at a time: all at once, with every lane busy,
  // the preview server answers some too late, and those would count as run as a whole.
  const queue = [...taken], scripts = []
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let item; (item = queue.shift());) {
      const [url, takes] = item, text = await within(fetch(url).then(response => response.ok ? response.text() : null), 30000, url).catch(() => null)
      scripts.push({ url, text, takes })
    }
  }))
  const lost = [...new Set(pages.flatMap(page => [...page.loaded].filter(([key]) => !page.seen.has(key)).map(([, url]) => url)))]
  await writeFile(join(folder, `page-${process.ppid}-${Date.now()}.json`), JSON.stringify({ scripts, lost, failures, content }))
}

const work = { connect, take, write }
createInterface({ input: process.stdin }).on('line', async line => {
  const { id, task, ...rest } = JSON.parse(line)
  try { await work[task](rest); process.stdout.write(`${JSON.stringify({ id })}\n`) }
  catch (error) { process.stdout.write(`${JSON.stringify({ id, error: error.message })}\n`) }
}).on('close', () => process.exit(0))
