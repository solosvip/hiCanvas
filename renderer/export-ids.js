// The ID of an object, spelled for use in the IDs of an SVG document: letters that may
// stand there, also where a picture is checked before it is let in (server/svg-values.mjs),
// and short, for they are repeated many times.
export const plainId = ({ id }) => 's' + id.replace(/^shape:/, '').replace(/[^A-Za-z0-9-]/gu, char => `_${char.codePointAt(0).toString(16)}_`)
