import { uiText } from '../text.js'

// Everything the studio interface says (#946), 简体中文, the original; text-en.js has the English under
// the same names. The words are those of the approved prototype; where the default interface says the
// same thing the same way they are taken from its table (ui/text.js), not written again. Read through
// language.js.
const { tools, stylePanel, navigation, toolbar, imageToolbar } = uiText
const themes = Object.freeze({ light: '浅色', dark: '深色', system: '跟随系统' })

export const studioText = Object.freeze({
  // The tools at the foot of the board.
  dock: toolbar.name,
  tools: Object.freeze({
    select: tools.select, hand: '抓手', asset: '放图片', frame: tools.frame,
    rectangle: tools.rectangle, ellipse: '圆形', triangle: tools.triangle, diamond: tools.diamond, hexagon: tools.hexagon, star: tools.star,
    cloud: '云朵', heart: tools.heart, arrow: tools.arrow, line: tools.line,
    draw: tools.draw, highlight: tools.highlight, eraser: tools.eraser, laser: tools.laser, text: '文字', note: tools.note,
    'ai-image': tools['ai-image'], 'ai-draft': tools['ai-draft'], 'ai-film': tools['ai-film'], 'ai-slides': tools['ai-slides'],
  }),
  // What is chosen beside them for what is about to be drawn. Of words and notes it is a size, of the
  // rest a weight.
  color: stylePanel.color, weight: '粗细',
  colors: Object.freeze({ black: '墨黑', grey: '灰', red: '朱红', orange: '橙', yellow: '黄', green: '绿', blue: '蓝', violet: '紫' }),
  weights: Object.freeze({ s: '细', m: '中', l: '粗', xl: '特粗' }),
  sizes: stylePanel.sizes,
  fills: Object.freeze({ none: '不填', solid: '填实' }),
  // The bottom left.
  zoom: '缩放', zoomAt: navigation.zoom, minimap: '小地图', map: '小地图',
  zoomRows: Object.freeze({
    'zoom-in': navigation.actions['zoom-in'], 'zoom-out': navigation.actions['zoom-out'],
    'reset-zoom': '缩放到 100%', 'fit-all': '看全部内容', 'fit-selection': '看选中的',
  }),
  // What 专注模式 leaves.
  showTools: '显示工具',
  close: '关闭',
  // The top left (#947): the menu under the mark, then the boards.
  menu: Object.freeze({
    name: 'hiCanvas 菜单', boards: '所有画板', create: '新建画板', library: '图片结果库', models: '模型设置', edit: '编辑', view: '查看', theme: '外观',
    settings: '偏好设置', shortcuts: '键盘快捷键', duplicate: '再制一份', all: '全选', grid: '显示网格', snapMode: '对齐时吸附', themes,
  }),
  boards: Object.freeze({
    title: '所有画板', unnamed: '画板', rename: '改画板名字', renameShort: '改名', switch: '换一块画板', recent: '最近的画板', all: '查看全部', create: '新建画板',
    here: '正在看', count: n => n ? `${n} 样东西` : '空的', cancel: '取消', remove: '删除', removeTitle: name => `删除「${name}」？`,
    removeHint: '删了就不在列表里了，连着它的 AI 也不能再读写它，还没发出去的生图会停下。这台电脑上的作品文件会留着。',
  }),
  ago: Object.freeze({
    now: '刚刚', minutes: n => `${n} 分钟前`, hours: n => `${n} 小时前`, yesterday: '昨天', days: n => `${n} 天前`,
    date: (year, month, day) => `${year} 年 ${month} 月 ${day} 日`,
  }),
  library: Object.freeze({ title: '图片结果库', put: '放到画板上', download: '下载', none: '还没有图', noneHint: '在这块画板上生成的每一张都会收在这里' }),
  settings: Object.freeze({
    title: '设置', general: '通用', models: '模型', connection: 'AI 接入',
    theme: '外观', themeNote: '跟随系统时，白天浅色、夜里深色', themes, language: '界面语言', languageNote: '菜单、按钮和提示用哪种语言',
    wheel: '滚轮用来', wheelNote: '用鼠标的话，滚轮缩放更顺手', wheels: Object.freeze({ auto: '自动', trackpad: '平移', mouse: '缩放' }),
    snap: '对齐时吸附', snapNote: '拖动时靠近别的东西的边和中线会吸住', grid: '显示网格', gridNote: '在画板上铺一层点',
    motion: '少一点动效', motionNote: '面板和视角切换不再滑动',
    use: '用这个', using: '正在用', noKey: '没填密钥', edit: '改设置', drop: '删掉这个模型', dropShort: '删掉',
    dropHint: '它的设置和密钥会一起删掉，已经生成的图片留着', none: '还没有模型。加一个，就能在 AI 图片框里生图和改图。',
    modelsFoot: '密钥只存在这台电脑上。在这里改设置，不会去调用生图服务。', add: '添加模型', cancel: '取消', save: '保存',
    name: '名字', nameHint: '比如「公司的模型」', protocol: '接口格式', protocols: Object.freeze({ 'openai-images': 'OpenAI Images', gemini: 'Gemini' }),
    address: '接口地址', addressHint: 'https://',
    addressNotes: Object.freeze({ 'openai-images': '一般写到 /v1 为止，后面的会自动补上', gemini: '一般写到 /v1beta 为止，后面的会自动补上' }),
    model: '模型名', modelHint: '服务商给的模型标识', key: '密钥', keyHint: '把密钥贴进来；本机的服务可以不填', keyKept: '已经存好，不改就空着', clear: '清掉密钥',
  }),
  connection: Object.freeze({
    help: '复制接入指令，发给 Rex 或别的客户端里的 AI。它会读这台电脑上的说明，接好画板，再试一次通不通。',
    states: Object.freeze({
      installed: '技能放好了', conflict: '你改过的技能还留着，没有更新', checking: '正在看技能放好了没有…', missing: '技能还没放好', error: '没能看到技能放好了没有',
    }),
    copy: '复制接入指令', change: '换个目录', choose: '选目录', desktopOnly: '在 hiCanvas 桌面应用里才能复制接入指令。',
    foot: '技能跟着应用更新；找不到该放哪时由你选。AI 用应用自带的运行环境，不用另装 Node。',
  }),
  // The right-click menu (#949), where its words are not the default menu's.
  create: Object.freeze({ label: '在这里新建', text: '文字', picture: '放图片', ai: 'AI 图片', frame: '画框', note: '便签' }),
  export: Object.freeze({
    title: '导出', what: '导出什么', all: '整块画板', chosen: '选中的', format: '格式', background: '带底色', go: '导出',
  }),
  boardMenu: Object.freeze({
    order: '上下顺序', front: '移到最上', forward: '上移一层', backward: '下移一层', back: '移到最下', arrange: uiText.contextMenu.arrange,
    lock: '锁定', unlock: '解锁', copyImage: '复制为图片', copySvg: '复制为 SVG',
  }),
  // The bar over what is chosen (#948), as the approved prototype's words.
  bar: Object.freeze({
    name: '选中后的工具', more: '更多', named: (what, now) => `${what}：${now}`, mixed: '不一样',
    colour: stylePanel.color, colours: stylePanel.colors, fill: stylePanel.fill, fills: stylePanel.fills, opacity: stylePanel.opacity,
    weight: '粗细', weights: Object.freeze({ s: '细', m: '中', l: '粗', xl: '特粗' }), size: '大小', sizes: stylePanel.sizes,
    font: stylePanel.font, fonts: Object.freeze({ draw: '手写', sans: '黑体', serif: '宋体', mono: '等宽' }),
    align: stylePanel.align, aligns: stylePanel.aligns, upDown: stylePanel.verticalAlign, upDowns: stylePanel.verticalAligns,
    dash: stylePanel.dash, dashes: stylePanel.dashes, shape: stylePanel.geo, shapes: Object.freeze({ ...tools, ...stylePanel.geos }),
    arrows: stylePanel.arrowheads, heads: stylePanel.heads, from: stylePanel.arrowheadStart, to: stylePanel.arrowheadEnd,
    path: stylePanel.arrowKind, paths: stylePanel.arrowKinds, spline: '走线', splines: stylePanel.splines,
    replace: '换一张图', crop: imageToolbar.crop, done: '完成', ratio: '比例', reset: '还原',
    ratios: Object.freeze({ original: '原比例', square: '方形 1:1', circle: '圆形', landscape: '横 4:3', portrait: '竖 3:4', wide: '宽屏 16:9' }),
    zoom: imageToolbar.zoom, zoomIn: navigation.actions['zoom-in'], zoomOut: navigation.actions['zoom-out'],
    flipX: '左右翻转', flipY: '上下翻转', turn: '转 90°', download: imageToolbar.download,
    alt: imageToolbar.alt,
    arrange: '对齐', tidy: '整理', group: '编组', ungroup: '解组', merge: '合成一张图', fit: '贴合内容', unframe: '拆掉画框',
    count: n => `${n} 样`, export: '导出',
    rewrite: '改文字', present: '演示', replaceVideo: '换一个视频', downloadVideo: '下载视频',
  }),
  // Over an AI frame (#963): the line that says what to fill it with, what goes with it, and how it goes.
  make: Object.freeze({
    names: Object.freeze({ image: tools['ai-image'], page: tools['ai-draft'], film: tools['ai-film'], slides: tools['ai-slides'] }),
    hints: Object.freeze({ image: '画一张什么样的图', page: '做一个什么样的网页', film: '做一段什么样的影片', slides: '做一套讲什么的幻灯片' }),
    change: '想怎么改，再说一句', make: '生成', again: '重新生成', sending: '正在发出去',
    named: (what, now) => `${what}：${now}`, model: '模型', loading: '正在读模型', addModel: '添加模型',
    style: '风格', length: '时长', seconds: n => `${n} 秒`, pages: '页数', count: n => `${n} 页`, own: '自己填', size: '尺寸',
    states: Object.freeze({ queued: '排队中', running: '正在生成', pending: '已经交给 AI', working: 'AI 正在做', waiting: '等 AI 接上' }),
  }),
  // What is said over an empty board, or one dragged out of view (#949).
  hints: Object.freeze({
    away: '这里没有内容', back: '回到内容', title: '从一张图开始', text: '把图片拖进来，或者选一种方式',
    upload: '放图片', uploadNote: '拖进来，或从电脑选', library: '从结果库挑', libraryNote: '之前出过的图都在',
  }),
  // The slide show (#949); its other words are the default interface's.
  show: Object.freeze({ full: '全屏', unfull: '退出全屏', leave: '退出演示' }),
})
