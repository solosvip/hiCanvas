// The legacy interface's icons by the names tldraw gives them, each one of Lucide or one
// drawn to its rules in renderer/icons.js (DESIGN.md「图标」, #359). Which names show,
// and where, was read from the running legacy interface on 2026-12-03. tldraw shows an
// icon as a mask of the picture at its address, so each becomes a data address.
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter,
  AlignHorizontalSpaceAround, AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter, AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd, AlignVerticalJustifyStart, AlignVerticalSpaceAround, ArrowBigDown, ArrowBigLeft, ArrowBigRight, ArrowBigUp,
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, Bold, Bookmark, BringToFront, Check, ChevronDown, ChevronLeft, ChevronRight,
  ChevronUp, Circle, CircleCheck, CircleDashed, CircleQuestionMark, CircleX, ClipboardCheck, ClipboardCopy, Cloud, Code, Copy,
  CornerDownRight, Crop, Diamond, Dot, Download, Ellipsis, EllipsisVertical, Eraser, ExternalLink, Frame, GripVertical, Group, Hand,
  Heading, Heart, Hexagon, Highlighter, ImageOff, ImageUp, Info, Italic, LayoutGrid, Link, List, Lock, LockOpen, Maximize2, Menu, MessageCircle,
  Minimize2, Minus, MousePointer2, Octagon, Pencil, Pentagon, Plus, Redo2, RefreshCw, RotateCcw, RotateCw, Scan, ScanText, SendToBack,
  Share, Slash, Spline, Square, SquareCheck, SquareX, Star, StickyNote, StretchHorizontal, StretchVertical, Strikethrough, TextAlignCenter,
  TextAlignEnd, TextAlignStart, ToggleLeft, ToggleRight, Trash2, Triangle, TriangleAlert, Type, Underline, Undo2, Ungroup, Unplug,
  UserRoundCheck, UserRoundPlus, WifiOff, X, ZoomIn, ZoomOut,
} from 'lucide'
import {
  ArrowArc, ArrowheadBar, ArrowheadDiamond, ArrowheadDot, ArrowheadSquare, ArrowheadTriangle, ArrowheadTriangleInverted, ColorSwatch,
  DashDotted, DashDraw, FillFill, FillLinedFill, FillNone, FillPattern, FillSolid, Laser, Oval, Rhombus, RhombusLeft, SizeExtraLarge,
  SizeLarge, SizeMedium, SizeSmall, SplineLine, Trapezoid, iconMarkup, svgAddress,
} from '../../renderer/icons.js'

const tools = {
  'tool-pointer': MousePointer2, 'tool-hand': Hand, 'tool-pencil': Pencil, 'tool-eraser': Eraser, 'tool-arrow': ArrowUpRight,
  'tool-text': Type, 'tool-note': StickyNote, 'tool-frame': Frame, 'tool-line': Slash, 'tool-highlight': Highlighter,
  'tool-laser': Laser, 'tool-media': ImageUp, 'tool-screenshot': Scan,
}
const shapes = {
  'geo-rectangle': Square, 'geo-ellipse': Circle, 'geo-oval': Oval, 'geo-triangle': Triangle, 'geo-diamond': Diamond,
  'geo-pentagon': Pentagon, 'geo-hexagon': Hexagon, 'geo-octagon': Octagon, 'geo-star': Star, 'geo-heart': Heart, 'geo-cloud': Cloud,
  'geo-x-box': SquareX, 'geo-check-box': SquareCheck, 'geo-rhombus': Rhombus, 'geo-rhombus-2': RhombusLeft, 'geo-trapezoid': Trapezoid,
  'geo-arrow-left': ArrowBigLeft, 'geo-arrow-up': ArrowBigUp, 'geo-arrow-down': ArrowBigDown, 'geo-arrow-right': ArrowBigRight,
}
// The label of a shape is aligned as text is, so both use the same icons.
const styles = {
  color: ColorSwatch, 'fill-none': FillNone, 'fill-semi': Copy, 'fill-solid': FillSolid, 'fill-fill': FillFill, 'fill-pattern': FillPattern,
  'fill-lined-fill': FillLinedFill, 'dash-draw': DashDraw, 'dash-solid': Circle, 'dash-dashed': CircleDashed, 'dash-dotted': DashDotted,
  'size-small': SizeSmall, 'size-medium': SizeMedium, 'size-large': SizeLarge, 'size-extra-large': SizeExtraLarge,
  'text-align-left': TextAlignStart, 'text-align-center': TextAlignCenter, 'text-align-right': TextAlignEnd,
  'horizontal-align-start': TextAlignStart, 'horizontal-align-middle': TextAlignCenter, 'horizontal-align-end': TextAlignEnd,
  'vertical-align-start': AlignVerticalJustifyStart, 'vertical-align-middle': AlignVerticalJustifyCenter, 'vertical-align-end': AlignVerticalJustifyEnd,
  'arrowhead-none': Minus, 'arrowhead-arrow': ArrowRight, 'arrowhead-triangle': ArrowheadTriangle, 'arrowhead-triangle-inverted': ArrowheadTriangleInverted,
  'arrowhead-square': ArrowheadSquare, 'arrowhead-dot': ArrowheadDot, 'arrowhead-diamond': ArrowheadDiamond, 'arrowhead-bar': ArrowheadBar,
  'arrow-arc': ArrowArc, 'arrow-elbow': CornerDownRight, 'spline-line': SplineLine, 'spline-cubic': Spline, mixed: Ellipsis,
}
const actions = {
  'align-left': AlignStartVertical, 'align-center-horizontal': AlignCenterVertical, 'align-right': AlignEndVertical,
  'align-top': AlignStartHorizontal, 'align-center-vertical': AlignCenterHorizontal, 'align-bottom': AlignEndHorizontal,
  'distribute-horizontal': AlignHorizontalDistributeCenter, 'distribute-vertical': AlignVerticalDistributeCenter,
  'stack-horizontal': AlignHorizontalSpaceAround, 'stack-vertical': AlignVerticalSpaceAround,
  'stretch-horizontal': StretchHorizontal, 'stretch-vertical': StretchVertical,
  'bring-forward': ArrowUp, 'bring-to-front': BringToFront, 'send-backward': ArrowDown, 'send-to-back': SendToBack,
  group: Group, ungroup: Ungroup, 'rotate-ccw': RotateCcw, 'rotate-cw': RotateCw, duplicate: Copy, trash: Trash2, undo: Undo2, redo: Redo2,
  crop: Crop, alt: ScanText, download: Download, link: Link, edit: Pencil, lock: Lock, unlock: LockOpen, pack: LayoutGrid,
}
const text = {
  bold: Bold, italic: Italic, strike: Strikethrough, underline: Underline, code: Code, bulletList: List, list: List, heading: Heading,
  highlight: Highlighter,
}
const chrome = {
  menu: Menu, 'dots-vertical': EllipsisVertical, 'dots-horizontal': Ellipsis, 'drag-handle-dots': GripVertical, check: Check,
  'check-circle': CircleCheck, 'cross-2': X, 'cross-circle': CircleX, 'warning-triangle': TriangleAlert, 'info-circle': Info,
  'question-mark-circle': CircleQuestionMark, 'help-circle': CircleQuestionMark, 'question-mark': CircleQuestionMark,
  'external-link': ExternalLink, 'zoom-in': ZoomIn, 'zoom-out': ZoomOut, 'reset-zoom': Scan, plus: Plus, minus: Minus,
  'chevron-left': ChevronLeft, 'chevron-right': ChevronRight, 'chevron-up': ChevronUp, 'chevron-down': ChevronDown,
  'chevrons-ne': Maximize2, 'chevrons-sw': Minimize2, 'arrow-left': ArrowLeft, 'arrow-cycle': RefreshCw, 'toggle-on': ToggleRight,
  'toggle-off': ToggleLeft, bookmark: Bookmark, broken: ImageOff, 'clipboard-copy': ClipboardCopy, 'clipboard-copied': ClipboardCheck,
  comment: MessageCircle, corners: Scan, disconnected: Unplug, dot: Dot, follow: UserRoundPlus, following: UserRoundCheck,
  'status-offline': WifiOff, 'share-1': Share,
}

export const interfaceIcons = Object.freeze({ ...tools, ...shapes, ...styles, ...actions, ...text, ...chrome })

// Kept as tldraw draws them: the four font samples show each typeface itself, which a
// line icon cannot; the new interface shows them as text in the real fonts.
export const keptInterfaceIcons = Object.freeze(['font-draw', 'font-sans', 'font-serif', 'font-mono'])

export function interfaceIconUrls() {
  return Object.fromEntries(Object.entries(interfaceIcons).map(([name, icon]) => [name, svgAddress(iconMarkup(icon))]))
}
