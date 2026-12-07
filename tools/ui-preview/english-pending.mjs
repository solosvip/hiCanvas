// Where Chinese is still expected in English (#539), until the ticket named brings the English
// (spec #536): areas of the page, and sentences another layer says wherever they show (the local
// service's, the content channel's). Chinese found there is listed apart and does not fail the
// check; words cut off or sticking out there still do. A ticket that brings its English takes its
// lines out; #548 releases the language only when both lists are empty.
const areas = {
  '#541 画板首页、设置、图片结果、模型设置、画板菜单': '.hc-model-dialog, .hc-board-home',
  '#545 渲染层的文字格式条': '[data-text-toolbar]',
}
const sentences = {
  '#544 本机服务说的话（含检查里模拟的服务回话）': ['请先在“设置”中添加并选择生图模型', '这个框已有请求在等 Agent'],
  '#545 内容通道的出错': ['内容实例请求失败'],
  '#545 渲染层的读屏名字（画布文字、形状链接、小地图）': ['编辑画布文字', '形状链接', '打开链接', '画板小地图'],
  '#547 新建 AI 框时起的名字，读屏念出来的': ['AI 图片, Frame', 'AI 网页, Frame', 'AI 影片, Frame', 'AI 幻灯片, Frame'],
}
export const pending = Object.freeze({ areas: Object.values(areas).join(', '), sentences: Object.values(sentences).flat() })
