import { appError } from '../app-language.js'

// The browser print port (#212, #531). It receives the finished SVG from the read-only output,
// never the board. The picture lives in its own frame that can run no script and reach nothing
// (the page allows only the picture's blob: address and its own styles), so the application page
// is not restyled and nothing else can reach the paper. This frame is the one exception the content
// isolation check makes for the board (ADR 0022): only inside `createBrowserPrint` here, only with
// this page and these permissions; tools/check-content-isolation.mjs turns red otherwise.
// Legacy v0.0.106 (offscreen native Mod+P, window.print replaced by a recorder that fires the
// standard beforeprint/afterprint, print media emulated on an A4-sized 794x1123 page): white sheet,
// everything else hidden, 10 mm padding, the picture centred and scaled up or down to the full
// 718 px content width. Its box was also a whole page tall, so tall pictures lost 20 mm at the
// bottom; here the padding is inside the page and the whole picture stays on one sheet.
// The picture's own viewBox (the output always writes one) keeps its proportions and centres it in
// the box: WebKit rounds an object-fit box down to whole pixels, and very tall or wide pictures came
// out up to 6 px short of the padding (#622).
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src blob:; style-src 'unsafe-inline'"><style>
html, body { height: 100%; margin: 0; background: white; }
main { box-sizing: border-box; height: 100%; padding: 10mm; overflow: hidden; }
img { display: block; width: 100%; height: 100%; }
</style></head><body><main></main></body></html>`

// The Swift shell's system WebKit tells the shell nothing of a frame's print() (#644): there
// `shellPrint` (its bridge's) takes the same sheet whole, the picture inside as a data: address, and
// prints it from a page of the shell's own, the system's print panel on the board's window; it answers
// once the panel has closed. Electron prints the frame itself.
export function createBrowserPrint({ document = globalThis.document, timeout = 10000, shellPrint = null,
  invoke = shellPrint ? (frame, result) => shellPrint(shellSheet(result)) : frame => frame.contentWindow.print() } = {}) {
  // Same origin so the page can be filled and printed from here; never scripts.
  const SANDBOX = 'allow-same-origin allow-modals'
  let current = null, preparing = null, disposed = false
  async function print(result, { signal } = {}) {
    if (disposed) throw appError('printClosed')
    if (preparing) throw appError('printBusy')
    signal?.throwIfAborted()
    const sized = [result?.width, result?.height].every(value => Number.isFinite(value) && value > 0)
    if (result?.status !== 'complete' || result.mime !== 'image/svg+xml' || !(result.bytes instanceof Uint8Array) || !result.bytes.length || !sized) {
      throw appError('printIncomplete')
    }
    current?.release()
    const job = preparing = open(result)
    let timer, abort, printing
    const interrupted = new Promise((_, reject) => {
      job.interrupt = reject
      timer = setTimeout(() => reject(appError('printTimeout')), timeout)
      abort = () => reject(signal.reason)
      signal?.addEventListener('abort', abort, { once: true })
    })
    interrupted.catch(() => {})
    try {
      await Promise.race([job.ready(), interrupted])
      signal?.throwIfAborted()
      if (disposed) throw appError('printClosed')
      current = job
      printing = invoke(job.frame, result)
    } catch (error) { job.release(); throw error }
    finally { preparing = null; clearTimeout(timer); signal?.removeEventListener('abort', abort) }
    // The shell's print is done when it answers: the frame goes then, as after afterprint.
    if (shellPrint) await Promise.resolve(printing).finally(() => job.release())
  }
  function open(result) {
    const { Blob, URL } = document.defaultView, frame = document.createElement('iframe')
    const url = URL.createObjectURL(new Blob([result.bytes], { type: result.mime }))
    let released = false
    const job = { frame, interrupt() {}, release() {
      if (released) return
      released = true; frame.remove(); URL.revokeObjectURL(url)
      current = null
    },
    async ready() {
      await loaded
      const page = frame.contentDocument, image = page.createElement('img')
      page.title = document.title
      image.width = result.width; image.height = result.height; image.src = url
      page.querySelector('main').append(image)
      await image.decode().catch(() => { throw appError('printUnreadable') })
      // Where the frame prints itself; absent in some systems: the next print or dispose then
      // releases it. In the shell its answer does: WebKit calls no listener of a frame that runs no
      // scripts, and would log a refusal at every print.
      if (!shellPrint) frame.contentWindow.addEventListener('afterprint', () => job.release(), { once: true })
    } }
    // Printing needs a laid-out frame, so it is invisible rather than absent.
    frame.setAttribute('sandbox', SANDBOX)
    frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1
    Object.assign(frame.style, { position: 'fixed', width: '0', height: '0', border: '0', visibility: 'hidden' })
    const loaded = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }))
    frame.srcdoc = PAGE
    document.body.append(frame)
    return job
  }
  return Object.freeze({ print, dispose() { disposed = true; preparing?.interrupt(appError('printClosed')); current?.release() } })
}

// The port's sheet whole, for the shell: the picture in it as a data: address, which alone it may show.
function shellSheet({ bytes, mime, width, height }) {
  let binary = ''
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  const picture = `<img width="${width}" height="${height}" src="data:${mime};base64,${btoa(binary)}">`
  return PAGE.replace('img-src blob:', 'img-src data:').replace('<main></main>', `<main>${picture}</main>`)
}
