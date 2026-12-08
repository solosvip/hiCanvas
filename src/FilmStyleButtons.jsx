import { ALargeSmall, Atom, Clapperboard, Rocket, Workflow } from 'lucide'
import { FlowPacket } from '../renderer/icons.js'
import { FILM_STYLES } from './filmConfig.js'
import { useAppWords } from './app-language-react.js'

export function FilmStyleButtons({ styleId, disabled, onChange }) {
  const words = useAppWords().legacy
  return (
    <div aria-label={words.filmStyles} className="cowart-film-styles" role="group">
      {FILM_STYLES.map(({ id }) => {
        const [label, description] = words.films[id]
        return (
          <button aria-pressed={id === styleId} disabled={disabled} key={id}
            onClick={() => onChange(id)} title={description} type="button">
            <FilmStyleIcon styleId={id} />
            <span>{label}</span>
          </button>
        )
      })}
    </div>
  )
}

// Each film style is a Lucide icon (DESIGN.md「图标」, #359) whose parts carry the
// classes its hover gesture moves; the parts are listed by their place in the icon. The
// data form of Lucide is used here, as lucide-react gives no hold on single parts.
// Animation belongs to the button in CSS; the icon stays decorative for AT.
const part = {
  flame: 'cowart-film-icon-flame',
  main: 'cowart-film-icon-type-main',
  small: 'cowart-film-icon-type-small',
  orbits: 'cowart-film-icon-orbits',
  clapper: 'cowart-film-icon-clapper',
  target: 'cowart-film-icon-flow-target',
  packet: 'cowart-film-icon-flow-packet',
}
// The dot of the data flow style runs along the icon's own line.
const flowLine = Workflow.find(([tag]) => tag === 'path')[1].d
const pictures = {
  'product-launch': { icon: Rocket, group: 'cowart-film-icon-rocket', parts: [, part.flame] },
  'kinetic-type': { icon: ALargeSmall, parts: [part.small, part.small, part.main, part.main] },
  'abstract-physics': { icon: Atom, parts: [, part.orbits, part.orbits] },
  'editorial-story': { icon: Clapperboard, parts: [part.clapper, part.clapper, , part.clapper] },
  'data-flow': { icon: [...Workflow, ...FlowPacket], parts: [, , part.target, part.packet], styles: { [part.packet]: { offsetPath: `path('${flowLine}')` } } },
}

// Parts that move together are drawn as one group, where the first of them was, so the
// gesture turns about the group's own outline (cowart-3.css).
function FilmStyleIcon({ styleId }) {
  const picture = pictures[styleId]
  if (!picture) return null
  const order = [], members = new Map()
  picture.icon.forEach((_, index) => {
    const name = picture.parts[index] ?? index
    if (!members.has(name)) { members.set(name, []); order.push(name) }
    members.get(name).push(index)
  })
  const draw = index => {
    const [Tag, attributes] = picture.icon[index]
    return <Tag key={index} {...attributes} />
  }
  const group = name => <g key={name} className={name} style={picture.styles?.[name]}>{members.get(name).map(draw)}</g>
  const parts = order.map(name => typeof name === 'number' ? draw(name) : group(name))
  return (
    <svg aria-hidden="true" focusable="false" className="cowart-film-style-icon"
      viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {picture.group ? <g className={picture.group}>{parts}</g> : parts}
    </svg>
  )
}
