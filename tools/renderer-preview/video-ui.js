// Temporary video toolbar. Dropping and pasting files are the editor's own (media-intake.js);
// replacing the selected video is this toolbar's.
import { VIDEO_TYPES } from '../../src/new-editor/media-upload.js'
import { createMediaIntake } from '../../src/new-editor/media-intake.js'

export function attachVideoUi(host, interaction, session, metadata, onError) {
  const doc = host.ownerDocument, panel = doc.createElement('div'), file = doc.createElement('input'), button = doc.createElement('button'), alt = doc.createElement('textarea'), saveAlt = doc.createElement('button')
  panel.id = 'image-tools'; panel.dataset.videoToolbar = ''; panel.setAttribute('role', 'toolbar'); panel.setAttribute('aria-label', '视频')
  file.type = 'file'; file.accept = VIDEO_TYPES.join(','); file.hidden = true
  button.type = 'button'; button.textContent = '替换视频'; button.dataset.videoAction = 'replace'
  alt.setAttribute('aria-label', '视频替代文字'); alt.dataset.videoAction = 'alt-text'; alt.maxLength = 10000
  saveAlt.type = 'button'; saveAlt.textContent = '保存替代文字'; saveAlt.dataset.videoAction = 'save-alt-text'
  panel.append(button, file, alt, saveAlt); doc.body.append(panel)
  let state = interaction.state.get(), pendingId = null, busy = false, disposed = false, altId = null, altBasis = null, altDirty = false
  const onBusy = value => { busy = value; if (!disposed) update() }
  const media = createMediaIntake({ area: host, canvas: host, session, interaction, metadata, onError, onBusy })
  const selected = () => state.selectedIds.length === 1 && session.store.get(state.selectedIds[0])?.type === 'video' ? state.selectedIds[0] : null
  function update(value = state) {
    state = value
    const id = selected(), shape = id && session.store.get(id)
    button.disabled = busy || !id || shape.isLocked || session.state.get().isSubmitting
    alt.disabled = saveAlt.disabled = button.disabled
    const text = shape?.props.altText || ''
    if (id !== altId || !altDirty && text !== altBasis) { alt.value = text; altDirty = false }
    altId = id; altBasis = text
  }
  const editAlt = () => { altDirty = true }
  alt.addEventListener('input', editAlt)
  const replace = () => { pendingId = selected(); file.value = ''; file.click() }
  const save = async () => {
    const id = selected()
    if (disposed || !id || busy || session.state.get().isSubmitting || session.state.get().isGestureActive) return
    try { session.beginGesture(); session.preview([{ type: 'set_video_alt_text', id, altText: alt.value }]); await session.commitGesture(); if (disposed) return; altDirty = false; update(); host.focus({ preventScroll: true }) }
    catch (error) { if (disposed) return; session.cancelGesture(); onError(error) }
  }
  const change = () => { if (pendingId) void media.replace([...file.files].slice(0, 1), pendingId) }
  button.addEventListener('click', replace)
  saveAlt.addEventListener('click', save)
  file.addEventListener('change', change)
  return {
    update, paste: media.paste,
    dispose() {
      disposed = true
      media.dispose()
      alt.removeEventListener('input', editAlt)
      button.removeEventListener('click', replace)
      saveAlt.removeEventListener('click', save)
      file.removeEventListener('change', change)
      panel.remove()
    },
  }
}
