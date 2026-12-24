import { createElement as h, Fragment, StrictMode, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useValue } from '@tldraw/state-react'
import { Minimize } from 'lucide-react'
import { canvasShortcutFor } from '../../engine/index.js'
import { UiRoot } from '../kit/index.js'
import { UiLanguage } from '../language.js'
import { useFocusMode } from '../focus-mode.js'
import { useRemembered } from '../remembered.js'
import { BoardMenu } from './board-menu.js'
import { CreateMenu } from './create-menu.js'
import { Corner } from './corner.js'
import { Dock } from './dock.js'
import { OverBoard } from './over-board.js'
import { StudioLanguage, useStudioText } from './language.js'
import { LinkWindow } from './link-window.js'
import { Button, keyText } from './parts.js'
import { Pen } from './pen.js'
import { Show } from './show.js'
import { Strip } from './strip.js'
import { AfterWindow } from './window.js'
import { Windows, useWindows } from './windows.js'
import { Bars } from './bars.js'
import { Making } from './making.js'

// The studio interface (#946, #955): a third one over the same editing layer as the default and the
// minimal (ADR 0021), opened by `?ui=studio` in the development build until it takes the default's
// place. So far: the tools at the foot of the board, what the tool in hand will draw, the minimap and
// the zoom at the bottom left, and at the top left the menu, the board's name and the other boards, with
// the windows these open (#947). It takes the same as the default interface does (mountCanvasUi) and uses
// what these need. Its styles: studio.css and its own tokens, which the host loads with it.
//
// `app` is what the host has beside the board; without it there is no top left:
// - `boards`: { currentId, get(), subscribe(listener), refresh({ looks }), open(id), create(), rename(id, title),
//   revision(id), remove(id, revision) }, `get()` being { name, boards: [{ id, title, changedAt, look }], loading, error };
// - `models`: the image models, { get(), subscribe(listener), refresh(), choose(id), save(form, id), remove(id) };
// - `results`: the pictures made for this board, { list(), put(picture), save(picture) };
// - `holdPicture(address, points)`: a small copy of a picture, { file, letGo() };
// - `connection`: the desktop app, which connects an AI outside, { skillStatus(), copySkillPrompt(),
//   chooseSkillDirectory() }, or null in a browser;
// - `logo`, an address, and `focusBoard()`, which gives the keys back to the board;
// - `stand({ theme, shift })`, told the theme and the dock's step aside, for what of its own it stands beside.
// `media` is what the bar over a chosen picture, video, page or slide set does with it (#948, bars.js), and
// `generation` what an AI frame is filled with (#963, make-bar.js).
export function StudioUi({
  interaction, beginToolDrag, navigate, attachMinimap, media = {}, generation = null, app = null, onError = () => {}, describe,
}) {
  const theme = useValue('studio theme', () => interaction.state.get().theme, [interaction])
  const calm = useValue('studio less motion', () => Boolean(interaction.state.get().reduceMotion), [interaction])
  const language = useValue('studio language', () => interaction.state.get().language, [interaction])
  const alone = useFocusMode(interaction)
  // Whether the strip stands over the dock, where the two do not fit side by side (the dock says).
  const [raised, setRaised] = useState(false)
  // What of the editor's stands outside the interface is told the theme and how far the dock has stepped aside.
  const stand = useCallback((next, shift) => { setRaised(next); app?.stand?.({ shift }) }, [app])
  useEffect(() => { app?.stand?.({ theme }) }, [app, theme])
  // The minimap is up or not as last left, here or in the default interface.
  const [folded, setFolded] = useRemembered('minimap', true), map = { open: !folded, turn: () => setFolded(!folded) }
  const stage = useRef(null), { window, open } = useWindows(interaction, stage)
  // The slide set being shown over everything, by id (#949).
  const [showing, setShowing] = useState(null)
  const leave = () => app ? app.focusBoard() : stage.current.ownerDocument.activeElement?.blur()
  return h(UiRoot, { theme, className: 'st-root', 'data-calm': calm || undefined },
    h(UiLanguage, { interaction, describe }, h(StudioLanguage.Provider, { value: language },
      h('div', { ref: stage, className: 'st-stage' }, alone ? h(Back, { interaction, onError }) : h(Fragment, null,
        h(OverBoard, { interaction, navigate, app, onOpen: open, onError }),
        app && h(Corner, { interaction, navigate, map, theme, app, onOpen: open, onError }),
        h(Strip, { interaction, navigate, attachMinimap, map, raised, onError }),
        h(Pen, { interaction, onError }),
        h(Dock, { interaction, beginToolDrag, onRaised: stand, onError }),
        h(Making, { interaction }),
        h(Bars, {
          interaction, media, generation, onPresent: setShowing, onExport: app && (() => open({ name: 'export', what: 'chosen' })),
          onSettings: app && (() => open({ name: 'settings', tab: 'models' })), onLeave: leave, onError,
        }))),
      app && h(Windows, { interaction, window, app, theme, onClose: () => open(null), onError }),
      // The menu of a right press, and the window a link is written in (#949).
      h(BoardMenu, { interaction, navigate, media, onOpen: open, onError }), h(CreateMenu, { interaction, onError }),
      h(AfterWindow.Provider, { value: app?.focusBoard ?? (() => {}) }, h(LinkWindow, { interaction })),
      showing && h(Show, { key: showing, interaction, id: showing, media, onClose: () => { setShowing(null); leave() } }))))
}

// What 专注模式 leaves: one button that brings the tools back.
function Back({ interaction, onError }) {
  const text = useStudioText()
  const leave = () => { try { interaction.setPreferences({ focusMode: false }) } catch (error) { onError(error) } }
  return h(Button, {
    icon: Minimize, label: text.showTools, keys: keyText(canvasShortcutFor('focus-toggle')), side: 'bottom', className: 'st-exit', onClick: leave,
  }, text.showTools)
}

export function mountStudioUi(host, { interaction, beginToolDrag, navigate, attachMinimap, media, generation, app, onError, describe }) {
  const element = host.ownerDocument.createElement('div')
  element.className = 'st-host'
  // The board takes the studio's paper and blue (the host's sheet), only while it is up.
  host.classList.add('st-app')
  host.append(element)
  const root = createRoot(element)
  root.render(h(StrictMode, null, h(StudioUi, { interaction, beginToolDrag, navigate, attachMinimap, media, generation, app, onError, describe })))
  return { unmount: () => { root.unmount(); element.remove(); host.classList.remove('st-app') } }
}
