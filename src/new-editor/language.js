import { react } from '@tldraw/state'

// The 界面语言 (spec #536, ADR 0023): which of the two languages the app's own words are in. It is
// the editing layer's `language` preference; the host picks where it starts, keeps it with the
// other preferences (preferences.js) and marks the page with it.
export const languages = Object.freeze(['zh-cn', 'en'])

// Until every part has its English, everyone sees 简体中文 and the choice is not kept; #548 turns
// this on together with the main menu's 语言. The development build can look at the English
// before that with `?lang=en` (switch.js).
export const languageReleased = false

// Where the language starts: the preview when there is one; before the release 简体中文; after
// it the one the record keeps, when it is one of the two (the old app wrote zh-cn into every
// record it made, so those who had it stay in Chinese), else the computer's first language:
// Chinese of any kind is 简体中文, anything else English, nothing known 简体中文.
export function startingLanguage({ kept, system = [], released = languageReleased, preview = null }) {
  if (preview) return preview
  if (!released) return 'zh-cn'
  if (languages.includes(kept)) return kept
  const first = [...(system ?? [])].find(tag => typeof tag === 'string' && tag)
  if (!first) return 'zh-cn'
  return /^zh(?:-|$)/i.test(first) ? 'zh-cn' : 'en'
}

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
