// 2026-11-25 对照运行中的旧版画面测量：合成线、圆点及压力 0.1/0.5/1，
// 4x 相机、2x 截图；只观察像素和计算后的绘制属性，未读取 SVG 路径。
export const INK_WIDTHS = Object.freeze({ s: 3, m: 4.5, l: 6, xl: 11 })
export const HIGHLIGHT_WIDTHS = Object.freeze({ s: 20.16, m: 26.88, l: 40.32, xl: 49.28 })

// A stylus line's half width as a share of its size S, by pressure (#378). Read off the
// legacy editor's paths on 2026-12-04: a dot and a straight line at each pressure
// k/40 (k = 1…40) at S = 6.4; in between, straight interpolation. Below 1/40 it stays
// at the 1/40 value. 0.5 is exact (a dot's radius there is 3.663919189857866).
const PEN = [1.5655, 1.6814, 1.797, 1.912, 2.0266, 2.1406, 2.254, 2.3668, 2.479, 2.5906, 2.7014, 2.8116, 2.921, 3.0296, 3.1375,
  3.2445, 3.3507, 3.456, 3.5604, 3.663919189857866, 3.7665, 3.8681, 3.9687, 4.0683, 4.1669, 4.2645, 4.361, 4.4564, 4.5507, 4.6438,
  4.7359, 4.8268, 4.9165, 5.005, 5.0923, 5.1785, 5.2634, 5.347, 5.4294, 5.5106].map(v => v / 6.4)
export function penWidth(pressure) {
  const x = Math.min(40, Math.max(1, (Number.isFinite(pressure) ? pressure : 0.5) * 40)), i = Math.min(39, Math.floor(x))
  return PEN[i - 1] + (PEN[Math.min(39, i)] - PEN[i - 1]) * (x - i)
}
