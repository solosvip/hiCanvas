import { createCanvasExport } from '../../engine/index.js'
import { renderCanvasExport } from '../../renderer/index.js'
import { createCopyImageClipboard } from './copy-image-clipboard.js'

// The board as a picture (#463, #140): copied as SVG or PNG (⌘⇧C) and downloaded (导出为,
// 全部导出为). Not printed yet: the print port's invisible page (tools/renderer-preview/print-host.js)
// is one the content isolation check keeps out of the app (ADR 0013), so ⌘P says it cannot. The
// editing layer asks through `port`, which it is given before the output is made (the output reads
// the editor's state); `attach(session, interaction)` makes it, and `output` is then the editing
// layer's canvas output, its 透明 switch read and set by the interface.
// `canvas` is the board's element, where the pictures are laid out to be drawn; `render` and
// `clipboard` stand in for the browser's in tests.
export function createCanvasOutputPort({
  canvas, clipboard = createCopyImageClipboard(),
  render = (snapshot, options) => renderCanvasExport(snapshot, { ...options, document: canvas.ownerDocument, host: canvas }),
}) {
  const document = canvas.ownerDocument
  let output = null
  // The image clipboard says on its own whether it takes the format (a PNG needs ClipboardItem);
  // refused, nothing is drawn.
  const availability = options => output
    ? output.availability(options) || (options?.destination === 'clipboard' && clipboard.availability(options)) || null
    : 'output-unavailable'
  const port = Object.freeze({
    run: options => { const reason = availability(options); return reason ? { status: 'unavailable', reason } : output.run(options) },
    availability,
  })
  function attach(session, interaction) {
    if (output) throw new Error('画布输出已经接上。')
    output = createCanvasExport({
      session, interaction,
      render,
      copy: (result, options) => clipboard.write(result, options),
      download: (result, options) => download(document, result, options),
    })
    return output
  }
  return {
    port, attach,
    get output() { return output },
    dispose() { output?.dispose(); output = null },
  }
}

// A file the browser saves (or the desktop app asks where to), named by the editing layer.
async function download(document, result, { filename, signal }) {
  signal.throwIfAborted()
  const view = document.defaultView, url = view.URL.createObjectURL(new view.Blob([result.bytes], { type: result.mime })), link = document.createElement('a')
  try {
    link.href = url
    link.download = filename
    document.body.append(link)
    signal.throwIfAborted()
    link.click()
    // The click starts the download on a later turn; the address stays until then.
    await new Promise(resolve => view.setTimeout(resolve, 0))
  } finally {
    link.remove()
    view.URL.revokeObjectURL(url)
  }
}
