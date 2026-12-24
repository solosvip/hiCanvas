// What the dialog shows for the editing layer's draft (`linkEditing`): the line under the field and
// its second button, 继续, greyed while the address will not do; or, while the object has a link
// that the address will not replace, 清除 in its place, red, as the old one's; in the dialog's
// words `text`.
export function linkDialogView(draft, text) {
  const clear = !draft.valid && draft.linked
  return { hint: draft.valid ? text.hint : text.invalid, action: clear ? 'clear' : 'submit', disabled: !draft.valid && !clear }
}
