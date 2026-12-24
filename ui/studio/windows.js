import { createElement as h, useEffect, useState, useSyncExternalStore } from 'react'
import { useValue } from '@tldraw/state-react'
import { AllBoards } from './boards-window.js'
import { Library } from './library-window.js'
import { Settings } from './settings-window.js'
import { Shortcuts } from './shortcuts-window.js'
import { AfterWindow } from './window.js'

// Which window is open, one at a time (#947): { name: 'boards' | 'library' | 'settings' | 'shortcuts', tab }, or null.
// The keys' is the editing layer's to say, as ⌘⌥/ opens it as well; ⌘, opens the settings, from anywhere but a menu or
// another window. `place` holds an element of the page they are in.
export function useWindows(interaction, place) {
  const [own, setOwn] = useState(null)
  const keys = useValue('studio shortcuts', () => interaction.getDialog() === 'shortcuts', [interaction])
  const open = window => {
    const theirs = window?.name === 'shortcuts'
    setOwn(theirs ? null : window)
    if (theirs !== keys) interaction.setDialog(theirs ? 'shortcuts' : null)
  }
  useEffect(() => {
    const { ownerDocument } = place.current
    const hear = event => {
      if (event.key !== ',' || !event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return
      event.preventDefault()
      if (!event.target.closest?.('[role="menu"], [role="dialog"]')) setOwn({ name: 'settings' })
    }
    ownerDocument.addEventListener('keydown', hear)
    return () => ownerDocument.removeEventListener('keydown', hear)
  }, [])
  return { window: keys ? { name: 'shortcuts' } : own, open }
}

export function Windows({ interaction, window, app, theme, onClose, onError }) {
  const { boards, models, results, connection, holdPicture, focusBoard } = app
  const known = useSyncExternalStore(boards.subscribe, boards.get, boards.get)
  const drawn = {
    boards: () => h(AllBoards, { boards, known, theme, hold: holdPicture, onClose }),
    library: () => h(Library, { results, hold: holdPicture, onClose }),
    settings: () => h(Settings, { interaction, models, connection, tab: window.tab, onClose, onError }),
    shortcuts: () => h(Shortcuts, { interaction, onClose }),
  }
  return h(AfterWindow.Provider, { value: focusBoard }, window && drawn[window.name]())
}
