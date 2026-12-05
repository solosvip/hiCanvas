import { createContext, useContext } from 'react'

// Where the parts place what they open (menus, hints, dialogs): inside the interface's root,
// which carries the board's theme (root.js).
export const PortalContainer = createContext(null)
export const usePortalContainer = () => useContext(PortalContainer)
