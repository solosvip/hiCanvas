// What a page is still at, in words, for a wait that it never let come to its end (steps.mjs's `still`): what moves,
// or what changed last (a MutationRecord). Runs in the page.
export function underWay(moves, change) {
  const name = e => e ? `<${[e.localName, e.dataset?.testid ?? e.getAttribute?.('class')].filter(Boolean).join(' ')}>` : '页面'
  if (moves.length) {
    return moves.slice(0, 3).map(one => `${name(one.effect?.target)} 还在动（${one.transitionProperty ?? one.animationName ?? '动画'}）`).join('、')
  }
  if (!change) return '不知道在等什么'
  const at = change.target.nodeType === 1 ? change.target : change.target.parentElement
  return `${name(at)} 一直在变（${change.attributeName ?? { childList: '里面的东西', characterData: '里面的字' }[change.type]}）`
}
