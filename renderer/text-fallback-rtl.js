// DOM calibration, macOS / Chromium 148, 2026-11-30: the system faces Chromium
// falls back to for Hebrew and Arabic. Advances are 1/64 px at 96 px, so one em
// is 6144. Draw and sans share a face, serif has its own Hebrew, and mono gives
// every letter one cell (upright only for Arabic). Marks add no width.
import { FALLBACK_UNITS } from './text-fallback.js'

const EM = 6144, CELL = 0.6 * EM
const hebrewLetters = 'אבגדהוזחטיךכלםמןנסעףפץצקרשת'
const hebrew = {
  'sans/400': [3963, 3459, 2625, 3078, 4374, 1965, 2091, 4374, 3957, 1950, 3243, 3513, 3276, 4305, 4251, 1914, 2538, 4083, 3690, 3219, 3516, 2985, 3531, 4092, 3132, 4401, 4263],
  'sans/700': [4026, 3708, 2856, 3450, 4572, 2289, 2598, 4500, 3993, 2226, 3279, 3474, 3420, 4428, 4062, 2265, 2727, 4275, 3849, 3504, 3654, 3177, 3606, 4236, 3354, 4419, 4416],
  'serif/400': [2958, 2796, 2061, 2574, 2895, 1713, 1758, 2928, 2922, 1638, 2778, 2658, 2652, 3117, 2982, 1686, 1872, 2919, 2790, 2790, 2706, 2964, 2826, 2910, 2880, 3750, 3072],
  'serif/400/italic': [2937, 2685, 1971, 2565, 2922, 1620, 1560, 2892, 2937, 1485, 2688, 2523, 2640, 2904, 2889, 1569, 1716, 2835, 2697, 2646, 2634, 2736, 2757, 2730, 2751, 3807, 2913],
  'serif/700': [3237, 2820, 2253, 2853, 3147, 1833, 1950, 3099, 3252, 1908, 2811, 2742, 2673, 3141, 3276, 2001, 1941, 2937, 3117, 3027, 2808, 3468, 3162, 2967, 2850, 4230, 3183],
  'serif/700/italic': [3180, 2871, 2319, 2697, 3147, 1896, 1977, 3144, 3168, 1722, 2748, 2706, 2724, 2958, 3231, 1872, 1974, 2802, 3120, 2997, 2787, 3384, 2991, 2787, 2880, 4158, 3093],
}
// Arabic letters take one of four joined forms: isolated, initial, medial, final.
const arabicLetters = 'بتثجحخسشصضطظعغفقكلمنهيئپچکگیىاأإآدذرزوؤةژء'
const arabic = {
  400: [3931, 1822, 1821, 3935, 3931, 1822, 1821, 3935, 3931, 1822, 1821, 3935, 3589, 3774, 3773, 3211, 3589, 3774, 3773, 3211, 3589, 3774, 3773, 3211, 5608, 4538, 4523, 5549, 5608, 4538, 4523, 5549, 6817, 5677, 5690, 6816, 6817, 5677, 5690, 6816, 3667, 3666, 3679, 3666, 3667, 3666, 3679, 3666, 3589, 2872, 2604, 2886, 3589, 2872, 2604, 2886, 4814, 2216, 2215, 4813, 3370, 2216, 2215, 3369, 3347, 2724, 2751, 3277, 2920, 1430, 1429, 2919, 2500, 2697, 2696, 2499, 3278, 1822, 1821, 3277, 2153, 3197, 2604, 1980, 3936, 1822, 1821, 4291, 3936, 1822, 1821, 4094, 3931, 1822, 1821, 3935, 3589, 3774, 3773, 3211, 4325, 2724, 2751, 4324, 4325, 2724, 2751, 4324, 3936, 1822, 1821, 4094, 3936, 1822, 1821, 4094, 1798, 1797, 1796, 1797, 1798, 1797, 1796, 1797, 1798, 1797, 1796, 1797, 1798, 1797, 1796, 1797, 2506, 2505, 2504, 2505, 2506, 2505, 2504, 2505, 2506, 2505, 2504, 2505, 2506, 2505, 2504, 2505, 2411, 2411, 2399, 2399, 2411, 2411, 2399, 2399, 2153, 2152, 1979, 1980, 2506, 2505, 2504, 2505, 1928, 1927, 1926, 1927],
  700: [4656, 2522, 2537, 4622, 4656, 2522, 2537, 4622, 4656, 2522, 2537, 4622, 4217, 4627, 4623, 4066, 4217, 4627, 4623, 4066, 4217, 4627, 4623, 4066, 6481, 5044, 5043, 6460, 6481, 5044, 5043, 6460, 7786, 6283, 6287, 7816, 7786, 6283, 6287, 7816, 4170, 4158, 4157, 4158, 4170, 4158, 4157, 4158, 3667, 3483, 3340, 3338, 3667, 3483, 3340, 3338, 5325, 2516, 2549, 5255, 4131, 2516, 2549, 4147, 3734, 2872, 2893, 3583, 3353, 2002, 1993, 3266, 2714, 3199, 3187, 2705, 3525, 2522, 2537, 3505, 2814, 3877, 3265, 2555, 4503, 2522, 2537, 4902, 4503, 2522, 2537, 4902, 4656, 2522, 2537, 4622, 4217, 4627, 4623, 4066, 4370, 2872, 2893, 4388, 4370, 2872, 2893, 4388, 4503, 2522, 2537, 4902, 4503, 2522, 2537, 4902, 1798, 1797, 1949, 1949, 1798, 1797, 1949, 1949, 1798, 1797, 1949, 1949, 1798, 1797, 1949, 1949, 2695, 2694, 2707, 2708, 2695, 2694, 2707, 2708, 2653, 2652, 2662, 2663, 2653, 2652, 2662, 2663, 3336, 3336, 3343, 3344, 3336, 3336, 3343, 3344, 2814, 2813, 2554, 2555, 2653, 2652, 2662, 2663, 2659, 2658, 2657, 2658],
}
const digits = { 400: { '٠': 3228, '١': 3228, '٢': 3228, '٣': 3228, '٤': 3228, '٥': 3228, '٦': 3228, '٧': 3228, '٨': 3228, '٩': 3228, '۰': 2845, '۱': 2845, '۲': 3228, '۳': 3228, '۴': 3261, '۵': 3261, '۶': 3261, '۷': 3234, '۸': 3228, '۹': 3228, '،': 1798, '؛': 1798, '؟': 2153, '٪': 3228, '٫': 3228, '٬': 3228 }, 700: { '٠': 3334, '١': 3334, '٢': 3334, '٣': 3334, '٤': 3334, '٥': 3334, '٦': 3334, '٧': 3334, '٨': 3334, '٩': 3334, '۰': 3334, '۱': 3334, '۲': 3334, '۳': 3334, '۴': 3334, '۵': 3334, '۶': 3334, '۷': 3334, '۸': 3334, '۹': 3334, '،': 1798, '؛': 1798, '؟': 2153, '٪': 3228, '٫': 3228, '٬': 3228 } }
const kashida = 1248
// Only these letters do not connect to the letter after them.
const rightJoining = new Set('اأإآدذرزوؤةژ'), nonJoining = new Set('ء')
const before = { 400: new Set('بتثحخسشصضطظعغفكمهاأآدذةء'), 700: new Set('بتثسشصضطظفكمهاأآدذةء') }
const beforeJoined = new Set('تثجحخسشصضطظعغفقلمنهئ')
const kern = { 'ر': 561, 'و': 450, 'ز': 339, 'ؤ': 339 }, kernBeforeKaf = { 'ر': 811, 'و': 700, 'ز': 561, 'ؤ': 561 }

// Kerning after an open tail and the few ligatures of the fallback face; a full
// sweep of all 5893 letter pairs in every joining context leaves nothing else.
function pairAdjustment(a, b, joinedBefore, joinedAfter, weight) {
  if (kern[a] && !(weight === 700 && joinedBefore && 'وؤ'.includes(a))) {
    if ('رزوؤ'.includes(b)) return a === 'ر' ? -228 : a === 'و' ? -61 : 0
    if (b === 'إ') return kern[a] - (a === 'ر' ? 5 : 6)
    if (b === 'ك' && joinedAfter) return -kernBeforeKaf[a]
    return (joinedAfter ? beforeJoined : before[weight]).has(b) ? -kern[a] : 0
  }
  if (a === 'ل' && 'اأإآ'.includes(b)) return joinedBefore ? 362 : weight === 700 ? b === 'آ' ? -723 : b === 'إ' ? 83 : -517 : 0
  if (a === 'ل' && b === 'م' && joinedAfter && !joinedBefore) return weight === 700 ? -2378 : -1835
  if ('بتني'.includes(a) && b === 'ن' && joinedBefore && !joinedAfter) return weight === 700 ? -704 : -640
  return 0
}

export const isHebrew = cluster => hebrewLetters.includes(cluster[0])
export const isArabic = cluster => cluster[0] === 'ـ' || arabicLetters.includes(cluster[0]) || cluster[0] in digits[400]

export function hebrewAdvance(cluster, font, weight, style) {
  if (font === 'mono') return CELL * FALLBACK_UNITS / EM
  const key = font === 'serif' ? `serif/${weight}${style === 'italic' ? '/italic' : ''}` : `sans/${weight}`
  return hebrew[key][hebrewLetters.indexOf(cluster[0])] * FALLBACK_UNITS / EM
}

// A word is measured as one unit: the width of a letter depends on whether its
// neighbours connect to it.
export function arabicAdvance(clusters, font, weight, style) {
  const chars = clusters.map(cluster => cluster[0]), cell = font === 'mono' && style !== 'italic'
  const joins = (i, next) => i >= 0 && next < chars.length && (chars[i] === 'ـ' || arabicLetters.includes(chars[i]) && !rightJoining.has(chars[i]) && !nonJoining.has(chars[i])) && (chars[next] === 'ـ' || arabicLetters.includes(chars[next]) && !nonJoining.has(chars[next]))
  let width = 0
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i], joinedBefore = joins(i - 1, i), joinedAfter = joins(i, i + 1)
    if (cell) {
      if (chars.slice(i, i + 4).join('') === 'الله') i += 3
      else if (char === 'ل' && 'اأإآ'.includes(chars[i + 1] || ' ')) i++
      width += CELL
      continue
    }
    if (char === 'ـ') { width += kashida; continue }
    if (char in digits[weight]) { width += digits[weight][char]; continue }
    width += arabic[weight][arabicLetters.indexOf(char) * 4 + (joinedBefore ? joinedAfter ? 2 : 3 : joinedAfter ? 1 : 0)]
    if (i + 1 < chars.length && arabicLetters.includes(chars[i + 1])) width += pairAdjustment(char, chars[i + 1], joinedBefore, joins(i + 1, i + 2), weight)
    if (chars.slice(i, i + 3).join('') === 'لله' && !joinedBefore && !joins(i + 2, i + 3)) width += weight === 700 ? -1925 : -558
  }
  return width * FALLBACK_UNITS / EM
}
