import { createElement as h, Fragment, useEffect } from 'react'
import { useValue } from '@tldraw/state-react'
import { Minimize } from 'lucide-react'
import { UiRoot } from '../kit/index.js'
import { AgentButton, AgentPanel } from './agent-panel.js'
import { Bars } from './bars.js'
import { MarkMenu, Peek } from './chips.js'
import { Dialogs } from './dialogs.js'
import { Dock } from './dock.js'
import { Drawer } from './drawer.js'
import { MarkInput, Marks } from './marks.js'
import { BoardMenu, CreateMenu } from './menus.js'
import { DropHint, Emptiness, FrameNames, Making, QuickEdit, Tuned } from './over-board.js'
import { Button } from './parts.js'
import { Show } from './show.js'
import { Strip, paperColour, paperIn } from './strip.js'
import { Toasts } from './toasts.js'
import { TopBar } from './top-bar.js'
import { words } from './words.js'

export const sizes = Object.freeze({ drawer: 280, agent: 392, slide: 320 })
export function App({ studio, app, slot, logo }) {
  const { host, ui } = studio,
    board = useValue('board', () => host.board.get(), [host]),
    theme = useValue('theme', () => host.board.get()?.theme() ?? app.dataset.studioTheme ?? 'light', [host])
  const layers = useValue('layers open', () => ui.layers.get(), [ui]),
    agent = useValue('conversation open', () => ui.agent.get(), [ui]),
    marking = useValue('marking', () => ui.marking.get(), [ui]),
    calm = useValue('less motion', () => studio.calm(), [studio])
  const paper = useValue(
      'paper',
      () => {
        const board = host.board.get()
        return board ? paperIn(board.theme(), board.background.get()) : null
      },
      [host],
    ),
    alone = useValue('board alone', () => host.board.get()?.interaction.state.get().focusMode ?? false, [host])
  useEffect(() => {
    app.dataset.studioTheme = theme
  }, [theme])
  useEffect(() => {
    app.classList.toggle('st-marking', marking)
  }, [marking])
  useEffect(() => {
    if (board) app.toggleAttribute('data-calm', calm)
  }, [board, calm])
  useEffect(() => {
    paper ? app.style.setProperty('--st-board', paperColour[paper]) : app.style.removeProperty('--st-board')
  }, [paper])
  // Opened, a panel slides over the board and then the board gives it room; shut, the board takes the room
  // back first. What is seen of the board stays where it is.
  const left = layers && !alone ? sizes.drawer : 0,
    right = agent && !alone ? sizes.agent : 0
  useEffect(() => studio.makeRoom({ left, right }), [left, right, board])
  if (alone)
    return h(
      UiRoot,
      { theme, className: 'st-root' },
      h(
        'div',
        { className: 'st-stage' },
        h(Making, { studio, board }),
        h(
          Button,
          {
            className: 'st-agent-open',
            icon: Minimize,
            label: words.showAll,
            keys: '⌘.',
            side: 'bottom',
            onClick: () => host.setPreferences({ focusMode: false }),
          },
          words.showAll,
        ),
      ),
    )
  return h(
    UiRoot,
    { theme, className: 'st-root', style: { '--st-left': `${left}px`, '--st-right': `${right}px` } },
    h(
      'div',
      { className: 'st-stage', key: board?.id ?? 'none' },
      board &&
        h(
          Fragment,
          null,
          h(MarkInput, { studio, board }),
          h(Tuned, { studio, board }),
          h(Making, { studio, board }),
          h(Marks, { studio, board }),
          h(FrameNames, { studio, board }),
          h(Emptiness, { studio, board }),
          h(Bars, { studio, board }),
          h(QuickEdit, { studio, board }),
          h(Strip, { studio, board }),
          h(Dock, { studio, board }),
          h(BoardMenu, { studio, board }),
          h(CreateMenu, { studio, board }),
        ),
      h(DropHint, { place: 'board' }),
      h(Toasts, { studio }),
      h(AgentButton, { studio }),
    ),
    h(Drawer, { studio, board }),
    h(TopBar, { studio, board, logo }),
    h(AgentPanel, { studio, logo }),
    h(Peek, { studio }),
    h(MarkMenu, { studio }),
    h(Dialogs, { studio, board }),
    h(Show, { studio }),
  )
}
