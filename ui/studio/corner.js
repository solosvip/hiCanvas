import { createElement as h, useSyncExternalStore } from 'react'
import { press } from '../after-close.js'
import { BoardTitle, BoardsMenu } from './boards-menu.js'
import { MainMenu } from './main-menu.js'

// The bar at the top left (#947): the mark with its menu, the open board's name, and the way to the other boards. `app`
// is what the host has beside the board (index.js); `onOpen(window)` opens one of the windows (windows.js).
export function Corner({ interaction, navigate, map, theme, app, onOpen, onError }) {
  const { boards, holdPicture, logo, focusBoard } = app, known = useSyncExternalStore(boards.subscribe, boards.get, boards.get)
  // Who chose to stay, something being made still, knows why.
  const leave = act => press(act, error => { if (!error?.stayed) onError(error) })
  const create = () => leave(boards.create)
  return h('header', { className: 'st-top st-glass' },
    h(MainMenu, { interaction, navigate, map, logo, onOpen, onCreate: create, focusBoard, onError }),
    h(BoardTitle, { boards, known, focusBoard, onError }),
    h(BoardsMenu, { boards, known, theme, hold: holdPicture, onOpen, onCreate: create, onLeave: leave, focusBoard, onError }))
}
