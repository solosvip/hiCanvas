import { createMediaUpload, IMAGE_TYPES, VIDEO_TYPES } from './media-upload.js'

// Pictures and videos put on the board from outside (#400), as in the old app. Seen there on
// synthetic boards, 2026-12-04:
// - dropped anywhere on the editor, the toolbar too: centred where they are let go (several in a
//   row, the row centred there); dropped again while some are uploading, they wait their turn;
// - ⌘U opens the file chooser, several at once, of the kinds below: they go to the middle of the
//   view; a picture file pasted goes there too (the editing layer says where, as for any paste);
// - files it cannot take: nothing is put on the board, and it says so. The old app says it in
//   English ("File type is not allowed"); this one says it in Chinese (feature list).
// Uploading, placing and the one saved change are media-upload.js's and the editing layer's.
export const MEDIA_ACCEPT = [...IMAGE_TYPES, ...VIDEO_TYPES].join(',')

// `area` takes the drops; `canvas` is the board, whose corner points are measured from. Returns
// paste(files, point) for the clipboard, choose(point) for ⌘U and the menu that puts pictures at a point, replace(files, id), chooseReplacement(id)
// for the media toolbar's 替换 (#443: one file chosen in the file chooser, which lists the kinds
// the shape is, pictures for an image and videos for a video, as the old one's, takes its place) and
// dispose();
// `onBusy` hears when uploading starts and ends. Tests may hand in their own `createUpload`.
export function createMediaIntake({ area, canvas, session, interaction, metadata, onError, onBusy, createUpload = createMediaUpload }) {
  const document = area.ownerDocument
  const upload = createUpload({ session, interaction, metadata, document, onError, onBusy })
  const middle = () => ({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 })
  const importAt = (files, point) => upload.importFiles(files, point)
  // Outside the editor's own elements, which React or the renderer may redraw.
  const picker = document.createElement('input')
  Object.assign(picker, { type: 'file', multiple: true, accept: MEDIA_ACCEPT, hidden: true })
  // The image or video the chooser was opened to replace, if it was; or where what it gives is to go.
  let replacing = null, point = null
  const pickerChanged = () => {
    const files = [...picker.files], id = replacing, at = point ?? middle()
    picker.value = ''
    replacing = point = null
    if (!files.length) return
    void (id ? upload.importFiles(files.slice(0, 1), at, id) : importAt(files, at))
  }
  const openPicker = (id, multiple, accept, where = null) => {
    replacing = id
    point = where
    Object.assign(picker, { multiple, accept })
    picker.click()
  }
  // Only dragged files are the board's: other things dragged keep the window's own handling.
  const carriesFiles = event => [...(event.dataTransfer?.types ?? [])].includes('Files')
  const dragOver = event => {
    if (!carriesFiles(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
  const drop = event => {
    if (!carriesFiles(event)) return
    event.preventDefault()
    const files = [...event.dataTransfer.files], box = canvas.getBoundingClientRect()
    if (files.length) void importAt(files, { x: event.clientX - box.left, y: event.clientY - box.top })
  }
  picker.addEventListener('change', pickerChanged)
  document.body.append(picker)
  area.addEventListener('dragover', dragOver)
  area.addEventListener('drop', drop)
  return {
    paste: importAt,
    choose: where => openPicker(null, true, MEDIA_ACCEPT, where),
    chooseReplacement: id => openPicker(id, false, (session.store.get(id)?.type === 'video' ? VIDEO_TYPES : IMAGE_TYPES).join(',')),
    // The selected picture or video swapped for the file given (the preview page's button).
    replace: (files, id) => upload.importFiles(files, middle(), id),
    dispose() {
      area.removeEventListener('dragover', dragOver)
      area.removeEventListener('drop', drop)
      picker.removeEventListener('change', pickerChanged)
      picker.remove()
      upload.dispose()
    },
  }
}
