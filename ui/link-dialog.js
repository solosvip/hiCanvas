import { createElement as h, useId, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { Dialog, TextButton, TextField } from './kit/index.js'
import { useDescribe, useUiText } from './language.js'

// What the dialog shows for the editing layer's draft (`linkEditing`): the line under the field and
// its second button, 继续, greyed while the address will not do; or, while the object has a link
// that the address will not replace, 清除 in its place, red, as the old one's; in the dialog's
// words `text`.
export function linkDialogView(draft, text) {
  const clear = !draft.valid && draft.linked
  return { hint: draft.valid ? text.hint : text.invalid, action: clear ? 'clear' : 'submit', disabled: !draft.valid && !clear }
}

// 编辑链接 (#443 part 6), as the old one on 2026-12-06, while the editing layer edits a link (the main
// menu's, the right-click menu's and the 操作 panel's 编辑链接 open it there): a short dialog, no
// line under its title; URL and its field, which has the focus with the address selected, and the
// line under it; 取消 and 继续 (or 清除) at the bottom right. Its body is next for Tab after the close
// button, as the old one's. What is typed goes straight into the draft. Enter or 继续 saves it once
// the address will do (the old one throws on one that will not); 清除 takes the link away; 取消, the
// close button, Esc and a press on the dimmed board keep it. Closed, the focus goes to the board, not
// back to what opened it, as the old one's. A save the editing layer refuses says why under the field.
export function LinkDialog({ interaction }) {
  const open = useValue('link dialog open', () => Boolean(interaction.state.get().linkEditing), [interaction])
  return open ? h(OpenLinkDialog, { interaction }) : null
}

// Drawn anew each time it opens, so that what one opening said is gone by the next.
function OpenLinkDialog({ interaction }) {
  const text = useUiText().linkDialog, say = useDescribe()
  const shown = useValue('link dialog', () => JSON.stringify(interaction.state.get().linkEditing), [interaction])
  const [failure, setFailure] = useState(null)
  const field = useRef(null), id = useId()
  const draft = JSON.parse(shown)
  if (!draft) return null
  const view = linkDialogView(draft, text)
  const cancel = () => { setFailure(null); interaction.link({ type: 'cancel' }) }
  const run = type => {
    setFailure(null)
    Promise.resolve().then(() => interaction.link({ type })).catch(setFailure)
  }
  const second = view.action === 'clear'
    ? h(TextButton, { key: 'clear', tone: 'danger', onClick: () => run('clear') }, text.clear)
    : h(TextButton, { key: 'submit', tone: 'primary', disabled: view.disabled, onClick: () => run('submit') }, text.submit)
  return h(Dialog, {
    open: true, onOpenChange: open => { if (!open) cancel() }, title: text.name, closeLabel: text.close, className: 'ui-link-dialog',
    scrolls: true, line: false, footer: [h(TextButton, { key: 'cancel', onClick: cancel }, text.cancel), second],
    onOpenAutoFocus: event => { event.preventDefault(); field.current?.focus(); field.current?.select() },
    onCloseAutoFocus: event => event.preventDefault(),
  },
  h('div', { className: 'ui-url-row' },
    h('label', { htmlFor: `${id}-url`, className: 'ui-url-label' }, text.url),
    h(TextField, {
      id: `${id}-url`, ref: field, value: draft.url, placeholder: text.placeholder, inputMode: 'url', autoComplete: 'url', spellCheck: false,
      maxLength: 8192, 'aria-invalid': !draft.valid || undefined, 'aria-describedby': `${id}-hint`,
      onChange: event => { setFailure(null); interaction.link({ type: 'update', url: event.target.value }) },
      onKeyDown: event => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
        event.preventDefault()
        if (draft.valid) run('submit')
      },
    })),
  h('div', { id: `${id}-hint`, className: 'ui-url-hint', role: failure ? 'alert' : undefined }, failure ? say(failure) || text.invalid : view.hint))
}
