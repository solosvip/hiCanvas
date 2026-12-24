// A part of the interface whose steps take too long in one go is read in stages (#886): each walks some of the steps on
// a board of its own just opened, so that they can go on several machines at once, and gives the readings it names
// (`gives`). What one needs of an earlier one (a style chosen, a switch on) it sets first, without reading it. Its
// `seconds`, its page's opening with them, were measured on GitHub's Linux with three checks at once (2026-12-23). The
// unit test holds the stages of a part to giving all of its readings, each once.
import { shareOut } from '../renderer-preview/native-part.mjs'
import { readingParts } from './readings-parts.mjs'
import { toolbarStages } from './toolbar-scenario.mjs'

export const themes = ['light', 'dark']
export const themeNames = { light: '浅色', dark: '深色' }
export const stagesOf = check => check === 'toolbar' ? toolbarStages : readingParts[check]?.stages

// What a check walks, each on a page of its own: every stage (or the whole, of a part without) in each theme, but where
// a stage says it is read in one only.
export const piecesOf = check => Object.entries(stagesOf(check) ?? { '': {} })
  .flatMap(([stage, { only }]) => themes.filter(theme => !only || only === theme).map(theme => stage ? { theme, stage } : { theme }))
export const pieceName = ({ theme, stage }) => stage ? `${stage}-${theme}` : theme
export const pieceWords = ({ theme, stage }) => stage ? `${themeNames[theme]}（${stage}）` : themeNames[theme]

// The pieces one share of a check walks, so dealt out that the shares end about together.
export function shareOf(check, { part, parts }) {
  const pieces = piecesOf(check)
  if (parts > pieces.length) throw new Error(`${check} 只有 ${pieces.length} 块，不能分成 ${parts} 份。`)
  const { ids } = shareOut(pieces.map(piece => ({ id: pieceName(piece), seconds: stagesOf(check)?.[piece.stage].seconds ?? 10 })), part, parts)
  return pieces.filter(piece => ids.includes(pieceName(piece)))
}

// Of a reading of the whole, what a stage gives.
export const given = (reading, gives) => gives ? Object.fromEntries(Object.entries(reading).filter(([key]) => gives.includes(key))) : reading
