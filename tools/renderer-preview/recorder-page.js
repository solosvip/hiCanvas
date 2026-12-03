// Loaded by both pages of tools/renderer-preview/recorder-check.mjs (#370). The first page
// runs one of these and leaves by itself, before what it ran could be taken; the second
// runs the other and stays until the window closes.
export const leave = () => location.replace('/second')
export const stay = () => { document.title = 'ran' }
