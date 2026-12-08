import { createElement as h, useEffect, useId, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { EMBED_SERVICES } from '../engine/index.js'
import { BRAND_MARKS } from './brand-marks.js'
import { Dialog, TextButton, TextField } from './kit/index.js'
import { useDescribe, useUiText } from './language.js'

// The line under the field for the editing layer's draft (`embedEditing`): how to start while
// nothing is written, that it will not do while the address is not one the service takes, and an
// empty line (kept, so nothing moves) once it is; in the dialog's words `text`.
export function embedHint(draft, text) {
  if (!draft.url) return text.hint
  return draft.valid ? ' ' : text.invalid
}

// 创建嵌入 (#443 part 7), as the old one on 2026-12-06, while the editing layer has a draft (the main
// menu's 创建嵌入 and ⌘I open it): first the services, one row each with the service's mark at its
// right (#449), the list scrolling when the window is short (the close button has the focus, the list
// is next for Tab); a service pressed, the same dialog asks for its address: URL and its field (which
// has the focus), the line under it, 返回 at the bottom left, 取消 and 创建 at the right, 创建 greyed
// until the address is one the service takes. What is typed goes straight into the draft. 创建, or
// Enter in the field (the old one's Enter only leaves the field), makes the embed in the middle of the
// view and chooses it. 返回 goes back to the list; 取消, the close button, Esc and a press on the
// dimmed board close it. Closed, the focus goes to the board, as the old one's. What the editing layer
// refuses is said under the field.
export function EmbedDialog({ interaction }) {
  const open = useValue('embed dialog open', () => Boolean(interaction.state.get().embedEditing), [interaction])
  return open ? h(OpenEmbedDialog, { interaction }) : null
}

// A service's row in the list: its name, and the service's own mark at the right (#449), which a
// screen reader skips (the name says it already). A mark the owner draws otherwise on a dark board
// has both, the stylesheet showing the one for the board's theme.
export function ServiceRow({ service, onPress }) {
  const mark = BRAND_MARKS[service.id]
  const image = (src, theme) => h('img', { key: theme, src, alt: '', draggable: false, className: theme && `ui-embed-for-${theme}` })
  return h('button', { type: 'button', draggable: false, className: 'ui-menu-item ui-embed-service', onClick: onPress },
    h('span', null, service.name),
    mark && h('span', { className: 'ui-embed-mark', 'aria-hidden': true },
      mark.dark ? [image(mark.light, 'light'), image(mark.dark, 'dark')] : image(mark.light)))
}

// Drawn anew each time it opens, so that what one opening said is gone by the next.
function OpenEmbedDialog({ interaction }) {
  const text = useUiText().embedDialog, say = useDescribe()
  const shown = useValue('embed dialog', () => JSON.stringify(interaction.state.get().embedEditing), [interaction])
  const [failure, setFailure] = useState(null)
  const field = useRef(null), id = useId()
  const draft = JSON.parse(shown)
  const service = EMBED_SERVICES.find(item => item.id === draft?.serviceId)
  // A service chosen: its field takes the focus (the dialog stays open, so this is not its opening).
  useEffect(() => { if (service) field.current?.focus() }, [service])
  if (!draft) return null
  const act = action => {
    setFailure(null)
    try {
      interaction.embed(action)
    } catch (error) {
      setFailure(error)
    }
  }
  const create = () => {
    setFailure(null)
    Promise.resolve().then(() => interaction.embed({ type: 'submit' })).catch(setFailure)
  }
  const common = {
    open: true, onOpenChange: open => { if (!open) act({ type: 'cancel' }) }, closeLabel: text.close, line: false,
    onCloseAutoFocus: event => event.preventDefault(),
  }
  if (!service) {
    return h(Dialog, { ...common, title: text.name, className: 'ui-embed-dialog', bodyClassName: 'ui-embed-list', scrolls: true },
      EMBED_SERVICES.filter(item => item.available).map(item => h(ServiceRow, {
        key: item.id, service: item, onPress: () => act({ type: 'service', serviceId: item.id }),
      })))
  }
  return h(Dialog, {
    ...common, title: text.titled(service.name), className: 'ui-embed-dialog', scrolls: true,
    footer: [
      h(TextButton, { key: 'back', className: 'ui-embed-back', onClick: () => act({ type: 'back' }) }, text.back),
      h(TextButton, { key: 'cancel', onClick: () => act({ type: 'cancel' }) }, text.cancel),
      h(TextButton, { key: 'create', tone: 'primary', disabled: !draft.valid, onClick: create }, text.create),
    ],
  },
  h('div', { className: 'ui-url-row' },
    h('label', { htmlFor: `${id}-url`, className: 'ui-url-label' }, text.url),
    h(TextField, {
      id: `${id}-url`, ref: field, value: draft.url, placeholder: text.placeholder, inputMode: 'url', autoComplete: 'url', spellCheck: false,
      maxLength: 8192, 'aria-invalid': (draft.url && !draft.valid) || undefined, 'aria-describedby': `${id}-hint`,
      onChange: event => act({ type: 'update', url: event.target.value }),
      onKeyDown: event => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
        event.preventDefault()
        if (draft.valid) create()
      },
    })),
  h('div', {
    id: `${id}-hint`, className: 'ui-url-hint', role: failure ? 'alert' : undefined, 'data-wrong': Boolean(failure || (draft.url && !draft.valid)) || undefined,
  }, failure ? say(failure) || text.invalid : embedHint(draft, text)))
}
