import { canvasCursor } from '../../engine/index.js'

// Everything the renderer shows from the interaction's state, its cursor too; call it inside a reaction
// so the canvas follows every change. The app and the preview page both draw through it.
export function drawInteraction(renderer, interaction) {
  const state = interaction.state.get()
  renderer.setTheme(state.theme)
  renderer.setLanguage(state.language)
  renderer.setReduceMotion(state.reduceMotion)
  renderer.setCamera(state.camera)
  renderer.setOverlays(state.overlays)
  renderer.setTextEditing(state.textEditing)
  renderer.setVideoInteraction(state)
  renderer.setEmbedInteraction(state.interactingEmbedId)
  renderer.setShapeLinks(interaction.getLinks().items)
  renderer.setCursor(canvasCursor(state))
  return state
}
