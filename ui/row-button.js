import { createElement as h, useRef } from 'react'
import { Toolbar as T } from 'radix-ui'
import { IconButton } from './kit/index.js'

// A button in a row read as one toolbar, the arrows moving along it (the navigation, the quick
// buttons, the 操作 panel): the kit's IconButton under the old app's test id, which the new one
// keeps so that the same steps find the same parts.
export const rowButton = (testId, props) => h(T.Button, { asChild: true, key: testId }, h(IconButton, { ...props, 'data-testid': testId }))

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
