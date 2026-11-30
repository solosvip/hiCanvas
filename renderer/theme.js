import { createContext, createElement as h, useContext } from 'react'
import { useValue } from '@tldraw/state-react'

// Which of the two paint sets the mounted board is drawn with. Painters take it
// as a property, so the page and exports use the same ones; there is no default,
// and a drawing without a theme fails instead of staying light in the dark.
const CanvasTheme = createContext(null)
export const useCanvasTheme = () => useContext(CanvasTheme)

// A switch reaches the shapes through the context, without a subscription to a
// signal in each of them.
export function ThemeProvider({ theme, children }) {
  return h(CanvasTheme.Provider, { value: useValue(theme) }, children)
}
