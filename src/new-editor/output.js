import { createCanvasExport } from '../../engine/index.js'
import { renderCanvasExport } from '../../renderer/index.js'
import { createAsPressed } from './as-pressed.js'
import { createCopyImageClipboard } from './copy-image-clipboard.js'
import { createBrowserPrint } from './print.js'
import { saveFile } from './save-file.js'
import { appFault } from '../app-language.js'

// The board as a picture (#463, #140): copied as SVG or PNG (⌘⇧C), downloaded (导出为, 全部导出为)
// and printed (⌘P, #531: the picture in a frame that runs no script, the content isolation check's
// one exception, ADR 0022). The editing layer asks through `port`, which it is given before the
// output is made (the output reads the editor's state); `attach(session, interaction)` makes it.
// Through the port the editing layer also reads and turns the output's 透明 switch, for the
// interface (#457). `canvas` is the board's element, where the pictures are laid out to be drawn;
// `render`, `clipboard` and `printer` stand in for the browser's in tests.
export function createCanvasOutputPort({
  canvas, clipboard = createCopyImageClipboard({ asPressed: createAsPressed(canvas.ownerDocument.defaultView ?? {}) }),
  printer = createBrowserPrint({ document: canvas.ownerDocument, shellPrint: canvas.ownerDocument.defaultView?.hiCanvasDesktop?.print }),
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
    // Whether pictures keep the board's colour behind them (null before the output is made).
    background: () => output ? output.state.get().background : null,
    setBackground: value => { if (!output) throw appFault('output-detached', 'The canvas output is not attached yet.'); output.setBackground(value) },
  })
  function attach(session, interaction) {
    if (output) throw appFault('output-attached', 'The canvas output is attached already.')
    output = createCanvasExport({
      session, interaction,
      render,
      copy: (result, options) => clipboard.write(result, options),
      download: (result, options) => download(document, result, options),
      print: (result, options) => printer.print(result, options),
    })
    return output
  }
  return {
    port, attach,
    dispose() { output?.dispose(); output = null; printer.dispose() },
  }
}

// A file the browser saves (or the desktop app asks where to), named by the editing layer.
function download(document, result, { filename, signal }) {
  signal.throwIfAborted()
  return saveFile(document, new document.defaultView.Blob([result.bytes], { type: result.mime }), filename, signal)
}
