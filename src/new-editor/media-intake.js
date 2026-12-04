import { createMediaUpload } from './media-upload.js'

// Pictures and videos put on the board from outside (#400), as in the old app. Seen there on
// synthetic boards, 2026-12-04:
// - dropped anywhere on the editor, the toolbar too: centred where they are let go (several in a
//   row, the row centred there);
// - ⌘U opens the file chooser, several at once, of the kinds below: they go to the middle of the
//   view; a picture file pasted goes there too (the editing layer says where, as for any paste);
// - files it cannot take: nothing is put on the board, and it says so. The old app says it in
//   English ("File type is not allowed"); this one says it in Chinese (feature list).
// Uploading, placing and the one saved change are media-upload.js's and the editing layer's.
export const MEDIA_ACCEPT = 'image/jpeg,image/png,image/webp,image/svg+xml,image/gif,image/apng,image/avif,video/mp4,video/webm,video/quicktime'

// `host` takes the drops; `canvas` is the board, whose corner points are measured from.
// Returns paste(files, point) for the clipboard, choose() for ⌘U and dispose(). Tests may hand
// in their own `createUpload`.
export function createMediaIntake({ host, canvas, session, interaction, metadata, onError, createUpload = createMediaUpload }) {
  const document = host.ownerDocument
  const upload = createUpload({ session, interaction, metadata, document, onError })
  const bring = (files, point) => upload.importFiles(files, point)
  const picker = document.createElement('input')
  Object.assign(picker, { type: 'file', multiple: true, accept: MEDIA_ACCEPT, hidden: true })
  const chosen = () => {
    const files = [...picker.files]
    picker.value = ''
    if (files.length) void bring(files, { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 })
  }
  // Only dragged files are the board's: other things dragged keep the window's own handling.
  const carriesFiles = event => [...(event.dataTransfer?.types ?? [])].includes('Files')
  const over = event => {
    if (!carriesFiles(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
  const drop = event => {
    if (!carriesFiles(event)) return
    event.preventDefault()
    const files = [...event.dataTransfer.files], box = canvas.getBoundingClientRect()
    if (files.length) void bring(files, { x: event.clientX - box.left, y: event.clientY - box.top })
  }
  picker.addEventListener('change', chosen)
  host.append(picker)
  host.addEventListener('dragover', over)
  host.addEventListener('drop', drop)
  return {
    paste: bring,
    choose: () => picker.click(),
    dispose() {
      host.removeEventListener('dragover', over)
      host.removeEventListener('drop', drop)
      picker.removeEventListener('change', chosen)
      picker.remove()
      upload.dispose()
    },
  }
}
