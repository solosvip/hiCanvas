import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { Dot } from 'lucide-react'
import { Icon, IconButton } from './kit/index.js'
import { useUiText } from './language.js'

// Whether 专注模式 is on (#458): the interface is then put away but for one button.
export const useFocusMode = interaction => useValue('focus mode', () => interaction.getPreferences().focusMode, [interaction])

// What 专注模式 leaves on the screen, as the old one on 2026-12-05: one button at the top left, a
// dot at a tool icon's size, its name in its own title rather than in a hint; pressed, the whole
// interface comes back.
export function FocusExit({ interaction, onError }) {
  const text = useUiText().preferences
  const leave = () => { try { interaction.setPreferences({ focusMode: false }) } catch (error) { onError(error) } }
  return h(IconButton, { label: text.leaveFocus, tooltip: false, className: 'ui-focus-button', onClick: leave }, h(Icon, { icon: Dot }))
}
