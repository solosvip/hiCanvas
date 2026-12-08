// Where Chinese is still expected in English (#539), until the ticket named brings the English
// (spec #536): areas of the page, and sentences another layer says wherever they show (the local
// service's, the content channel's). Chinese found there is listed apart and does not fail the
// check; words cut off or sticking out there still do. A ticket that brings its English takes its
// lines out; #548 releases the language only when both lists are empty.
const areas = {}
const sentences = {
  '#547 新建 AI 框时起的名字，读屏念出来的': ['AI 图片, Frame', 'AI 网页, Frame', 'AI 影片, Frame', 'AI 幻灯片, Frame'],
}
export const pending = Object.freeze({ areas: Object.values(areas).join(', '), sentences: Object.values(sentences).flat() })
