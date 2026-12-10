import { react } from '@tldraw/state'
import { readKeptLanguage } from './preferences.js'

// The 界面语言 (spec #536, ADR 0023): which of the two languages the app's own words are in. It is
// the editing layer's `language` preference; the host picks where it starts, keeps it with the
// other preferences (preferences.js) and marks the page with it.
export const languages = Object.freeze(['zh-cn', 'en'])

// Released with the main menu's 语言 once every part had its English (#548): the language starts
// from the record or the computer and the choice is kept. Off, everyone would see 简体中文 and
// nothing be kept; the development build can show a language with `?lang=en` (opening.js).
export const languageReleased = true

// Where the language starts: the preview when there is one; unreleased 简体中文; released the one
// the record keeps, when it is one of the two (the old app wrote zh-cn into every record it made,
// so those who had it stay in Chinese), else the computer's first language: Chinese of any kind
// is 简体中文, anything else (none known too) English.
export function startingLanguage({ kept, system = [], released = languageReleased, preview = null }) {
  if (preview) return preview
  if (!released) return 'zh-cn'
  if (languages.includes(kept)) return kept
  const first = [...(system ?? [])].find(tag => typeof tag === 'string' && tag)
  return /^zh(?:-|$)/i.test(first ?? '') ? 'zh-cn' : 'en'
}

// Where the window `view` starts (startingLanguage): from what its page keeps and its computer's
// languages, `preview` before the release. The editor starts there too (mount.js), so the words
// around it while it opens are already in its language.
export function openingLanguage(view, preview = null) {
  return startingLanguage({ kept: readKeptLanguage(pageStorage(view)), system: systemLanguages(view), preview })
}
// The computer's languages: in the desktop app the list its shell gives (the page's own shows the
// app's language there, #546), else the browser's.
export function systemLanguages(view) {
  const shell = view?.hiCanvasDesktop?.systemLanguages
  return Array.isArray(shell) && shell.length ? shell : view?.navigator?.languages
}
// The page's own storage, or none where the window keeps nothing (then the computer's language).
export const pageStorage = view => { try { return view?.localStorage ?? null } catch { return null } }

// Marks the page's root with the language, as it changes, for the screen reader and the
// browser's own words. Returns the stop, which puts back the mark it found.
export function showLanguage(interaction, document) {
  const root = document?.documentElement
  if (!root) return () => {}
  const before = root.lang
  const stop = react('page language', () => {
    root.lang = interaction.state.get().language === 'en' ? 'en' : 'zh-CN'
  })
  return () => { stop(); root.lang = before }
}

// Tells the desktop shell, when the page is in it, the language `language()` now and as it changes,
// so its menu and dialogs follow (#546); a refusal changes nothing on the page. Returns the stop.
export function tellDesktop(language, view) {
  const desktop = view?.hiCanvasDesktop
  if (typeof desktop?.setLanguage !== 'function') return () => {}
  return react('desktop language', () => { Promise.resolve(desktop.setLanguage(language())).catch(() => {}) })
}

// Says what is shown again when the 界面语言 `language()` changes; returns the stop.
export const followLanguage = (name, language, relabel) => react(name, () => {
  language()
  relabel()
})
