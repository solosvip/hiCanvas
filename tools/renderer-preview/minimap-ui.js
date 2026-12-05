import { attachMinimap } from '../../src/new-editor/minimap.js'

// The preview page's minimap button and panel: whether the minimap shows; drawing it and its
// input are the host's (src/new-editor/minimap.js), framing, hit testing, dragging and camera
// changes the editor's. Legacy offscreen window width sweep, 2026-11-26: 840px hides the
// button, 841px shows it. The threshold itself is a DESIGN.md token, not camera logic.
export function attachMinimapUi(toolbar, host, interaction, { store, pageId, dispatch, onError }) {
  const doc = host.ownerDocument, win = doc.defaultView, button = doc.createElement('button'), panel = doc.createElement('div')
  button.type = 'button'; button.dataset.action = 'minimap'; button.textContent = '小地图'
  button.setAttribute('aria-controls', 'preview-minimap'); button.setAttribute('aria-expanded', 'false')
  panel.id = 'preview-minimap'; panel.className = 'minimap-panel'; panel.hidden = true
  toolbar.append(button, panel)
  let wanted = false, view = null, disposed = false
  function sync() {
    if (disposed) return
    const breakpoint = parseFloat(win.getComputedStyle(button).getPropertyValue('--spacing-minimap-breakpoint'))
    const wide = host.clientWidth > breakpoint, open = wide && wanted
    button.hidden = !wide; panel.hidden = !open
    button.setAttribute('aria-expanded', String(open)); button.setAttribute('aria-pressed', String(open))
    if (open && !view) {
      view = attachMinimap(panel, interaction, { store, pageId, host, dispatch })
      view.update(interaction.state.get())
    } else if (!open && view) { view.unmount(); view = null }
  }
  const safeSync = () => { try { sync() } catch (error) { onError(error) } }
  const click = () => { wanted = !wanted; safeSync() }
  button.addEventListener('click', click)
  // Mounting the minimap resizes #navigation, which sits outside the observed
  // host. Doing that inside this callback leaves other observers of #navigation
  // undelivered (Chromium reports a ResizeObserver loop error), so run it in the
  // next task. Not requestAnimationFrame: an idle offscreen window may produce
  // no further frame, and the button would never appear (#139 smoke).
  let pending = null
  const resize = new win.ResizeObserver(() => { if (pending === null) pending = win.setTimeout(() => { pending = null; safeSync() }, 0) })
  resize.observe(host); safeSync()
  return {
    update(state) { view?.update(state) },
    dispose() {
      if (disposed) return
      disposed = true; resize.disconnect(); if (pending !== null) win.clearTimeout(pending)
      view?.unmount(); view = null
      button.removeEventListener('click', click); button.remove(); panel.remove()
    },
  }
}
