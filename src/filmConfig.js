// The film styles, in the old one's order. Each one's name and what it is good for are in the app's
// tables (legacy.films, #547); what the Agent is told of it, in src/agent-prompts.js.
export const FILM_STYLES = Object.freeze(['product-launch', 'kinetic-type', 'abstract-physics', 'editorial-story', 'data-flow']
  .map(id => Object.freeze({ id })))

export function getFilmOptions(shape) {
  const meta = shape?.meta || {}
  const style = FILM_STYLES.find((item) => item.id === meta.cowartFilmStyle) || FILM_STYLES[0]
  const input = Number(meta.cowartFilmDuration)
  return {
    style,
    duration: Number.isFinite(input) && input > 0 ? Math.min(120, Math.max(1, input)) : 15,
    muted: meta.cowartFilmMuted === true
  }
}
