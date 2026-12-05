import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { ArrowLeft } from 'lucide-react'
import { Icon } from './kit/index.js'
import { uiText } from './text.js'

// 返回内容 at the top left (#442), as the old one: shown while everything on the board is out
// of view, it takes the view back to it and goes. Its words name it, without a hint.
export function BackToContent({ interaction, navigate, onError }) {
  const shown = useValue('back to content', () => interaction.canNavigate('return-content'), [interaction])
  if (!shown) return null
  const back = () => { try { navigate('return-content') } catch (error) { onError(error) } }
  return h('button', { type: 'button', className: 'ui-button ui-helper-button', 'data-testid': 'helper-buttons.back-to-content', onClick: back },
    h(Icon, { icon: ArrowLeft }), h('span', { className: 'ui-button-label' }, uiText.navigation.back))
}
