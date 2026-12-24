// The numbers an AI frame is asked for with (#447), apart from how they are chosen: how many pages of an
// empty slide set, how many seconds of a film. They draw nothing.

// How many pages an empty AI slide set's panel asks for: 5 to start with, again whenever a set is
// chosen. `mode` is '3', '5', '10' or 'custom', `custom` what is written in the field 自定义 adds.
export const pageModes = Object.freeze(['3', '5', '10', 'custom'])
export const freshPages = Object.freeze({ mode: '5', custom: '5' })

// The number sent: the one chosen, or the one written, rounded and brought into 1 to 50 (1 for one it
// cannot read).
export function pageCount({ mode, custom }) {
  if (mode !== 'custom') return Number(mode)
  const written = Math.round(Number(custom))
  return Math.min(50, Math.max(1, Number.isFinite(written) ? written : 1))
}

// A film's seconds as written: rounded and brought into 1 to 120; one it cannot read leaves what it was.
export function filmSeconds(written, was) {
  const value = Number(written)
  return Number.isFinite(value) && value > 0 ? Math.min(120, Math.max(1, Math.round(value))) : was
}
