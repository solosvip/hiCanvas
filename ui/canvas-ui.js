import { createElement as h, useEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { UiRoot } from './kit/index.js'
import { Toolbar } from './toolbar.js'
import { Navigation } from './navigation.js'
import { BackToContent } from './back-to-content.js'
import { QuickActions } from './quick-actions.js'
import { MainMenu } from './main-menu.js'

// The default interface over the board (ADR 0021): it lies on top of the canvas, taking the
// pointer only where it has something, in the board's theme. It reads and changes the editor
// only through `interaction` (the editing layer's public interaction); the rest is the host's:
// `beginToolDrag` starts dragging a tool onto the board from a press, `navigate(action)` moves
// the view on the host's clock, `attachMinimap(element)` draws the minimap into a place and
// returns { element, update(state), unmount() }; `output` is the editing layer's canvas output,
// for the 透明 switch. What fails is told to `onError`. So far it has the bottom toolbar (#438),
// the navigation and 返回内容 (#442), and in the menus' zone at the top left the main menu (#457),
// the quick buttons and the 操作 panel (#439); the other parts follow (#431).
export function CanvasUi({ interaction, beginToolDrag, navigate, attachMinimap, output = null, onError = () => {} }) {
  const theme = useValue('ui theme', () => interaction.state.get().theme, [interaction])
  const root = useRef(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = root.current, view = element?.ownerDocument.defaultView
    if (!element) return undefined
    const measure = () => setWidth(element.clientWidth)
    measure()
    if (!view?.ResizeObserver) return undefined
    const watch = new view.ResizeObserver(measure)
    watch.observe(element)
    return () => watch.disconnect()
  }, [])
  return h(UiRoot, { theme, className: 'ui-canvas' },
    h('div', { className: 'ui-canvas-area', ref: root }),
    h('div', { className: 'ui-layout' },
      // The column at the top left: the menus' zone, and the helper buttons below it.
      h('div', { className: 'ui-top-left' },
        h('nav', { className: 'ui-menu-zone' },
          h('div', { className: 'ui-menu-row' }, h(MainMenu, { interaction, navigate, output, onError }), h(QuickActions, { interaction, onError }))),
        h('div', { className: 'ui-helpers' }, h(BackToContent, { interaction, navigate, onError }))),
      width > 0 && h(Toolbar, { interaction, beginToolDrag, width, onError }),
      width > 0 && h(Navigation, { interaction, navigate, attachMinimap, width, onError })))
}
