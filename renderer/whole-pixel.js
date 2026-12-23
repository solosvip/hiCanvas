// A place in CSS pixels, moved to the nearest whole pixel of the screen (`ratio` to one): a layer put between two of
// them is drawn soft.
export const wholePixel = (value, ratio = globalThis.devicePixelRatio || 1) => Math.round(value * ratio) / ratio
