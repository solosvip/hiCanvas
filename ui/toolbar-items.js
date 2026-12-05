import {
  AppWindow, ArrowBigDown, ArrowBigLeft, ArrowBigRight, ArrowBigUp, ArrowUpRight, Circle, Clapperboard, Cloud, Diamond, Eraser, Frame, Hand,
  Heart, Hexagon, Highlighter, ImagePlus, ImageUp, MessageSquareText, MousePointer2, Pencil, Presentation, Slash, Square, SquareCheck,
  SquareX, Star, StickyNote, Triangle, Type,
} from 'lucide-react'
import { Laser, Oval, Rhombus } from '../renderer/icons.js'

// The bottom toolbar's buttons in the old one's order (read off it on 2026-12-04, #438), the
// drag handle apart: what each chooses, its icon (DESIGN.md「图标」) and its name. A button
// chooses a tool ({ toolId, geo } for a shape of the geometry tool) or, `media`, opens the
// choice of pictures and videos. Names follow the feature list's words where the old app's
// were unclear or doubled (便签, 荧光笔, 画框, 胶囊形, 斜四边形…), the rest are the old ones.
const tool = (toolId, icon, label) => ({ id: toolId, toolId, icon, label })
const shape = (geo, icon, label) => ({ id: geo, toolId: 'geo', geo, icon, label })
const separator = id => ({ id, separator: true })

export const toolbarItems = Object.freeze([
  { ...tool('annotation', MessageSquareText, '标注'), labelled: true },
  separator('separator-ai'),
  tool('select', MousePointer2, '选择'),
  tool('hand', Hand, '手形'),
  tool('ai-image', ImagePlus, 'AI 图片'),
  tool('ai-draft', AppWindow, 'AI 网页'),
  tool('ai-film', Clapperboard, 'AI 影片'),
  tool('ai-slides', Presentation, 'AI 幻灯片'),
  separator('separator-draw'),
  { id: 'asset', media: true, icon: ImageUp, label: '媒体' },
  tool('draw', Pencil, '画笔'),
  tool('eraser', Eraser, '橡皮'),
  tool('text', Type, '文本'),
  tool('arrow', ArrowUpRight, '箭头'),
  tool('note', StickyNote, '便签'),
  shape('rectangle', Square, '矩形'),
  shape('ellipse', Circle, '椭圆形'),
  shape('triangle', Triangle, '三角形'),
  shape('diamond', Diamond, '菱形'),
  shape('hexagon', Hexagon, '六边形'),
  shape('oval', Oval, '胶囊形'),
  shape('rhombus', Rhombus, '斜四边形'),
  shape('star', Star, '星形'),
  shape('cloud', Cloud, '云形'),
  shape('heart', Heart, '心形'),
  shape('x-box', SquareX, '叉号框'),
  shape('check-box', SquareCheck, '勾号框'),
  shape('arrow-left', ArrowBigLeft, '左向块箭头'),
  shape('arrow-up', ArrowBigUp, '上向块箭头'),
  shape('arrow-down', ArrowBigDown, '下向块箭头'),
  shape('arrow-right', ArrowBigRight, '右向块箭头'),
  tool('line', Slash, '直线'),
  tool('highlight', Highlighter, '荧光笔'),
  tool('laser', Laser, '激光笔'),
  tool('frame', Frame, '画框'),
].map(Object.freeze))

// The toolbar's own words.
export const toolbarText = Object.freeze({ toolbar: '工具', more: '更多', moreTools: '更多工具', handle: '拖动工具栏', lock: '切换工具锁定' })

// What a button hands the editor: the tool and shape it chooses.
export const choiceOf = item => item.geo ? { toolId: item.toolId, geo: item.geo } : { toolId: item.toolId }

// Which button stands for the editor's current tool: the shape's, for the geometry tool.
export const currentItemId = state => state.toolId === 'geo' ? state.creation.geo : state.toolId
