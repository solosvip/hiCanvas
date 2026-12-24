import { createClipboardContent, MAX_CLIPBOARD_BYTES } from '../../engine/index.js'
import { parseExternalClipboard } from './clipboard-external.js'
import { appError } from '../app-language.js'

// The window's clipboard for the editing layer (#404): the new editor in the product app and
// the preview page both use it. `port` reads and writes the clipboard; `attach` turns the
// document's copy, cut and paste events into the interaction's actions. Fixtures explicitly
// choose private memory (`sandbox`). Production clipboard bytes never enter diagnostics; the
// editing layer receives only ordinary format strings.
//
// In the Swift shell (`shellPaste`, the bridge's paste, #635) WebKit gives a page the clipboard
// only in the paste event of the system's paste, and cleans the HTML put through the clipboard
// API of what hiCanvas keeps in it. There ⌘V (⌘⇧V as plain text) is left to the menu's 粘贴
// (`leavesKey`), the page's own 粘贴 asks the shell for the system's paste and takes what comes
// in its paste event, and a copy puts its formats as they are in a copy event of its own (`asPressed`,
// ./as-pressed.js); the menu's 复制, 剪切 and 粘贴 stay on for the board, as Electron's are.
export function createWindowClipboard({ host, transport, sandbox = false, shellPaste = null, asPressed = act => act(), onError = () => {} }) {
  const doc = host.ownerDocument, view = doc.defaultView
  let formats = {}, active = null, reads = 0, writes = 0, waiting = null, pasteKey = null
  // What the board last put on the clipboard, and how often it has put something there.
  let ours = null, puts = 0
  // The files the shell's last paste brought, and who puts files on the board (`attach`).
  let brought = [], takeFiles = null
  const giveFiles = (batch, point) => { Promise.resolve(takeFiles(batch, point)).catch(onError) }
  const readTransfer = transfer => Object.fromEntries(['text/plain', 'text/html'].filter(type => transfer.types.includes(type)).map(type => [type, transfer.getData(type)]))
  const leavesKey = event => Boolean(shellPaste) && event.metaKey && !event.ctrlKey && !event.altKey && event.key?.toLowerCase() === 'v'
  // ⌘⇧V: the paste event that follows it, within a second, is plain text.
  const plainKey = event => Boolean(pasteKey?.shift && event.timeStamp - pasteKey.time <= 1000)
  // The event for later, with what a paste carries, taken now: the event does not last (#819). Pressed behind a copy
  // still on its way it carries what was there before: by its turn that copy is what it pastes (#835).
  function kept({ type, timeStamp, clipboardData }) {
    const event = { type, timeStamp, defaultPrevented: false, preventDefault() {} }
    if (type !== 'paste') return event
    const carried = clipboardData ? readTransfer(clipboardData) : {}, files = [...clipboardData?.files || []], before = puts
    const now = (text, files) => ({ types: Object.keys(text), getData: type => text[type], files })
    return { ...event, get clipboardData() { return puts === before ? now(carried, files) : now(ours, []) } }
  }
  const port = {
    copyContent: transport.copyContent || (({ snapshot, ids, boardId }) => createClipboardContent(snapshot, ids, { boardId })),
    async read({ plainText = false } = {}) {
      reads++
      if (active?.clipboardData) {
        return parseExternalClipboard(readTransfer(active.clipboardData), { document: doc, plainText: plainText || plainKey(active) })
      }
      if (sandbox) return parseExternalClipboard(structuredClone(formats), { document: doc, plainText })
      if (shellPaste) {
        const pasted = await pasteByShell()
        brought = takeFiles ? pasted.files : []
        return brought.length ? { kind: 'files' } : parseExternalClipboard(pasted.formats, { document: doc, plainText })
      }
      const clipboard = view.navigator.clipboard
      if (!clipboard) throw appError('clipboardReadUnsupported')
      if (!clipboard.read) return parseExternalClipboard({ 'text/plain': await clipboard.readText() }, { document: doc, plainText })
      const result = {}
      for (const item of await clipboard.read()) for (const type of ['text/plain', 'text/html']) if (item.types.includes(type)) {
        const blob = await item.getType(type)
        if (blob.size > MAX_CLIPBOARD_BYTES * (type === 'text/html' ? 6 : 1)) throw appError('clipboardTooLarge')
        result[type] = await blob.text()
      }
      return parseExternalClipboard(result, { document: doc, plainText })
    },
    async write(value) {
      writes++
      await put(value)
      ours = value
      puts++
    },
    // A picture copied elsewhere, pasted from the page's own 粘贴 (#641): put in as one ⌘V brings.
    placeFiles(point) { giveFiles(brought, point); brought = [] },
  }
  async function put(value) {
    if (sandbox) {
      formats = structuredClone(value)
      if (active?.clipboardData) for (const [type, text] of Object.entries(value)) active.clipboardData.setData(type, text)
      return
    }
    if (shellPaste) return copyNow(value)
    const clipboard = view.navigator.clipboard
    if (!clipboard) throw appError('clipboardWriteUnsupported')
    if (!clipboard.write) return clipboard.writeText(value['text/plain'])
    const data = Object.fromEntries(Object.entries(value).map(([type, text]) => [type, new view.Blob([text], { type })]))
    await clipboard.write([new view.ClipboardItem(data)])
  }
  // A copy event of the page's own, with `value` as it is: WebKit fires it as the person's input only.
  async function copyNow(value) {
    let filled = false
    const fill = event => {
      event.stopImmediatePropagation(); event.preventDefault()
      for (const [type, text] of Object.entries(value)) event.clipboardData.setData(type, text)
      filled = true
    }
    // Written out: Node's events, which the tests stand on, do not take the short `true` for a listener's removal.
    const first = { capture: true }
    view.addEventListener('copy', fill, first)
    try { await asPressed(() => doc.execCommand('copy')) } catch { /* said below: nothing was put */ } finally { view.removeEventListener('copy', fill, first) }
    if (!filled) throw appError('clipboardCopyLate')
  }
  // The system's paste, asked of the shell: what is on the clipboard comes in its paste event.
  function pasteByShell() {
    return new Promise((resolve, reject) => {
      const entry = { take: transfer => settle(() => resolve({ formats: readTransfer(transfer), files: [...transfer.files || []] })) }
      const missed = () => settle(() => reject(appError('clipboardPasteMissed')))
      const settle = done => { if (waiting !== entry) return; waiting = null; view.clearTimeout(timer); done() }
      const timer = view.setTimeout(missed, 2000)
      waiting = entry
      Promise.resolve().then(shellPaste).catch(missed)
    })
  }
  return {
    port,
    leavesKey,
    inspect: () => sandbox ? { reads, writes, formats: structuredClone(formats) } : null,
    attach(interaction, { onFiles = null } = {}) {
      takeFiles = onFiles
      const handle = event => {
        if (event.defaultPrevented) return
        // While a result is still to be seen, or another copy, cut or paste is at work, it waits its turn.
        if (interaction.holdsClipboard?.()) {
          const later = kept(event)
          event.preventDefault()
          interaction.later(() => handle(later))
          return
        }
        if (active) return
        const files = event.type === 'paste' && onFiles && [...(event.clipboardData?.files || [])]
        try {
          if (files?.length) {
            const target = interaction.getFilePasteTarget()
            if (target.status === 'unavailable') return
            event.preventDefault()
            // Files stay in the host, which takes one batch after another: the next paste need not wait for them. The
            // editing layer owns focus/IME gates and the same cursor preference as ordinary clipboard actions.
            giveFiles(files, target.point)
            return
          }
          active = event
          const result = interaction.runAction(event.type)
          if (result?.status === 'unavailable') { active = null; return }
          event.preventDefault()
          Promise.resolve(result).catch(onError).finally(() => { if (active === event) active = null })
        } catch (error) { active = null; onError(error) }
      }
      // The shell's: the paste the page asked for, first; the menu's items on; ⌘⇧V remembered.
      const forPage = event => { if (!waiting) return; event.stopImmediatePropagation(); event.preventDefault(); waiting.take(event.clipboardData) }
      const enable = event => event.preventDefault()
      const key = event => { if (leavesKey(event)) pasteKey = { shift: event.shiftKey, time: event.timeStamp } }
      const menu = ['beforecopy', 'beforecut', 'beforepaste'].map(type => [doc, type, enable, false])
      const shell = shellPaste ? [[view, 'paste', forPage, true], [view, 'keydown', key, true], ...menu] : []
      const listeners = [...['copy', 'cut', 'paste'].map(type => [doc, type, handle, false]), ...shell]
      for (const [target, type, listener, capture] of listeners) target.addEventListener(type, listener, capture)
      return () => {
        active = takeFiles = null
        for (const [target, type, listener, capture] of listeners) target.removeEventListener(type, listener, capture)
      }
    },
  }
}
