import { createElement as h, useEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { UiRoot, compactBreakpoint, minimapBreakpoint } from './kit/index.js'
import { UiLanguage } from './language.js'
import { Toolbar } from './toolbar.js'
import { Navigation } from './navigation.js'
import { HelperButtons } from './helper-buttons.js'
import { QuickActions } from './quick-actions.js'
import { MainMenu } from './main-menu.js'
import { FocusExit, useFocusMode } from './focus-mode.js'
import { ShortcutsDialog } from './shortcuts-dialog.js'
import { LinkDialog } from './link-dialog.js'
import { EmbedDialog } from './embed-dialog.js'
import { CanvasContextMenu } from './context-menu.js'
import { StylePanel } from './style-panel.js'
import { StyleButton } from './style-button.js'
import { MediaToolbar } from './media-toolbar.js'
import { GenerationPanel } from './generation-panel.js'
import { SelectionAnnouncer, SkipToContent } from './screen-reader.js'
import { SlidesShow } from './slides-show.js'

// What a window `width` wide moves (#451), as the old one: at minimap-breakpoint and below, the
// quick buttons into a tab over the toolbar; at compact-breakpoint and below, the style panel into
// a button beside it.
export const narrowLayout = width => ({ tab: width > 0 && width <= minimapBreakpoint, card: width > 0 && width <= compactBreakpoint })

// The default interface over the board (ADR 0021): it lies on top of the canvas, taking the
// pointer only where it has something, in the board's theme. It reads and changes the editor
// only through `interaction` (the editing layer's public interaction); the rest is the host's:
// `beginToolDrag` starts dragging a tool onto the board from a press, `navigate(action)` moves
// the view on the host's clock, `attachMinimap(element)` draws the minimap into a place and
// returns { element, update(state), unmount() }, `media` saves and swaps pictures and videos (MediaToolbar),
// `menuExtras` is the host's own buttons, put in the row at the top left after the main menu (#446);
// `editorSwitch`, where the host has one, opens the board in the old editor from the main menu (#584);
// `generation` lists the image models and sends a frame's prompt (GenerationPanel). What fails is told to
// `onError`; what its ports fail with is said by `describe(error, language)` (language.js). So far it has
// the bottom toolbar (#438), the navigation and 返回内容 (#442), and in the menus' zone at the top
// left the main menu with 偏好 (#457, #458), the quick buttons and the 操作 panel (#439); in 专注模式
// only the button that leaves it (#458); the dialogs 键盘快捷方式 (#459) and 编辑链接 (#443); the board's right-click
// menu (#440), opened from a point on it; the style panel at the top right (#441); in a narrow
// window the parts it moves (#451); the toolbar over a chosen image (#443); the panel under a chosen AI
// image frame, in 专注模式 too, and a slide set's show over everything, opened from its toolbar (#447). The other parts follow (#431).
export function CanvasUi({
  interaction, beginToolDrag, navigate, attachMinimap, media, menuExtras = null, editorSwitch = null, generation, onError = () => {}, describe,
}) {
  const theme = useValue('ui theme', () => interaction.state.get().theme, [interaction])
  const focus = useFocusMode(interaction)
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
  const { tab: narrow, card: compact } = narrowLayout(width)
  const [showing, setShowing] = useState(null)
  return h(UiLanguage, { interaction, describe }, h(UiRoot, { theme, className: 'ui-canvas' },
    h('div', { className: 'ui-canvas-area', ref: root }),
    h('div', { className: 'ui-layout' },
      // Tab's first stop from the board (#498), in 专注模式 too, as the old one's.
      h(SkipToContent, { interaction, onError }),
      focus && h(FocusExit, { interaction, onError }),
      // The column at the top left: the menus' zone, and the helper buttons below it.
      !focus && h('div', { className: 'ui-top-left' },
        h('nav', { className: 'ui-menu-zone' },
          h('div', { className: 'ui-menu-row' },
            h(MainMenu, { interaction, navigate, editorSwitch, onError }), menuExtras, !narrow && h(QuickActions, { interaction, onError }))),
        h(HelperButtons, { interaction, navigate, onError })),
      // The style panel at the top right, next for the Tab key, as the old one is.
      !focus && !compact && h(StylePanel, { interaction, theme, onError }),
      // Then the navigation at the bottom left and the toolbar, in the old one's Tab order (#490).
      !focus && width > 0 && h(Navigation, { interaction, navigate, attachMinimap, width, onError }),
      !focus && width > 0 && h(Toolbar, {
        interaction, beginToolDrag, width, onError, tab: narrow && h(QuickActions, { interaction, opens: 'above', onError }),
        aside: compact && h(StyleButton, { interaction, theme, onError }),
      }),
      !focus && h(MediaToolbar, { interaction, media, onPresent: setShowing, onError }),
      generation && h(GenerationPanel, { interaction, generation, onError }),
      h(CanvasContextMenu, { interaction, media, onError }),
      // Said in 专注模式 too, where the old one's falls silent (#498).
      h(SelectionAnnouncer, { interaction })),
    h(ShortcutsDialog, { interaction, width }), h(LinkDialog, { interaction }), h(EmbedDialog, { interaction }),
    showing && h(SlidesShow, { key: showing, interaction, id: showing, media, width, onClose: () => setShowing(null) })))
}
