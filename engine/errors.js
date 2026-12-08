export class CanvasEditError extends Error {
  // 输入错误与记录冲突由宿主分别翻译，编辑层不携带 HTTP 状态。An error in the editing layer's own
  // words (words.js) also keeps how to say it, `wording`, said where it is shown (ADR 0023); one only
  // a fault in the program makes keeps what went wrong in full, in English, as `detail`.
  constructor(message, code = 'invalid-input', options) {
    super(message, options)
    this.name = 'CanvasEditError'
    this.code = code
    if (options?.wording) this.wording = options.wording
    if (options?.detail) this.detail = options.detail
  }
}
