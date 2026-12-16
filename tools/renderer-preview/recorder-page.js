// Loaded only by the first page of tools/renderer-preview/recorder-check.mjs (#370), which runs
// it and leaves by itself: what that page loaded must still count once the window has moved on.
export const leave = () => location.replace('/second')
