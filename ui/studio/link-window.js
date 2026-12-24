import { createElement as h, useId, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { useDescribe, useUiText } from '../language.js'
import { linkDialogView } from '../link-draft.js'
import { useStudioText } from './language.js'
import { Button } from './parts.js'
import { Window } from './window.js'

// 编辑链接 (#949), while the editing layer edits one (the right-click menu's, the selection bar's and the default
// menus' 编辑链接 open it there): the default dialog's words and rules (link-draft.js) in a window of the studio's.
export function LinkWindow({ interaction }) {
  const open = useValue('studio link open', () => Boolean(interaction.state.get().linkEditing), [interaction])
  return open ? h(OpenLinkWindow, { interaction }) : null
}

// Drawn anew each time it opens, so that what one opening said is gone by the next.
function OpenLinkWindow({ interaction }) {
  const text = useUiText().linkDialog, say = useDescribe()
  const shown = useValue('studio link', () => JSON.stringify(interaction.state.get().linkEditing), [interaction])
  const [failure, setFailure] = useState(null)
  const id = useId()
  const draft = JSON.parse(shown)
  if (!draft) return null
  const view = linkDialogView(draft, text)
  const cancel = () => { setFailure(null); interaction.link({ type: 'cancel' }) }
  const run = type => {
    setFailure(null)
    Promise.resolve().then(() => interaction.link({ type })).catch(setFailure)
  }
  const field = h('input', {
    id: `${id}-url`, className: 'st-field', value: draft.url, placeholder: text.placeholder, inputMode: 'url', autoComplete: 'url', spellCheck: false,
    maxLength: 8192, 'aria-invalid': !draft.valid || undefined, 'aria-describedby': `${id}-hint`,
    onFocus: event => event.target.select(),
    onChange: event => { setFailure(null); interaction.link({ type: 'update', url: event.target.value }) },
  })
  const second = view.action === 'clear'
    ? h(Button, { key: 'clear', label: text.clear, tip: false, tone: 'danger', onClick: () => run('clear') }, text.clear)
    : h(Button, { key: 'submit', type: 'submit', label: text.submit, tip: false, tone: 'brand', disabled: view.disabled }, text.submit)
  return h(Window, { title: text.name, className: 'st-small-dialog', first: '.st-field', onClose: cancel },
    h('form', {
      className: 'st-link', 'data-wrong': !draft.valid || failure ? '' : undefined,
      onSubmit: event => { event.preventDefault(); if (draft.valid) run('submit') },
    },
    h('label', { htmlFor: `${id}-url` }, h('span', null, text.url), field),
    h('small', { id: `${id}-hint`, role: failure ? 'alert' : undefined }, failure ? say(failure) : view.hint),
    h('div', { className: 'st-dialog-foot' }, h(Button, { label: text.cancel, tip: false, onClick: cancel }, text.cancel), second)))
}
