import {
  AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, ArrowRight, Circle, CircleDashed, Copy, CornerDownRight, Minus,
  Octagon, Pentagon, Spline, TextAlignCenter, TextAlignEnd, TextAlignStart,
} from 'lucide-react'
import {
  ArrowArc, ArrowheadBar, ArrowheadDiamond, ArrowheadDot, ArrowheadSquare, ArrowheadTriangle, ArrowheadTriangleInverted, DashDotted, DashDraw,
  FillFill, FillLinedFill, FillNone, FillPattern, FillSolid, RhombusLeft, SizeExtraLarge, SizeLarge, SizeMedium, SizeSmall, SplineLine, Trapezoid,
} from '../renderer/icons.js'
import { toolbarItems } from './toolbar-items.js'

const heads = { none: Minus, arrow: ArrowRight, triangle: ArrowheadTriangle, square: ArrowheadSquare, dot: ArrowheadDot, diamond: ArrowheadDiamond,
  inverted: ArrowheadTriangleInverted, bar: ArrowheadBar }

// Each style choice's icon in the style panel (#441), those the old one shows, by style and choice.
// The shapes on the toolbar have its icons; the four that are only here are drawn the same way.
export const styleIcons = Object.freeze({
  fill: { none: FillNone, semi: Copy, solid: FillSolid, pattern: FillPattern, 'lined-fill': FillLinedFill, fill: FillFill },
  dash: { draw: DashDraw, dashed: CircleDashed, dotted: DashDotted, solid: Circle },
  size: { s: SizeSmall, m: SizeMedium, l: SizeLarge, xl: SizeExtraLarge },
  align: { start: TextAlignStart, middle: TextAlignCenter, end: TextAlignEnd },
  verticalAlign: { start: AlignVerticalJustifyStart, middle: AlignVerticalJustifyCenter, end: AlignVerticalJustifyEnd },
  geo: {
    ...Object.fromEntries(toolbarItems.filter(item => item.button?.geo).map(item => [item.id, item.icon])),
    pentagon: Pentagon, octagon: Octagon, 'rhombus-2': RhombusLeft, trapezoid: Trapezoid,
  },
  arrowKind: { arc: ArrowArc, elbow: CornerDownRight },
  arrowheadStart: heads,
  arrowheadEnd: heads,
  spline: { line: SplineLine, cubic: Spline },
})
