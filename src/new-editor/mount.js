import { react } from '@tldraw/state'
import { createEditorSession, createCanvasInteraction, canvasToolRegistry } from '../../engine/index.js'
import { mountCanvasRenderer, prepareCanvasFonts, loadGeneratedFrame, measureFrameTitle } from '../../renderer/index.js'
import {
  handleCornerHitSize, handleEdgeHitSize, handleRotationOffset, handleRotationRadius, pointHitSize, touchHitSize, touchRotationOffset,
} from '../styles/tokens.js'
import { attachCanvasInput } from './input.js'

// Where a board opens until its saved view is read back (#396).
const START_CAMERA = Object.freeze({ x: 0, y: 0, z: 1 })
const handleMetrics = Object.freeze({
  cornerHit: handleCornerHitSize / 2, edgeHit: handleEdgeHitSize / 2, rotationOffset: handleRotationOffset,
  rotationRadius: handleRotationRadius, pointHit: pointHitSize / 2, touchHit: touchHitSize / 2, touchRotationOffset,
})

// The new editor on one board (#395): the runtime on the product's channel, the
// window-free interaction, the renderer and the window's input. The board's element is
// added to `host` here; the function this resolves to takes all of it down again.
// `onStatus` hears what went wrong or what the editor wants to say, as { error, notice }.
export async function mountNewEditor(host, { channel, actor, boardId, onStatus = () => {} }) {
  const document = host.ownerDocument, view = document.defaultView, disposers = []
  const dispose = () => {
    for (const release of disposers.splice(0).reverse()) { try { release() } catch { /* 其余的照样收掉。 */ } }
  }
  // Only when what to say changes: the interaction's state moves with every pointer move.
  let said = { error: null, notice: null }
  const say = next => { if (next.error !== said.error || next.notice !== said.notice) onStatus(said = next) }
  const report = error => say({ error, notice: null })
  try {
    await prepareCanvasFonts(document)
    const session = await createEditorSession({ transport: channel, actor })
    disposers.push(() => session.dispose())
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
    const interaction = createCanvasInteraction({
      session, camera: START_CAMERA, pageId, toolIds: Object.keys(canvasToolRegistry), boardId, reduceMotion, measureFrameTitle, handleMetrics,
      viewport: { w: canvas.clientWidth, h: canvas.clientHeight }, theme: { preference: 'system', system: system() }, openLink,
      onRequestFocus: target => { if (target === 'canvas') canvas.focus({ preventScroll: true }) },
    })
    disposers.push(() => interaction.dispose())
    const followSystem = () => interaction.setTheme({ system: system() })
    dark.addEventListener('change', followSystem)
    disposers.push(() => dark.removeEventListener('change', followSystem))
    const renderer = mountCanvasRenderer(canvas, {
      store: session.store, camera: START_CAMERA, pageId, loadGeneratedFrame, theme: interaction.state.get().theme, reduceMotion,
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
      const state = interaction.state.get(), runtime = session.state.get()
      renderer.setTheme(state.theme)
      renderer.setCamera(state.camera)
      renderer.setOverlays(state.overlays)
      renderer.setTextEditing(state.textEditing)
      renderer.setVideoInteraction(state)
      renderer.setEmbedInteraction(state.interactingEmbedId)
      renderer.setShapeLinks(interaction.getLinks().items)
      say({ error: state.lastError || runtime.lastError || null, notice: state.lastNotice || null })
    }))
    canvas.focus({ preventScroll: true })
    return dispose
  } catch (error) {
    dispose()
    throw error
  }
}
