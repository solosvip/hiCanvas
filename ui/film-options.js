import { createElement as h } from 'react'
import { ALargeSmall, Atom, Clapperboard, Rocket, Workflow } from 'lucide-react'
import { FlowPacket } from '../renderer/icons.js'
import { partsOf } from './kit/index.js'
import { press } from './row-button.js'
import { useUiText } from './language.js'


// An AI film frame's options in its panel (#447 part 2), as the old one's (src/FilmStyleButtons.jsx,
// read 2026-12-06): the five styles as buttons, the chosen one pressed, each saying what it is good for
// when the pointer rests on it; and its length in seconds, kept when the field is left or Enter pressed
// in it, or Esc (which lets go of the frame too). Each is written to the frame by the editing layer (`interaction.setFilmOptions`), one step to
// undo; `film` is what the frame says now ({ style, duration }), `disabled` while the panel is sending.
export function FilmStyles({ interaction, id, film, disabled, onError }) {
  const text = useUiText().generationPanel
  return h('div', { className: 'ui-gen-film-styles', role: 'group', 'aria-label': text.film.styles },
    Object.entries(text.filmStyles).map(([style, [name, good]]) => h('button', {
      key: style, type: 'button', 'aria-pressed': style === film.style, disabled, title: good,
      onClick: () => interaction.setFilmOptions({ id, style }).catch(onError),
    }, h(StyleIcon, { style }), h('span', null, name))))
}

export function FilmLength({ interaction, id, film, disabled, onError }) {
  const text = useUiText().generationPanel
  const keep = event => {
    const field = event.target, value = Number(field.value)
    const next = Number.isFinite(value) && value > 0 ? Math.min(120, Math.max(1, Math.round(value))) : film.duration
    field.value = String(next)
    interaction.setFilmOptions({ id, duration: next }).catch(onError)
  }
  return h('div', { className: 'ui-gen-film-length' },
    h('label', null, text.film.length,
      h('input', {
        key: `${id}-${film.duration}`, type: 'number', min: 1, max: 120, step: 1, defaultValue: film.duration, disabled,
        'aria-label': text.film.lengthName, onBlur: keep,
        // Enter keeps it; Esc keeps it too and lets go of the frame, as the old one's.
        onKeyDown: event => {
          if (event.key !== 'Enter' && event.key !== 'Escape') return
          event.preventDefault()
          event.currentTarget.blur()
          if (event.key === 'Escape') press(() => interaction.select('clear'), onError)
        },
      }),
      text.film.seconds))
}

// Each style's icon, a Lucide one, its parts that move under the pointer grouped by the classes the
// gesture moves (generation-panel.css), listed by their place in the icon, as the old one's.
const flowLine = partsOf(Workflow).find(([tag]) => tag === 'path')[1].d
const pictures = {
  'product-launch': { icon: Rocket, group: 'ui-gen-film-rocket', parts: [, 'ui-gen-film-flame'] },
  'kinetic-type': { icon: ALargeSmall, parts: ['ui-gen-film-small', 'ui-gen-film-small', 'ui-gen-film-letter', 'ui-gen-film-letter'] },
  'abstract-physics': { icon: Atom, parts: [, 'ui-gen-film-orbits', 'ui-gen-film-orbits'] },
  'editorial-story': { icon: Clapperboard, parts: ['ui-gen-film-clapper', 'ui-gen-film-clapper', , 'ui-gen-film-clapper'] },
  'data-flow': {
    icon: [...partsOf(Workflow), ...FlowPacket], parts: [, , 'ui-gen-film-target', 'ui-gen-film-packet'],
    styles: { 'ui-gen-film-packet': { offsetPath: `path('${flowLine}')` } },
  },
}

// Parts that move together are drawn as one group, where the first of them was, so the gesture turns
// about the group's own outline.
function StyleIcon({ style }) {
  const picture = pictures[style], icon = partsOf(picture.icon)
  const order = [], members = new Map()
  icon.forEach((_, index) => {
    const name = picture.parts[index] ?? index
    if (!members.has(name)) { members.set(name, []); order.push(name) }
    members.get(name).push(index)
  })
  const draw = index => { const [Tag, values] = icon[index]; return h(Tag, { key: index, ...values }) }
  const group = name => h('g', { key: name, className: name, style: picture.styles?.[name] }, members.get(name).map(draw))
  const parts = order.map(name => typeof name === 'number' ? draw(name) : group(name))
  return h('svg', {
    'aria-hidden': true, focusable: false, className: 'ui-gen-film-icon', viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none',
    stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
  }, picture.group ? h('g', { className: picture.group }, parts) : parts)
}
