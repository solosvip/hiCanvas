// Every word the interface shows (ADR 0021), in one table, so that they are read, changed and,
// once #434 settles which languages, put into others together; parts take theirs from here.
// Tools are named by the feature list's words where the old app's were unclear or doubled
// (便签, 荧光笔, 画框, 胶囊形, 斜四边形…), elsewhere by the plain word it also uses.
export const uiText = Object.freeze({
  toolbar: Object.freeze({ name: '工具', more: '更多', moreTools: '更多工具', handle: '拖动工具栏', lock: '切换工具锁定' }),
  tools: Object.freeze({
    annotation: '标注', select: '选择', hand: '手形', 'ai-image': 'AI 图片', 'ai-draft': 'AI 网页', 'ai-film': 'AI 影片', 'ai-slides': 'AI 幻灯片',
    asset: '媒体', draw: '画笔', eraser: '橡皮', text: '文本', arrow: '箭头', note: '便签', line: '直线', highlight: '荧光笔', laser: '激光笔', frame: '画框',
    rectangle: '矩形', ellipse: '椭圆形', triangle: '三角形', diamond: '菱形', hexagon: '六边形', oval: '胶囊形', rhombus: '斜四边形', star: '星形',
    cloud: '云形', heart: '心形', 'x-box': '叉号框', 'check-box': '勾号框',
    'arrow-left': '左向块箭头', 'arrow-up': '上向块箭头', 'arrow-down': '下向块箭头', 'arrow-right': '右向块箭头',
  }),
})
