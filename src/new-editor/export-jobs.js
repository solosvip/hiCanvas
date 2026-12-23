import { atom } from '@tldraw/state'
import { isSlidesContainer } from '../../engine/index.js'
import { describe } from '../app-language.js'

// 导出 on the toolbar (#443) goes on whatever becomes of its button (#907): the board's exports are
// kept here, one at a time for each object, and only leaving the board or closing the window stops
// one. While a button shows for an object (`watch`) it says how its export goes; when none does at
// the end, one of the board's short notices says it (`toasts`, toasts.js), a failure with why and
// kept until closed. `page` and `slides` are the two exports (page-export.js, slides-export.js).
export function createExportJobs({ session, page, slides, toasts }) {
  const states = atom('exports', {})
  const controllers = new Map(), watched = new Map()
  let stopped = false
  const put = (id, state) => states.update(all => ({ ...all, [id]: state }))
  const forget = id => states.update(all => {
    const rest = { ...all }
    delete rest[id]
    return rest
  })
  const kindOf = shape => isSlidesContainer(shape) ? 'slides' : shape?.meta?.cowartFilm === true ? 'film' : 'web'

  // Said in the 界面语言 of the moment, and again when it changes (toasts.js). One that names what needs
  // the network stays until closed, as a failure does.
  function notice(id, kind, { online = [], failure }, done) {
    const name = done?.fileName ?? done?.directoryName ?? ''
    if (done) {
      return {
        id: `export:${id}`, keepOpen: online.length > 0, title: words => words.exports.done(words.exports[kind]),
        description: words => online.length ? words.exports.online(name, online) : name,
      }
    }
    return {
      id: `export:${id}`, keepOpen: true, severity: 'error', title: words => words.exports.failed(words.exports[kind]),
      description: (words, language) => describe(failure, language) || words.exports.unexplained,
    }
  }
  function finish(id, kind, state, done) {
    if (watched.has(id)) put(id, state)
    else {
      forget(id)
      toasts.show(notice(id, kind, state, done))
    }
  }

  async function start(id, format) {
    if (stopped || controllers.has(id)) return
    const controller = new AbortController(), kind = kindOf(session.store.get(id))
    const { signal } = controller
    controllers.set(id, controller)
    put(id, { status: 'sending', progress: null })
    const onProgress = progress => { if (!signal.aborted) put(id, { status: 'sending', progress }) }
    try {
      const done = await (kind === 'slides' ? slides : page)(id, format, { onProgress, signal })
      if (!signal.aborted) finish(id, kind, { status: 'sent', online: done?.online ?? [] }, done ?? {})
    } catch (error) {
      if (!signal.aborted) finish(id, kind, { status: 'error', failure: error instanceof Error ? error : null })
    } finally {
      // Broken off and started again meanwhile, the newer one stays.
      if (controllers.get(id) === controller) controllers.delete(id)
    }
  }

  function breakOff() {
    for (const [id, controller] of controllers) {
      controller.abort()
      forget(id)
    }
    controllers.clear()
  }

  return {
    start,
    // How `id`'s export goes: null, or { status: 'sending', progress } (0 to 1, or null),
    // { status: 'sent', online } or { status: 'error', failure }. Read in a reaction, it is followed.
    of: id => states.get()[id] ?? null,
    // What a finished one says has been read.
    clear(id) { if (!controllers.has(id)) forget(id) },
    // A button shows for `id`, until the function returned is called: then a finished one is forgotten.
    watch(id) {
      watched.set(id, (watched.get(id) ?? 0) + 1)
      return () => {
        const left = watched.get(id) - 1
        if (left) return void watched.set(id, left)
        watched.delete(id)
        if (!controllers.has(id)) forget(id)
      }
    },
    running: () => controllers.size,
    // What is under way is broken off and nothing is said of it, as the person chose in leaving: a page that stays
    // after all can export again.
    breakOff,
    // The board is taken down: nothing more is made, saved or said.
    stop() {
      stopped = true
      breakOff()
    },
  }
}
