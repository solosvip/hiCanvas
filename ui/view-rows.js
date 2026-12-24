// The moves of the view as the menus that offer them list them (the navigation's zoom menu, the
// main menu's 视图), each with the end of the old app's test id for its row, which the new one keeps.
export const viewRows = Object.freeze([
  ['zoom-in', 'zoom-in'], ['zoom-out', 'zoom-out'], ['reset-zoom', 'zoom-to-100'], ['fit-all', 'zoom-to-fit'], ['fit-selection', 'zoom-to-selection'],
])
// And how the zoom they change is said.
export const zoomPercent = z => `${Math.round(z * 100)}%`
