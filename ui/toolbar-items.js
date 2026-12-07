import {
  AppWindow, ArrowBigDown, ArrowBigLeft, ArrowBigRight, ArrowBigUp, ArrowUpRight, Circle, Clapperboard, Cloud, Diamond, Eraser, Frame, Hand,
  Heart, Hexagon, Highlighter, ImagePlus, ImageUp, MessageSquareText, MousePointer2, Pencil, Presentation, Slash, Square, SquareCheck,
  SquareX, Star, StickyNote, Triangle, Type,
} from 'lucide-react'
import { Laser, Oval, Rhombus } from '../renderer/icons.js'
import { unmasked } from './kit/index.js'

// The bottom toolbar's buttons in the old one's order (read off it on 2026-12-04, #438), the
// drag handle apart: each with its icon (DESIGN.md「图标」), its name (text.js) and the button
// it hands the editor (`interaction.pressToolbarButton`): a tool, with its shape for the geometry
// tool, or the choice of pictures and videos. Ids are the old toolbar's: a tool's, a shape's or
// 'asset' for media, none the same. 标注 is only clicked, as the old one is, never dragged out.
// The product's own tools, 标注 and the AI ones, have their icons drawn as SVG, unmasked, as the old one's.
const tool = (toolId, icon) => ({ id: toolId, icon, button: { toolId } })
const shape = (geo, icon) => ({ id: geo, icon, button: { toolId: 'geo', geo } })
const separator = id => ({ id, separator: true })
// Named where they show, by the 界面语言's `tools` (ui/language.js).
const named = item => item.separator ? item : { ...item, button: Object.freeze(item.button) }

export const toolbarItems = Object.freeze([
  { ...tool('annotation', unmasked(MessageSquareText)), labelled: true, clickOnly: true },
  separator('separator-ai'),
  tool('select', MousePointer2),
  tool('hand', Hand),
  tool('ai-image', unmasked(ImagePlus)),
  tool('ai-draft', unmasked(AppWindow)),
  tool('ai-film', unmasked(Clapperboard)),
  tool('ai-slides', unmasked(Presentation)),
  separator('separator-draw'),
  { id: 'asset', icon: ImageUp, button: { media: true } },
  tool('draw', Pencil),
  tool('eraser', Eraser),
  tool('text', Type),
  tool('arrow', ArrowUpRight),
  tool('note', StickyNote),
  shape('rectangle', Square),
  shape('ellipse', Circle),
  shape('triangle', Triangle),
  shape('diamond', Diamond),
  shape('hexagon', Hexagon),
  shape('oval', Oval),
  shape('rhombus', Rhombus),
  shape('star', Star),
  shape('cloud', Cloud),
  shape('heart', Heart),
  shape('x-box', SquareX),
  shape('check-box', SquareCheck),
  shape('arrow-left', ArrowBigLeft),
  shape('arrow-up', ArrowBigUp),
  shape('arrow-down', ArrowBigDown),
  shape('arrow-right', ArrowBigRight),
  tool('line', Slash),
  tool('highlight', Highlighter),
  tool('laser', Laser),
  tool('frame', Frame),
].map(item => Object.freeze(named(item))))

// The buttons a product shows: those of the tools its editor allows (`interaction.tools`).
export const allowedItems = (items, tools) => items.filter(item => item.separator || item.button.media || tools.includes(item.button.toolId))

// Which button stands for the editor's current tool: the shape's, for the geometry tool.
export const currentItemId = state => state.toolId === 'geo' ? state.creation.geo : state.toolId
