// Every word the interface shows (ADR 0021), in one table, so that they are read and changed
// together: the 简体中文, the original; text-en.js has the English, part for part (#536), and
// parts take the words for the 界面语言 through language.js.
// Tools are named by the feature list's words where the old app's were unclear or doubled
// (便签, 荧光笔, 画框, 胶囊形, 斜四边形…), elsewhere by the plain word it also uses.
// The actions' names, by action, the same wherever they show (the quick buttons, the 操作 panel,
// the main menu, the right-click menu, 键盘快捷方式), by the feature list's names where the old
// app's were unclear or doubled (its 复制 ⌘D, 展开 ⇧F).
const actions = Object.freeze({
  undo: '撤销', redo: '重做', cut: '剪切', copy: '复制', paste: '粘贴', duplicate: '复制副本', delete: '删除', link: '编辑链接', group: '组合',
  ungroup: '解组', 'toggle-lock': '锁定/解锁', 'unlock-all': '全部解锁', flatten: '扁平化成图片', 'flip-x': '水平翻转', 'flip-y': '垂直翻转',
  pack: '紧凑排布', 'fit-frame': '画框适配内容', 'remove-frame': '移除画框', 'to-bookmark': '转成书签', 'to-embed': '转成嵌入',
  'auto-size': '自动大小',
})
export const uiText = Object.freeze({
  actions,
  toolbar: Object.freeze({ name: '工具', more: '更多', moreTools: '更多工具', handle: '拖动工具栏', lock: '切换工具锁定' }),
  // The minimal interface's one bar (#444); its tools are named as in tools below.
  minimal: Object.freeze({ name: '工具', undo: actions.undo, redo: actions.redo }),
  // The navigation at the bottom left, the button back to the content (#442) and the one out of
  // the pen's mode above it (#550); the moves of the view by the feature list's names for them.
  navigation: Object.freeze({
    name: '导航', zoom: percentage => `缩放 — ${percentage}`, minimap: '切换小地图', back: '返回内容', exitPen: '退出手写笔模式',
    actions: Object.freeze({ 'zoom-in': '放大', 'zoom-out': '缩小', 'reset-zoom': '恢复 100%', 'fit-all': '适合全部内容', 'fit-selection': '适合所选' }),
  }),
  // The quick buttons at the top left and the 操作 panel (#439), by the feature list's names.
  quickActions: Object.freeze({
    name: '快捷操作', undo: actions.undo, redo: actions.redo, delete: actions.delete, duplicate: actions.duplicate, actions: '操作',
    panel: Object.freeze({
      'align-left': '左对齐', 'align-center-horizontal': '水平居中', 'align-right': '右对齐', 'stretch-x': '水平拉伸',
      'align-top': '顶对齐', 'align-center-vertical': '垂直居中', 'align-bottom': '底对齐', 'stretch-y': '垂直拉伸',
      'distribute-x': '水平分布', 'distribute-y': '垂直分布', 'stack-x': '水平堆排', 'stack-y': '垂直堆排',
      'reorder-back': '置于最后', 'reorder-backward': '后移一层', 'reorder-forward': '前移一层', 'reorder-front': '置于最前',
      'rotate-counterclockwise': '逆时针旋转', 'rotate-clockwise': '顺时针旋转', link: actions.link, group: actions.group, ungroup: actions.ungroup,
    }),
  }),
  // The main menu (#457): the words of its own, the plain ones the old app uses (#434); its actions'
  // rows are named above, its 视图 rows are the navigation's.
  mainMenu: Object.freeze({
    name: '菜单', edit: '编辑', view: '视图', exportAll: '全部导出为', embed: '创建嵌入', media: '上传媒体文件',
    copyAs: '复制为', exportAs: '导出为', selectAll: '选中全部', transparent: '透明', oldEditor: '换回旧编辑器',
  }),
  // 偏好 in the main menu and the button 专注模式 leaves (#458): the old app's words, except two it
  // put wrongly, which say what they do: its 选择换行 chooses only what the box goes all round
  // (环绕选择), its 降低灵敏度 takes away the animations (减少动画).
  preferences: Object.freeze({
    name: '偏好', snapMode: '始终吸附', toolLock: '工具锁定', grid: '显示网格', wrapMode: '环绕选择', focusMode: '专注模式', edgeScrolling: '边缘滚动',
    dynamicSize: '动态尺寸', pasteAtCursor: '粘贴至光标处', accessibility: '辅助功能', reduceMotion: '减少动画', shortcuts: '键盘快捷方式',
    enhancedAccessibility: '增强辅助功能模式', inputDevice: '输入设备', auto: '自动（触摸板）', trackpad: '触摸板', mouse: '鼠标', invertZoom: '反转鼠标缩放',
    theme: '主题', light: '浅色模式', dark: '暗黑模式', system: '系统', leaveFocus: '切换专注模式', language: '语言',
  }),
  // 键盘快捷方式 (#459): its groups and the words of its rows named nowhere else; the old dialog's
  // plain words, except where they were wrong: its 飞涨 (the zoom tool), 指针向下 (the comma key,
  // which presses the pointer), 转换 (what turns, flips and lines up shapes), 强调 (高亮); its 调整形状样式,
  // which only takes the focus to the style panel (转到样式面板); and its 重复形状, which says the selection again
  // for a screen reader (重复播报, #498).
  shortcuts: Object.freeze({
    name: '键盘快捷方式', close: '关闭',
    groups: Object.freeze({ tools: '工具', preferences: '偏好', edit: '编辑', view: '视图', transform: '变换', text: '文本格式', accessibility: '辅助功能' }),
    pointerDown: '模拟按下指针', darkMode: '切换暗黑模式', grid: '切换网格', zoomTool: '缩放工具', contextMenu: '打开右键菜单', stylePanel: '转到样式面板',
    formats: Object.freeze({
      bold: '粗体', italic: '斜体', code: '代码', highlight: '高亮', strike: '删除线', link: '链接', heading: '标题', orderedList: '有序列表',
      bulletList: '项目符号列表',
    }),
    selectNext: '选择下一个形状', selectToward: '按方向选择形状', enterLeave: '进入/离开容器', pan: '平移视图', nudge: '移动形状', nudgeFar: '快速移动形状',
    rotate: Object.freeze({
      clockwise: '顺时针旋转形状', 'clockwise-fine': '顺时针旋转形状（微调）', counterclockwise: '逆时针旋转形状',
      'counterclockwise-fine': '逆时针旋转形状（微调）',
    }),
    enlarge: '放大形状', shrink: '缩小形状', repeat: '重复播报',
  }),
  // For screen readers (#498), as the old interface's on 2026-12-06: the button that takes the keys to the
  // board, the status region and what it says of the selection, each kind by the old one's word (a group,
  // which the old one left unnamed, 组合).
  screenReader: Object.freeze({
    skip: '将焦点移至画布', region: '状态', many: count => `已选择 ${count} 个形状`,
    one: ({ label, name, position, total }) => `${label ? `${label}, ` : ''}${name}${position ? `. ${position} / ${total}` : ''}`,
    kinds: Object.freeze({
      rectangle: '矩形', ellipse: '椭圆形', triangle: '三角形', diamond: '菱形', pentagon: '五边形', hexagon: '六边形', octagon: '八边形', star: '星形',
      rhombus: '菱形', 'rhombus-2': '左侧菱形', oval: '卵形', trapezoid: '梯形', 'arrow-right': '向右箭头', 'arrow-left': '向左箭头',
      'arrow-up': '向上箭头', 'arrow-down': '向下箭头', 'x-box': 'X 框', 'check-box': '复选框', cloud: '云', heart: '心',
      frame: '框架', note: '便笺', text: '文本', arrow: '箭头', line: '直线', draw: '画笔', highlight: '高亮', image: '图像', video: '视频',
      embed: '嵌入', bookmark: '书签', group: '组合',
    }),
  }),
  // The style panel at the top right (#441): each control is named by its group and its choice,
  // as 「颜色 — 蓝色」. The fills by how they look, where the old app's words (半填充, 实心) did not say.
  stylePanel: Object.freeze({
    name: '样式', color: '颜色', opacity: '不透明度', fill: '填充', dash: '线型', size: '尺寸', moreFills: '更多填充',
    // A slider's or a choice's name, the style's and what is chosen.
    opacityAt: percent => `不透明度 — ${percent}%`, chosen: (style, choice) => `${style} — ${choice}`,
    font: '字体', align: '对齐', verticalAlign: '上下对齐', geo: '形状', arrowKind: '路径', arrowheads: '箭头', arrowheadStart: '起点',
    arrowheadEnd: '终点', spline: '线形',
    // What each font button shows, in its font.
    fontSample: 'Aa',
    colors: Object.freeze({
      black: '黑色', grey: '灰色', 'light-violet': '浅紫色', violet: '紫色', blue: '蓝色', 'light-blue': '浅蓝色', yellow: '黄色', orange: '橙色',
      green: '绿色', 'light-green': '浅绿色', 'light-red': '浅红色', red: '红色',
    }),
    fills: Object.freeze({ none: '无', semi: '底色', solid: '浅色', pattern: '斜线', 'lined-fill': '浅色加斜线', fill: '实色' }),
    dashes: Object.freeze({ draw: '手绘', dashed: '虚线', dotted: '点线', solid: '实线' }),
    sizes: Object.freeze({ s: '小', m: '中', l: '大', xl: '特大' }),
    fonts: Object.freeze({ draw: '手写', sans: '无衬线', serif: '衬线', mono: '等宽' }),
    aligns: Object.freeze({ start: '靠左', middle: '居中', end: '靠右' }),
    verticalAligns: Object.freeze({ start: '靠上', middle: '居中', end: '靠下' }),
    // The shapes not on the toolbar; the others are named as there.
    geos: Object.freeze({ pentagon: '五边形', octagon: '八边形', 'rhombus-2': '反斜四边形', trapezoid: '梯形' }),
    arrowKinds: Object.freeze({ arc: '弧线', elbow: '折线' }),
    heads: Object.freeze({ none: '无', arrow: '箭头', triangle: '三角', square: '方块', dot: '圆点', diamond: '菱形', inverted: '倒三角', bar: '竖线' }),
    splines: Object.freeze({ line: '折线', cubic: '曲线' }),
    // The AI frame's part (C05): the old one's words, which say what they do.
    aiFrame: Object.freeze({ name: 'AI 框尺寸', size: '尺寸', ratio: '比例', w: 'AI 框宽度', h: 'AI 框高度', lock: '锁定宽高比例', unlock: '解除宽高比例锁定' }),
  }),
  // The right-click menu (#440): its two menus named nowhere else; 编辑 is the main menu's.
  contextMenu: Object.freeze({ arrange: '排列', reorder: '层级' }),
  // The toolbar over a chosen image (#443): the plain words the old one uses, its description's
  // field asking in words of its own; the crop's proportions by the feature list's (F15), each with
  // its proportion.
  imageToolbar: Object.freeze({
    name: '图片', replace: '替换', crop: '裁剪', download: '下载原图', alt: '替代文本', altMark: '文', altField: '描述这张图片…', done: '确定',
    zoom: '缩放', aspect: '纵横比',
    aspects: Object.freeze({ original: '原比例', square: '正方形 1:1', circle: '圆形 1:1', landscape: '横向 4:3', portrait: '纵向 3:4', wide: '宽屏 16:9' }),
    // The annotation buttons' words (#443), the old app's own (Cowart's): each one's name, and what
    // its hint says while sending, once sent and when it was not.
    annotations: Object.freeze({
      edit: Object.freeze({ idle: '按标注修改', sending: '正在按标注生成', sent: '已提交修改任务', error: '提交失败，请重试' }),
      html: Object.freeze({ idle: '按标注生成网页', sending: '正在提交 Html 生成请求', sent: '已提交 Html 生成请求', error: '提交失败，请重试' }),
    }),
  }),
  // The video's toolbar (#443): its other words are the image toolbar's.
  videoToolbar: Object.freeze({ name: '视频', altField: '描述这段视频…' }),
  // The toolbar over a web page or film hiCanvas made (#443), named as the old one's, and its 导出:
  // the button, its menu and how it says an export goes, in the old one's words.
  webToolbar: Object.freeze({
    name: 'AI 网页工具栏',
    annotations: Object.freeze({
      edit: Object.freeze({ idle: '按标注修改', sending: '按标注修改中', sent: '按标注修改已完成', error: '按标注修改失败，请重试' }),
      image: Object.freeze({ idle: '按标注生图', sending: '按标注生图中', sent: '按标注生图已完成', error: '按标注生图失败，请重试' }),
    }),
  }),
  filmToolbar: Object.freeze({ name: 'AI 影片工具栏' }),
  slidesToolbar: Object.freeze({
    name: 'AI 幻灯片工具栏', present: '演示幻灯片',
    annotations: Object.freeze({ edit: Object.freeze({ idle: '按标注修改', sending: '按标注修改中', sent: '按标注修改已发送', error: '按标注修改失败，请重试' }) }),
  }),
  // A slide set's show (#447), the old one's words; a set saved under the old English name is called by the Chinese one, as there.
  slidesShow: Object.freeze({
    name: 'AI 幻灯片演示器', close: '关闭演示页', pages: '翻页控制', previous: '上一页', next: '下一页', play: '播放', leave: '退出播放',
    list: '幻灯片页面预览', jump: n => `跳转到第 ${n} 页`, page: n => `第 ${n} 页`, preview: n => `第 ${n} 页预览`, counter: (at, of) => `${at} / ${of}`,
    empty: '把图片或网页草稿拖入 AI 幻灯片后即可演示。', loading: '正在加载…', deck: saved => !saved || saved === 'AI Slides' ? 'AI 幻灯片' : saved,
  }),
  // 创建嵌入 (#443), as the old dialog's words on 2026-12-06; each service by its own name.
  embedDialog: Object.freeze({
    name: '创建嵌入', titled: service => `创建嵌入 — ${service}`, close: '关闭', url: 'URL', placeholder: 'https://example.com',
    hint: '粘贴网站 URL 创建嵌入。', invalid: '我们无法从该 URL 创建嵌入。', back: '返回', cancel: '取消', create: '创建',
  }),
  // 编辑链接 (#443), as the old dialog's words on 2026-12-06.
  linkDialog: Object.freeze({
    name: actions.link, close: '关闭', url: 'URL', placeholder: 'https://example.com', hint: '链接将在新标签页中打开。', invalid: '链接必须是有效 URL。',
    cancel: '取消', submit: '继续', clear: '清除',
  }),
  // The panel under a chosen AI image frame (#447), the old one's words.
  generationPanel: Object.freeze({
    name: 'AI 图片生成', model: '生图模型', loading: '加载模型…', noModel: '请添加生图模型', reference: '参考图', choose: '选择参考图',
    preview: n => `参考图 ${n}`, remove: n => `移除参考图 ${n}`, prompt: '自定义 prompt', placeholder: '描述你想生成的图片',
    send: '发送生成请求', generate: '生成', generating: '生成中', sending: '正在生成，请稍候…', sent: '已提交生成任务', failed: '发送失败，请重试。',
    notPicture: '请选择图片文件。', tooMany: n => `最多支持 ${n} 张参考图。`,
    // The AI web page frame's own words (#447 part 2), where they differ.
    page: Object.freeze({
      name: 'AI 网页生成', prompt: '自定义提示词', placeholder: '描述你想生成的网页', send: '发送草稿请求', generate: '发送', generating: '处理中',
      waiting: '等待连接', sending: '正在发送', sent: '请求已保存',
    }),
    // The AI film frame's (#447 part 2): its own words over the web page frame's, its styles (each its
    // name and what it is good for, in the old one's order) and its length.
    film: Object.freeze({
      name: 'AI 影片生成', placeholder: '描述影片内容、镜头和节奏，默认 15 秒', send: '发送影片生成请求', styles: '影片风格',
      length: '时长', seconds: '秒', lengthName: '影片时长（秒）',
    }),
    // An empty AI slide set's (#447 part 3): its own words over the web page frame's, and how many pages.
    slides: Object.freeze({
      name: 'AI 幻灯片生成', prompt: '自定义幻灯片提示词', placeholder: '描述你想生成的幻灯片，或将图片和网页放进幻灯片…',
      send: '发送幻灯片生成请求', pages: '页数', pagesName: '幻灯片页数', count: n => `${n} 页`, custom: '自定义', customName: '自定义幻灯片页数',
    }),
    filmStyles: Object.freeze({
      'product-launch': ['产品发布', '材质、镜头与产品亮点'], 'kinetic-type': ['动态文字', '字形变换与节拍排版'],
      'abstract-physics': ['抽象物理', '碰撞、弹性与连续形变'], 'editorial-story': ['叙事短片', '分镜叙事与纸感拼贴'],
      'data-flow': ['数据流', '粒子、路径与信息可视化'],
    }),
  }),
  pageEdit: Object.freeze({ start: '编辑文本', done: '完成编辑', saving: '正在保存网页内容', failed: '网页内容保存失败，请重试' }),
  exportMenu: Object.freeze({
    name: '导出', formats: '导出格式', film: '导出为影片', image: '导出为图片', html: '导出为 HTML',
    sending: '正在导出', rendering: percent => `正在渲染影片 ${percent}%`, sent: '导出完成', failed: '导出失败，请重试',
    online: addresses => `导出完成；${addresses.length} 项在线资源需要联网：${addresses.join('，')}`,
  }),
  tools: Object.freeze({
    annotation: '标注', select: '选择', hand: '手形', 'ai-image': 'AI 图片', 'ai-draft': 'AI 网页', 'ai-film': 'AI 影片', 'ai-slides': 'AI 幻灯片',
    asset: '媒体', draw: '画笔', eraser: '橡皮', text: '文本', arrow: '箭头', note: '便签', line: '直线', highlight: '荧光笔', laser: '激光笔', frame: '画框',
    rectangle: '矩形', ellipse: '椭圆形', triangle: '三角形', diamond: '菱形', hexagon: '六边形', oval: '胶囊形', rhombus: '斜四边形', star: '星形',
    cloud: '云形', heart: '心形', 'x-box': '叉号框', 'check-box': '勾号框',
    'arrow-left': '左向块箭头', 'arrow-up': '上向块箭头', 'arrow-down': '下向块箭头', 'arrow-right': '右向块箭头',
  }),
})
