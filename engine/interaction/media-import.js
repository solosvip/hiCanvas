import { screenToCanvas } from '../../renderer/geometry.js'
import { clampZoom } from './camera-math.js'
import { captureRecordBasis } from '../record-basis.js'
import { getRecordDependencies } from '../record-dependencies.js'
import { editError, editFault } from '../words.js'

// Hosts prepare files and upload bytes; this public entry owns document intent.
// A ticket captures the revision/selection/camera before asynchronous preparation.
// #136/#176 pass file-paste results unchanged; no clipboard policy lives here.
// What else under way keeps pictures and videos off the board until it ends: words or a picture's
// description being written, a crop, a held Space, a paste or a gesture. ⌘U waits too (#400).
export const mediaImportWaits = state => Boolean(state.textEditing || state.imageAltEditing || state.croppingId || state.clipboardBusy
  || state.temporaryTool || state.mode && state.mode !== 'idle')

export function createMediaImport({ session, interaction, pageId }) {
  if (!session?.store || !interaction?.state || !pageId) throw editFault('Media import needs a session, an interaction and a page.', 'interaction')
  const blocked = state => session.state.get().isSubmitting || session.state.get().isGestureActive || mediaImportWaits(state)
  return Object.freeze({
    begin({ point, replaceId = null }) {
      if (!point || ![point.x, point.y].every(Number.isFinite)) throw editFault('Where media lands needs finite coordinates.', 'interaction')
      const initial = interaction.state.get(), revision = session.state.get().revision, selection = [...initial.selectedIds]
      if (blocked(initial) || replaceId && (selection.length !== 1 || selection[0] !== replaceId)) {
        throw editError('media.selectToReplace', [], { code: 'interaction' })
      }
      const intent = { type: 'media_import_target', pageId, ...(replaceId && { replaceId }) }
      const snapshot = structuredClone(session.store.getStoreSnapshot()), recordBasis = captureRecordBasis(snapshot, getRecordDependencies(snapshot, [intent]))
      const center = screenToCanvas(point, initial.camera)
      let complete = false
      return Object.freeze({
        get uploadGuard() { return structuredClone({ expectedRevision: revision, recordBasis, intent }) },
        cancel() { complete = true },
        async commit(items) {
          if (complete) throw editError('media.ended', [], { code: 'interaction' })
          complete = true
          if (!Array.isArray(items) || !items.length || replaceId && items.length !== 1) throw editError('media.oneToReplace', [], { code: 'interaction' })
          if (items.some(item => !item || ![item.w, item.h].every(n => Number.isFinite(n) && n > 0))) {
            throw editError('media.badSize', [], { code: 'interaction' })
          }
          if (items.some(item => typeof item.src !== 'string' || !item.src)) throw editFault('Prepared media needs a valid source address.', 'interaction')
          const kinds = items.map(item => item.mimeType?.startsWith('image/') ? 'image' : item.mimeType?.startsWith('video/') ? 'video' : null)
          if (kinds.some(kind => !kind) || replaceId && session.store.get(replaceId)?.type !== kinds[0]) {
            throw editError('media.wrongKind', [], { code: 'interaction' })
          }
          if (blocked(interaction.state.get()) || JSON.stringify(interaction.state.get().selectedIds) !== JSON.stringify(selection)) {
            throw editError('media.changed', [], { code: 'interaction' })
          }
          // Native CDP chooser/drop, isolated 1280×800, 2026-11-26 (#137):
          // 320×180 + 160×320 at (550,420) → (310,260), (630,260).
          // A third 320×180 → (150,260), (470,260), (630,260). No gaps.
          const width = items.reduce((sum, item) => sum + item.w, 0), height = Math.max(...items.map(item => item.h))
          if (!Number.isFinite(width)) throw editError('media.badSize', [], { code: 'interaction' })
          let x = center.x - width / 2
          const commands = items.map((item, i) => {
            const kind = kinds[i]
            const command = replaceId ? { type: `replace_${kind}`, id: replaceId, [kind]: item } : { type: `insert_${kind}`, args: { pageId, x, y: center.y - height / 2, displayWidth: item.w, displayHeight: item.h, avoidOverlap: false }, [kind]: item }
            x += item.w
            return command
          })
          const result = await session.commitCommands(commands, { recordBasis })
          const viewport = initial.viewport, camera = interaction.state.get().camera
          // Observed old drop of a 1280×720 clip into 1280×800: 90% fit,
          // #137 4096×256 PNG at (550,420) → z=.28125 (90% viewport fit).
          // Never override a host camera changed during file preparation.
          if (!replaceId && viewport && interaction.setCamera && JSON.stringify(camera) === JSON.stringify(initial.camera) && (width * camera.z >= viewport.w || height * camera.z >= viewport.h)) {
            const z = clampZoom(Math.min(viewport.w / width, viewport.h / height) * .9)
            interaction.setCamera({ x: viewport.w / (2 * z) - center.x, y: viewport.h / (2 * z) - center.y, z })
          }
          return result
        },
      })
    },
  })
}
