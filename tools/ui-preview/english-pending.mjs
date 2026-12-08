// Where Chinese is still expected in English (#539), until the ticket named brings the English
// (spec #536): areas of the page, and sentences another layer says wherever they show (the local
// service's, the content channel's). Chinese found there is listed apart and does not fail the
// check; words cut off or sticking out there still do. A ticket that brings its English takes its
// lines out. Since #548 released the language, both lists stay empty (language-check.test.mjs).
const areas = {}
const sentences = {
}
export const pending = Object.freeze({ areas: Object.values(areas).join(', '), sentences: Object.values(sentences).flat() })
