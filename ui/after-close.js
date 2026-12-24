import { useRef } from 'react'

// What a pressed button does, its failure, at once or later, told through onError.
export function press(act, onError) {
  try { Promise.resolve(act()).catch(onError) } catch (error) { onError(error) }
}

// A choice in a menu or panel that runs once it has closed and the focus is back on its button
// `opener`, as the editing layer takes no action while a menu holds the focus (the main menu's
// rows, 编辑链接 in the 操作 panel): `later(act)` keeps it for then, `onCloseAutoFocus` is the
// menu's or the panel's.
export function useAfterClose(opener, onError) {
  const pending = useRef(null)
  return {
    later: act => { pending.current = act },
    onCloseAutoFocus: event => {
      const act = pending.current
      if (!act) return
      pending.current = null
      event.preventDefault()
      opener.current?.focus()
      press(act, onError)
    },
  }
}

// The same for the right-click menu, which the editing layer holds open: shut to run a row, it stays held for it (what
// is locked stays chosen, #482) and is let go once the row has run.
export function useAfterContextMenu(interaction, onError) {
  const pending = useRef(null)
  return {
    later: act => { pending.current = act },
    onOpenChange: open => { if (!open) interaction.closeContextMenu({ running: Boolean(pending.current) }) },
    onCloseAutoFocus: () => {
      const act = pending.current
      pending.current = null
      if (!act) return
      try { press(act, onError) } finally { interaction.closeContextMenu() }
    },
  }
}
