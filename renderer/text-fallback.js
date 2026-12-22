// DOM calibration, macOS / Chromium 148.0.7778.271, 2026-11-25; WebKit 26 matched it within
// 0.05px on 2026-12-16 except colour emoji, which have their own widths below (#709).
// Advances are 1/64 px at 24 px (1536 = one em). space-all removes the
// context-dependent punctuation pair compression; its pair table is empty.
import { isExtendedPictographic } from 'unicode-segmenter/emoji'

export const FALLBACK_UNITS = 1536
const punctuation = new Set([...'，。！？；：「」『』（）［］｛｝《》〈〉【】、・～'])

export function isColourEmoji(cluster) {
  const cp = cluster.codePointAt(0), emoji = isExtendedPictographic(cp) || cp >= 0x1f1e6 && cp <= 0x1f1ff
  return emoji && (/\ufe0f|\u200d/u.test(cluster) || cp >= 0x1f000)
}

// Apple Color Emoji in WebKit 26 (macOS 26) is one whole pixel width for every colour emoji, set
// by its tracking table and the same at 1x and 2x and in every face: the sizes at which it steps up
// a pixel from 4 px wide, then the size rounded from 29.5 px on. Measured 2026-12-16 (#709).
const webkitEmojiSteps = [3.5217, 4.2875, 5.0424, 5.7901, 6.5306, 7.264, 8, 8.7204, 9.4563, 10.2128, 10.9693, 11.7258,
  12.4823, 13.2388, 13.9953, 14.7518, 15.5083, 16.8066, 18.9594, 21.1923, 23.6886, 24.9693, 26.1083, 27.2614, 28.4288]
const emojiWidth = {
  webkit: size => size >= 29.4999 ? Math.floor(size + 0.5001) : 4 + webkitEmojiSteps.filter(step => size >= step).length,
  // Larger advances below 24px, rounded to whole pixels. Calibrated at 34 sizes in Chromium 148.
  chromium: size => Math.round(size <= 16 ? size * 1.25 : size < 24 ? size / 2 + 12 : size),
}

export function fallbackAdvance(cluster, { font, style, size = 24, engine = 'webkit', unknown = new Set() } = {}) {
  const cp = cluster.codePointAt(0)
  if (cluster === '𠀀') return font === 'sans' ? 725 : font === 'mono' ? 922 : font === 'serif' ? style === 'italic' ? 652 : 713 : 1076
  if (cluster === '𠮷') return 1536
  if (cluster === '❤') return font === 'mono' && style !== 'italic' ? 925 : 1398
  if (isColourEmoji(cluster)) return emojiWidth[engine](size) * FALLBACK_UNITS / size
  if (punctuation.has(cluster)) return 1536
  if (cp >= 0xac00 && cp <= 0xd7a3 || cp >= 0x1100 && cp <= 0x11ff) return font === 'serif' ? 1535 : 1329
  if (cp >= 0xff61 && cp <= 0xff9f) return 768
  if (cp >= 0x3040 && cp <= 0x30ff || cp >= 0x2e80 && cp <= 0x9fff || cp >= 0xff01 && cp <= 0xff60) return 1536
  // Unmeasured scripts and supplementary Han are not silently called calibrated.
  // Use one em per grapheme, and return that grapheme to the caller for review.
  unknown.add(cluster)
  return 1536
}
