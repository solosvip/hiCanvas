import { readKeptPreferences } from './preferences.js'
import { pageStorage } from './language.js'

// The theme the app's own windows (board list, settings, notices, loading screens) are drawn in (#782),
// on <html data-hc-theme>. index.html marks it before the first paint; markTheme takes over with the
// kept preference and follows the computer on the screens that have no editor; with one, the editor says.
export function showTheme(document, theme) { document.documentElement.dataset.hcTheme = theme }

export function markTheme(view) {
  const dark = view.matchMedia('(prefers-color-scheme: dark)')
  const mark = () => {
    const kept = readKeptPreferences(pageStorage(view)).theme
    showTheme(view.document, kept === 'system' ? dark.matches ? 'dark' : 'light' : kept)
  }
  mark()
  dark.addEventListener('change', mark)
}
