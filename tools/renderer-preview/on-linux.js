// These checks run on the cloud's Linux machines (#893); what opens the page says so before it loads (tools/webkit-page.mjs).
// What is left out there is the system's, not the board's, and after a merge the same checks run on a Mac with all of it:
// - letters the app has no font for (emoji, kana, hangul, Hebrew, Arabic, rare characters): each system draws them with
//   fonts of its own, and the widths the model keeps for them are a Mac's;
// - the first frame of a video that never was on the page: there it has none to draw.
export const onLinux = () => globalThis.__HICANVAS_LINUX__ === true

const systems = new RegExp([
  '[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufefc]', '[\\u3040-\\u30ff\\uff61-\\uff9f]', '[\\u1100-\\u11ff\\uac00-\\ud7af]',
  '[\\u{20000}-\\u{3ffff}]', '\\p{Extended_Pictographic}', '\\p{Emoji_Modifier}', '[\\u200d\\ufe0f]',
].join('|'), 'gu')

// `text` as it can be compared here: whole on a Mac, without the system's letters on Linux.
export const ownLetters = text => onLinux() ? text.replace(systems, '') : text
export const comparable = text => ownLetters(text) === text

// How far a line may be from the model's width for that alone: FreeType has each letter's width in 64ths of a pixel.
export const rounding = text => onLinux() ? [...text].length / 64 : 0
