import { createElement as h, useEffect, useState } from 'react'
import { Pause, Play, Volume2, VolumeX } from 'lucide'
import { Icon } from './icon-element.js'
import { sayIn, useRenderLanguage } from './language.js'
import { renderWords } from './words.js'

// A time as the bar writes it: whole minutes and seconds, 0:03.
export function filmTime(value) {
  const seconds = Math.floor(Number(value) || 0)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

// How much of the film has played, 0 to 1 (the dark progress is drawn up to it).
const played = ({ duration, currentTime }) => duration > 0 ? Math.min(1, Math.max(0, (currentTime || 0) / duration)) : 0

// What the bar shows for what the film last said of itself (`status`: duration, currentTime,
// playing, muted, ready and an error, as the content channel's film controller reports them),
// greyed until the film can be played, while its words are edited and while it is locked. Its
// words and hints are the old one's, in `language` (the film's own error as it says it, the
// content channel's in the language too).
export function filmBarLook(status, { editing = false, locked = false, language = 'zh-cn' } = {}) {
  const words = renderWords(language).film, off = !status.ready || editing || locked, play = status.playing ? words.pause : words.play
  const error = status.error ? sayIn(language)(status.error) : null
  return {
    play: { label: play, title: error || play, playing: Boolean(status.playing), disabled: off },
    progress: { max: status.duration || 15, value: status.currentTime || 0, played: played(status), disabled: off },
    time: `${filmTime(status.currentTime)} / ${filmTime(status.duration)}`,
    mute: { label: status.muted ? words.unmute : words.mute, muted: Boolean(status.muted), disabled: off },
    error,
  }
}

// The control pressed takes the focus, so that Space and the arrows are the film's (#720). WebKit
// gives none to a button or a slider on a press (Chromium does), and the board, which can be
// focused, takes it instead. So the control takes it once the press has had its own way: taken at
// once it goes to the board again, and the press cannot be held back, for the slider is dragged by
// it. It is marked as taken by a press while it has it: WebKit rings such a control at the next key,
// where Chromium and the old app do not (film-bar-style.js). A right press (Control held too) is the
// board's menu's.
function holdFocus(event) {
  const control = event.button === 0 && !event.ctrlKey && event.target.closest('button, input')
  if (control) setTimeout(() => {
    control.focus({ preventScroll: true })
    if (control.ownerDocument.activeElement === control) control.dataset.filmPressed = ''
  })
}
// The mark goes as the focus goes elsewhere on the page; the window losing the keys leaves the
// control focused, and marked.
function letGo(event) {
  if (event.target.ownerDocument.activeElement !== event.target) delete event.target.dataset.filmPressed
}

// The play bar under a film hiCanvas made (#510, Cowart C22–C24), as the old app's on 2026-12-06:
// under every film all the time, in the film's own layer (a shape made after the film covers it, a
// frame the film is in cuts it off) and growing with the view. It speaks to the film through the
// content channel the film's frame was bound to (`channel`, none until it has loaded); where the
// film is and whether it plays are the film's own and never kept on the board. Its sound is: 静音
// asks `onMute` to write it to the film's record, and when the record changes (an undo) the film
// follows it. A press on the bar is the bar's, not the board's, and so are the keys while it has
// them (`data-canvas-input-owner`, src/new-editor/input.js); the wheel and a right press still reach
// the board, as the old one's did.
export function FilmBar({ channel, duration, muted, editing, locked, onMute }) {
  const [status, setStatus] = useState(() => ({ duration, currentTime: 0, playing: false, muted, ready: false }))
  const [control, setControl] = useState(null)
  useEffect(() => {
    if (!channel) return undefined
    const controller = channel.attachFilmController({ onStatus: setStatus })
    setControl(controller)
    return () => { controller.dispose(); setControl(null) }
  }, [channel])
  useEffect(() => {
    if (control && status.ready && status.muted !== muted) control.command('mute', muted)
  }, [control, muted, status.ready])
  const language = useRenderLanguage(), look = filmBarLook(status, { editing, locked, language })
  const mute = () => {
    const next = !status.muted
    control?.command('mute', next)
    onMute(next)
  }
  return h('div', { 'data-film-bar': '', 'data-canvas-input-owner': 'film', onPointerDown: holdFocus, onBlur: letGo },
    h('button', { type: 'button', 'aria-label': look.play.label, title: look.play.title, disabled: look.play.disabled,
      onClick: () => control?.command(status.playing ? 'pause' : 'play') }, h(Icon, { icon: look.play.playing ? Pause : Play })),
    h('input', { type: 'range', 'data-film-progress': '', 'aria-label': renderWords(language).film.progress, min: '0', max: look.progress.max, step: 'any',
      value: look.progress.value, disabled: look.progress.disabled, style: { '--film-progress': look.progress.played },
      onChange: event => control?.command('seek', Number(event.target.value)) }),
    h('span', { 'data-film-time': '' }, look.time),
    h('button', { type: 'button', 'aria-label': look.mute.label, 'aria-pressed': look.mute.muted, disabled: look.mute.disabled, onClick: mute },
      h(Icon, { icon: look.mute.muted ? VolumeX : Volume2 })),
    look.error && h('span', { 'data-film-error': '', role: 'status' }, look.error))
}
