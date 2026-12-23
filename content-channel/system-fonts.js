// The old kernel and the system's WebKit read the three "system font" names differently, so a page written
// for one is laid out anew by the other (#848): the old one did not know -apple-system, and drew
// BlinkMacSystemFont and system-ui with PingFang's Chinese and the system's Latin. What is shown is
// rewritten by the table below; what is saved or handed out keeps the author's spelling.
//
//   one font list in the page's CSS        中文界面                                  英文界面
//   -apple-system, then other fonts        -apple-system → a name no machine has     the same
//   -apple-system, the only font           the same, and sans-serif after it         the same as above
//   with BlinkMacSystemFont or system-ui   our two families go in front              untouched, but:
//   BlinkMacSystemFont, the only one       the same, and system-ui after them        system-ui goes in front
//
// Every addition is a spelling of ours, so taking it out again gives the page back byte for byte.
const LATIN = 'hicanvas-system', CHINESE = 'hicanvas-chinese'
const UNKNOWN = 'hicanvas-no-apple-system'
const ADDED = { joined: `${LATIN},${CHINESE},`, ui: 'system-ui,hicanvas-ui,', sans: ',hicanvas-sans,sans-serif' }

// Our two families: the system's Latin, then PingFang for Chinese, which is slanted for italic. The system's italic
// goes by a name only at the regular weight; the others are left to the names that follow (an italic face that
// cannot be found keeps the upright one from being slanted for it).
const face = (family, source, rest) => `@font-face{font-family:${family};src:local("${source}");${rest}}`
const chinese = 'U+2E80-2FDF,U+3000-30FF,U+31C0-9FFF,U+F900-FAFF,U+FE30-FE4F,U+FF00-FFEF'
// The face the old kernel took for each weight. PingFang's Medium comes 2 % wider here in the sizes of a page's text.
const pingfang = [['100', 'Ultralight'], ['200 300', 'Thin'], ['400', 'Regular'], ['500;size-adjust:98%', 'Medium'], ['600 900', 'Semibold']]
export const SYSTEM_FONT_FACES = [
  face(LATIN, 'System Font', 'font-weight:100 900'),
  face(LATIN, 'System Font Regular Italic', 'font-weight:400;font-style:italic'),
  ...['100 399', '401 900'].map(weights => face(LATIN, 'hicanvas-none', `font-weight:${weights};font-style:italic`)),
  ...pingfang.map(([weight, name]) => face(CHINESE, `PingFangSC-${name}`, `font-weight:${weight};unicode-range:${chinese}`)),
].join('')

// Whether a face of a page's document.fonts is one of these, not its author's: it goes by the name alone. That one
// cannot be loaded says nothing of the page: a computer may lack the font, and two are never found (#888).
const families = new Set([LATIN, CHINESE])
export const systemFontFace = ({ family }) => families.has(family.replace(/^(["'])(.*)\1$/, '$2'))

const QUOTE = `(?:"|'|&quot;|&#39;|&apos;)`
// -apple-system and BlinkMacSystemFont also written in quotes; a quoted "system-ui" is a font of that name.
const named = name => `${QUOTE}${name}${QUOTE}|(?<![\\w"'&;-])${name}(?![\\w"'-])`
const APPLE = named('-apple-system'), BLINK = named('BlinkMacSystemFont'), UI = '(?<![\\w"\'-])system-ui(?![\\w"\'-])'
const first = new RegExp(`${APPLE}|${BLINK}|${UI}`)
const apple = new RegExp(APPLE), blink = new RegExp(BLINK), ui = new RegExp(UI)

function shownList(list, language) {
  const zh = language === 'zh-cn'
  if (blink.test(list) || ui.test(list)) {
    // The new kernel has no BlinkMacSystemFont: system-ui stands for it.
    const known = apple.test(list) || ui.test(list) ? list : list.replace(blink, name => ADDED.ui + name)
    return zh ? known.replace(first, name => ADDED.joined + name) : known
  }
  if (!apple.test(list)) return list
  const alone = zh && !list.includes(',')
  return list.replace(apple, name => name.replace('-apple-system', UNKNOWN) + (alone ? ADDED.sans : ''))
}

// Only where a font list can stand: font, font-family and custom properties, outside comments, strings,
// url() and @font-face.
const STRING = `"(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'`
const ENTITY_STRING = '&quot;(?:(?!&quot;)[\\s\\S])*&quot;|&#39;(?:(?!&#39;)[\\s\\S])*&#39;|&apos;(?:(?!&apos;)[\\s\\S])*&apos;'
const SKIP = `\\/\\*[\\s\\S]*?\\*\\/|@font-face\\s*\\{[^}]*\\}|url\\([^)]*\\)|${STRING}`
const VALUE = `(?:${STRING}|${ENTITY_STRING}|&(?!quot;|#39;|apos;)|[^;{}"'&])*`
const DECLARATION = new RegExp(`(${SKIP})|((?:^|[{;]|\\*\\/)\\s*(?:font-family|font|--[\\w-]+)\\s*:)(${VALUE})`, 'gi')

export const shownCss = (css, language) =>
  css.replace(DECLARATION, (all, skipped, property, value) => skipped ? all : property + shownList(value, language))
export const shownFontList = shownList

// Also after the engine has written a declaration out again, with spaces after its commas.
const spelled = text => new RegExp(text.replaceAll(',', ',\\s*'), 'g')
const OURS = [[spelled(ADDED.joined), ''], [spelled(ADDED.ui), ''], [spelled(ADDED.sans), ''], [new RegExp(UNKNOWN, 'g'), '-apple-system']]
export const writtenFonts = text => OURS.reduce((out, [ours, written]) => out.replace(ours, written), text)
