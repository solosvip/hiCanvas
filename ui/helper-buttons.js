import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { ArrowLeft, X } from 'lucide-react'
import { Icon } from './kit/index.js'
import { useUiText } from './language.js'

// The helper buttons in the column at the top left, as the old ones (#442, #550): each shows only
// while it has something to do, its words naming it without a hint; 退出手写笔模式 above 返回内容.
export const HelperButtons = ({ interaction, navigate, onError }) => h('div', { className: 'ui-helpers' },
  h(ExitPenMode, { interaction, onError }), h(BackToContent, { interaction, navigate, onError }))

// One of them, under the old one's test id: its icon, its words and what pressing it does.
function HelperButton({ id, icon, label, act, onError }) {
  const press = () => { try { act() } catch (error) { onError(error) } }
  return h('button', { type: 'button', className: 'ui-button ui-helper-button', 'data-testid': `helper-buttons.${id}`, onClick: press },
    h(Icon, { icon }), h('span', { className: 'ui-button-label' }, label))
}

// 退出手写笔模式 (#550, H28): shown once something has been drawn with a pen, when a mouse no
// longer draws; pressed, a mouse draws again and it goes.
export function ExitPenMode({ interaction, onError }) {
  const words = useUiText()
  const shown = useValue('pen mode', () => interaction.state.get().isPenMode, [interaction])
  if (!shown) return null
  return h(HelperButton, { id: 'exit-pen-mode', icon: X, label: words.navigation.exitPen, act: () => interaction.setPenMode(false), onError })
}

// 返回内容 (#442): shown while everything on the board is out of view, it takes the view back to
// it and goes.
export function BackToContent({ interaction, navigate, onError }) {
  const words = useUiText()
  const shown = useValue('back to content', () => interaction.canNavigate('return-content'), [interaction])
  if (!shown) return null
  return h(HelperButton, { id: 'back-to-content', icon: ArrowLeft, label: words.navigation.back, act: () => navigate('return-content'), onError })
}
