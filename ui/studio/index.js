import { createElement as h, Fragment, StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useValue } from '@tldraw/state-react'
import { Minimize } from 'lucide-react'
import { canvasShortcutFor } from '../../engine/index.js'
import { UiRoot } from '../kit/index.js'
import { UiLanguage } from '../language.js'
import { useFocusMode } from '../focus-mode.js'
import { Dock } from './dock.js'
import { StudioLanguage, useStudioText } from './language.js'
import { Button, keyText } from './parts.js'
import { Pen } from './pen.js'
import { Strip } from './strip.js'

// The studio interface (#946, #955): a third one over the same editing layer as the default and the
// minimal (ADR 0021), opened by `?ui=studio` in the development build until it takes the default's
// place. So far: the tools at the foot of the board, what the tool in hand will draw, and the minimap
// and the zoom at the bottom left. It takes the same as the default interface does (mountCanvasUi)
// and uses what these need. Its styles: studio.css and its own tokens, which the host loads with it.
export function StudioUi({ interaction, beginToolDrag, navigate, attachMinimap, onError = () => {}, describe }) {
  const theme = useValue('studio theme', () => interaction.state.get().theme, [interaction])
  const calm = useValue('studio less motion', () => Boolean(interaction.state.get().reduceMotion), [interaction])
  const language = useValue('studio language', () => interaction.state.get().language, [interaction])
  const alone = useFocusMode(interaction)
  // Whether the strip stands over the dock, where the two do not fit side by side (the dock says).
  const [raised, setRaised] = useState(false)
  return h(UiRoot, { theme, className: 'st-root', 'data-calm': calm || undefined },
    h(UiLanguage, { interaction, describe }, h(StudioLanguage.Provider, { value: language },
      h('div', { className: 'st-stage' }, alone ? h(Back, { interaction, onError }) : h(Fragment, null,
        h(Strip, { interaction, navigate, attachMinimap, raised, onError }),
        h(Pen, { interaction, onError }),
        h(Dock, { interaction, beginToolDrag, onRaised: setRaised, onError }))))))
}

// What 专注模式 leaves: one button that brings the tools back.
function Back({ interaction, onError }) {
  const text = useStudioText()
  const leave = () => { try { interaction.setPreferences({ focusMode: false }) } catch (error) { onError(error) } }
  return h(Button, {
    icon: Minimize, label: text.showTools, keys: keyText(canvasShortcutFor('focus-toggle')), side: 'bottom', className: 'st-exit', onClick: leave,
  }, text.showTools)
}

export function mountStudioUi(host, { interaction, beginToolDrag, navigate, attachMinimap, onError, describe }) {
  const element = host.ownerDocument.createElement('div')
  element.className = 'st-host'
  // The board takes the studio's paper and blue (the host's sheet), only while it is up.
  host.classList.add('st-app')
  host.append(element)
  const root = createRoot(element)
  root.render(h(StrictMode, null, h(StudioUi, { interaction, beginToolDrag, navigate, attachMinimap, onError, describe })))
  return { unmount: () => { root.unmount(); element.remove(); host.classList.remove('st-app') } }
}
