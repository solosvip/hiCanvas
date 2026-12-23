import { react } from '@tldraw/state'
import { createContentEditorSession, getContentChannel } from '../../content-channel/index.js'
import { appError } from '../app-language.js'

// 编辑文本 on a web page or film hiCanvas made (#443), as the old app's (src/editor/useContentEditing.js
// and htmlToolbar.jsx; seen on synthetic boards, 2026-12-05). The editing layer hands the page the
// pointer and the keys (a double press, or 编辑文本); here its words are made editable inside the page
// (content-channel), and what was written is saved as a new file of the page when the editing ends:
// - 完成编辑, or Esc in the page: saved first, then ended. The page stays chosen (the old 完成编辑 let
//   go of it; on purpose, as its Esc does).
// - Anything else that ends it, a press on the board for one: ended at once and saved after; when that
//   save fails, the page is edited again.
// 编辑文本 (`begin(id)`) also hands the page the keys; a double press leaves them on the board, as the
// old one's. A film stops playing when its editing starts. Until it is saved the page keeps what it loaded
// (the renderer's held pages). A save that fails is told by `onFailed(error)` (the save notice, whose
// 重试保存 calls `retry()`), one that lands by `onSaved()`.
// A save is made on the board's version; when the board moved on meanwhile, it is read again and, as
// long as nobody else changed the page itself, saved once more on the new version (AGENTS.md H: read
// before writing again, never without the version). When someone else did save the page meanwhile,
// what was written here is let go of rather than written over theirs, and `onDropped(error)` says so
// (on purpose: the old app kept trying, and its editing could then never end).
// Words the page made itself cannot be edited, as they are nowhere in its file (#876): `onRefused(true)` when they are
// pressed, `onRefused(false)` once something else is, or the editing ends.

// A page still loading is waited for this long, looked at this often.
const READY_WITHIN_MS = 10000
const LOOK_EVERY_MS = 50

// What a page's own content is: when it changes, it was saved again (by us or by someone else).
const identity = shape => shape ? JSON.stringify([shape.props?.url, shape.meta?.cowartHtmlDraftAssetUrl, shape.meta?.cowartHtmlDraftContentHash]) : null

// `canvas` holds the renderer's page frames; `channel.savePage` saves; `actor` is this window; `content`
// reaches into a page (a test hands its own). Returns { begin(id), finish(id), unsaved(), retry(), dispose() }:
// `begin` starts the editing as 编辑文本 does; `finish` saves and then ends it (rejects, and the editing
// goes on, when it could not save); `unsaved` says whether anything written is not saved yet.
export function createPageEditing({
  session, interaction, renderer, canvas, channel, actor, onFailed = () => {}, onSaved = () => {}, onDropped = () => {}, onRefused = () => {},
  content = { channelOf: getContentChannel, startEditor: createContentEditorSession },
}) {
  const view = canvas.ownerDocument.defaultView
  const entries = new Map()
  let disposed = false, focusing = null
  const hold = () => { if (!disposed) renderer.setHeldEmbeds([...entries.keys()]) }
  const forget = entry => {
    if (entries.get(entry.id) !== entry) return
    entries.delete(entry.id)
    hold()
  }
  const editing = () => interaction.state.get().interactingEmbedId

  async function frame(entry) {
    const until = view.performance.now() + READY_WITHIN_MS
    for (;;) {
      if (entry.cancelled || disposed) return null
      const iframe = [...canvas.querySelectorAll('iframe[data-embed-content]')].find(element => element.dataset.embedContent === entry.id)
      if (iframe && content.channelOf(iframe)) return iframe
      if (view.performance.now() > until) throw appError('pageNotReady')
      await new Promise(resolve => view.setTimeout(resolve, LOOK_EVERY_MS))
    }
  }

  async function save(entry, html) {
    for (let again = true; ; again = false) {
      await session.whenIdle()
      if (identity(session.store.get(entry.id)) !== entry.expected) throw appError('pageChanged', [], { code: 'page-changed' })
      try {
        const result = await channel.savePage({ id: entry.id, html, expectedRevision: session.state.get().revision, actor })
        if (result?.shapeRecord) entry.expected = identity(result.shapeRecord)
        void session.refresh().catch(() => {})
        return result
      } catch (error) {
        if (!again || error.code !== 'conflict') throw error
        await session.refresh()
      }
    }
  }

  // Saving is counted while it runs; how it went is told once, however many ask for it meanwhile.
  function saved(entry, editor) {
    if (entry.done) return Promise.resolve()
    entry.saved ||= settle(entry, editor).finally(() => { entry.saved = null })
    return entry.saved
  }
  async function settle(entry, editor) {
    entry.saving++
    try {
      await editor.finish()
      entry.done = true
      onSaved()
    } catch (error) {
      if (error.code !== 'page-changed') {
        onFailed(error)
        throw error
      }
      await editor.dispose({ save: false }).catch(() => {})
      entry.done = true
      onSaved()
      onDropped(error)
    } finally { entry.saving-- }
  }

  function start(id, film) {
    const entry = {
      id, expected: identity(session.store.get(id)), editor: null, dirty: false, saving: 0, saved: null, done: false,
      closing: null, failed: false, cancelled: false,
    }
    entries.set(id, entry)
    hold()
    entry.ready = (async () => {
      const iframe = await frame(entry)
      if (!iframe) return null
      if (focusing === id) {
        focusing = null
        iframe.focus({ preventScroll: true })
      }
      if (film) {
        const playback = content.channelOf(iframe).attachFilmController()
        playback.command('pause')
        playback.dispose()
      }
      const editor = await content.startEditor(iframe, {
        onSave: html => save(entry, html),
        onState: ({ dirty, refused }) => {
          entry.dirty = dirty
          if (typeof refused === 'boolean' && editing() === id) onRefused(refused)
        },
        onRequestExit: () => finish(id),
        onError: onFailed,
      })
      if (entry.cancelled || disposed) {
        void editor.dispose({ save: false }).catch(() => {})
        return null
      }
      return entry.editor = editor
    })()
    entry.ready.catch(error => {
      if (entry.cancelled || disposed) return
      onFailed(error)
      forget(entry)
      if (editing() === id) interaction.embed({ type: 'finish-interaction' })
    })
  }

  // Ended by anything but 完成编辑 or Esc in the page: saved after.
  function close(entry) {
    onRefused(false)
    if (!entry.editor) entry.cancelled = true
    entry.closing = (async () => {
      const editor = await entry.ready.catch(() => null)
      if (!editor) return
      // A page taken off the board meanwhile has nothing left to save into.
      if (!session.store.get(entry.id)) { await editor.dispose({ save: false }); return }
      await saved(entry, editor)
    })().then(() => forget(entry), () => {
      entry.closing = null
      entry.failed = true
      if (!disposed && !editing()) interaction.embed({ type: 'interact', id: entry.id })
    })
  }

  async function finish(id) {
    const entry = entries.get(id)
    const editor = entry && await entry.ready
    if (editor) await saved(entry, editor)
    if (entry) forget(entry)
    onRefused(false)
    if (editing() === id) interaction.embed({ type: 'finish-interaction' })
  }

  // Which page is edited follows the editing layer; what it says is acted on once it has said it.
  function follow() {
    if (disposed) return
    const id = editing(), bar = id ? interaction.getMediaToolbar() : null
    for (const entry of entries.values()) {
      if (entry.id === id) entry.failed = false
      else if (entry.closing === null && !entry.failed) close(entry)
    }
    if (id && bar?.id === id && bar.editing && !entries.has(id)) start(id, bar.kind === 'film')
  }
  const stop = react('new editor page editing', () => {
    editing()
    interaction.getMediaToolbar()
    view.queueMicrotask(follow)
  })

  return {
    begin(id) {
      focusing = id
      const started = interaction.embed({ type: 'interact', id })
      if (!started) focusing = null
      return started
    },
    finish,
    unsaved: () => [...entries.values()].some(entry => entry.dirty || entry.saving > 0),
    retry() { for (const id of entries.keys()) void finish(id).catch(() => {}) },
    dispose() {
      disposed = true
      stop()
      for (const entry of entries.values()) {
        entry.cancelled = true
        void entry.editor?.dispose({ save: false }).catch(() => {})
      }
      entries.clear()
    },
  }
}
