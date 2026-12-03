// Loaded only by the second page of tools/renderer-preview/recorder-check.mjs, which stays
// until the window closes: what ran here is taken then, line by line (#370).
export const ran = () => true
export function neverCalled() {
  return 'never called'
}
