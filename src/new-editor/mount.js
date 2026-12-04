import { react } from '@tldraw/state'
import { createEditorSession, createCanvasInteraction, canvasToolRegistry } from '../../engine/index.js'
import { mountCanvasRenderer, prepareCanvasFonts, loadGeneratedFrame, measureFrameTitle } from '../../renderer/index.js'
import { canvasHandleMetrics } from './handle-metrics.js'
import { drawInteraction } from './draw-interaction.js'
import { attachCanvasInput } from './input.js'
import { keepSideState, savedCamera } from './side-state.js'

// Where a board opens that has no saved view it can use: the old editor opens such a board at
// x 0, y 0, zoom 1 (tools/renderer-preview/host-check.mjs reads the view it saves). Unlike the
// old editor, a saved view that cannot be read does not stop the board opening.
const START_CAMERA = Object.freeze({ x: 0, y: 0, z: 1 })
const sideNames = { selection: '选择状态', view: '视角' }

// The new editor on one board (#395): the runtime on the product's channel, the
// window-free interaction, the renderer and the window's input. The board's element is
// added to `host` here; the function this resolves to takes all of it down again. Once
// `signal` is aborted it stops at its next step and takes down what it had built (React
// mounts twice in development and drops the first).
// `onStatus` hears what went wrong or what the editor wants to say, as { error, notice }.
export async function mountNewEditor(host, { channel, actor, boardId, signal, onStatus = () => {} }) {
  const document = host.ownerDocument, view = document.defaultView, disposers = []
  const dispose = () => {
    for (const release of disposers.splice(0).reverse()) { try { release() } catch { /* 其余的照样收掉。 */ } }
  }
  const stillWanted = () => { if (signal?.aborted) throw signal.reason }
  // Only when what to say changes: the interaction's state moves with every pointer move.
  let said = { error: null, notice: null }
  const say = next => { if (next.error !== said.error || next.notice !== said.notice) onStatus(said = next) }
  // What the window's input or the text view reported stays up until the next save lands; a
  // selection or view that failed to save, until it is saved.
  let hostError = null, savedAt = null
  const sideErrors = new Map()
  try {
    await prepareCanvasFonts(document)
    stillWanted()
    const [session, savedView] = await Promise.all([createEditorSession({ transport: channel, actor }), channel.readView().catch(() => null)])
    disposers.push(() => session.dispose())
    stillWanted()
    const canvas = document.createElement('div')
    canvas.className = 'hicanvas-new-editor-canvas'
    canvas.tabIndex = 0
    canvas.setAttribute('aria-label', '画板')
    host.append(canvas)
    disposers.push(() => canvas.remove())
    const pageId = session.store.allRecords().find(record => record.typeName === 'page')?.id
    const dark = view.matchMedia('(prefers-color-scheme: dark)'), system = () => dark.matches ? 'dark' : 'light'
    const reduceMotion = view.matchMedia('(prefers-reduced-motion: reduce)').matches
    const openLink = url => { view.open(url, '_blank', 'noopener,noreferrer') }
    const camera = savedCamera(savedView, pageId) || START_CAMERA
    const interaction = createCanvasInteraction({
      session, camera, pageId, toolIds: Object.keys(canvasToolRegistry), boardId, reduceMotion, measureFrameTitle,
      handleMetrics: canvasHandleMetrics, viewport: { w: canvas.clientWidth, h: canvas.clientHeight },
      theme: { preference: 'system', system: system() }, openLink,
      onRequestFocus: target => { if (target === 'canvas') canvas.focus({ preventScroll: true }) },
    })
    disposers.push(() => interaction.dispose())
    const speak = () => {
      const state = interaction.state.get(), runtime = session.state.get(), side = sideErrors.values().next().value
      say({ error: state.lastError || runtime.lastError || hostError || side || null, notice: state.lastNotice || null })
    }
    const followSystem = () => interaction.setTheme({ system: system() })
    dark.addEventListener('change', followSystem)
    disposers.push(() => dark.removeEventListener('change', followSystem))
    const report = error => { hostError = error; speak() }
    const renderer = mountCanvasRenderer(canvas, {
      store: session.store, camera, pageId, loadGeneratedFrame, theme: interaction.state.get().theme, reduceMotion,
      onVideoInput: value => interaction.videoInput(value), onEmbedInput: value => interaction.embed(value),
      textEditing: {
        onChange: (content, selection) => interaction.editText({ type: 'update', content, selection }),
        onSelection: selection => interaction.editText({ type: 'selection', selection }),
        onInputContext: value => interaction.setInputContext(value),
        onOpenLink: openLink,
        onError: report,
      },
    })
    disposers.push(() => renderer.unmount())
    const input = attachCanvasInput(canvas, interaction, { onError: report })
    disposers.push(() => input.dispose())
    disposers.push(react('new editor view', () => {
      const runtime = session.state.get()
      drawInteraction(renderer, interaction)
      if (runtime.revision !== savedAt) { savedAt = runtime.revision; hostError = null }
      speak()
    }))
    disposers.push(keepSideState({
      interaction, store: session.store, channel, pageId,
      onSaved: kind => { if (sideErrors.delete(kind)) speak() },
      onError: (kind, error) => { sideErrors.set(kind, new Error(`${sideNames[kind]}尚未保存：${error.message}`, { cause: error })); speak() },
    }))
    canvas.focus({ preventScroll: true })
    return dispose
  } catch (error) {
    dispose()
    throw error
  }
}
