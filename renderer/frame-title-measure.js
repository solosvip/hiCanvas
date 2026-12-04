// The title as the page lays it out (./text-view.js), shared with its measures.
// 2026-11-25 对照运行中的旧版画面测量：屏幕字号12、标题高28，左移7、底留4；24高的
// 浅色底，左右6内边距，系统UI字体。
export const FRAME_TITLE_TEXT = Object.freeze({ fontFamily: 'system-ui', fontSize: 12, textSpacingTrim: 'space-all', textAutospace: 'no-autospace' })
export const FRAME_TITLE_BOX = Object.freeze({ height: 24, display: 'flex', alignItems: 'center', borderRadius: 4 })
export const FRAME_TITLE_LABEL = Object.freeze({ padding: '0 6px', whiteSpace: 'pre', overflow: 'hidden', textOverflow: 'ellipsis' })

let node

// ADR0011 display-only exception, shared by the painted title and its editor.
// The caller adds its own inset; no DOM size enters saved shape geometry.
export function measureFrameTitle(text) {
  if (!node) {
    node = document.createElement('span')
    Object.assign(node.style, { position: 'fixed', visibility: 'hidden', contain: 'layout style paint', width: 'max-content', font: '12px system-ui', whiteSpace: 'pre', textSpacingTrim: 'space-all', textAutospace: 'no-autospace' })
  }
  node.textContent = text || 'Frame'
  document.body.append(node)
  try { return node.getBoundingClientRect().width + 12 }
  finally { node.remove() }
}
