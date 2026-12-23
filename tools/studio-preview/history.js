import { atom } from '@tldraw/state'
import { executeCanvasCommands, recordCanvasTransaction, redoCanvasTransaction, undoCanvasTransaction } from '../../engine/index.js'

// The preview's board kept in memory, as the local service keeps a saved one, with each step told in words
// for the list of what was done. The product's service keeps the steps without their words.
const kinds = Object.freeze({
  image: '图片',
  frame: '画框',
  text: '文字',
  geo: '形状',
  note: '便签',
  arrow: '箭头',
  line: '线条',
  draw: '画笔',
  highlight: '荧光笔',
  group: '编组',
  video: '视频',
  embed: '网页',
  bookmark: '链接',
})
export const kindWord = record =>
  record.meta?.cowartAiImageHolder
    ? 'AI 图片框'
    : record.meta?.cowartAiFilmHolder
      ? 'AI 影片框'
      : record.meta?.cowartAiDraftHolder
        ? 'AI 网页框'
        : record.meta?.cowartAiSlides
          ? 'AI 幻灯片'
          : (kinds[record.type] ?? '内容')
const shapes = records => Object.values(records ?? {}).filter(record => (Array.isArray(record) ? record[1] : record)?.typeName === 'shape')
const spaced = word => (/^[A-Za-z]/.test(word) ? ` ${word}` : word)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function tell({ added, updated, removed }) {
  const [came, went, moved] = [shapes(added), shapes(removed), shapes(updated)]
  const filled = moved.find(([one, other]) => !same(one.meta?.studioMade, other.meta?.studioMade))
  if (filled) return `${filled[0].meta.studioMade ? '重做了' : '做好了'}${spaced(kindWord(filled[1]).replace('框', ''))}`
  if (came.length && went.length) return went.length === 1 && went[0].meta?.cowartAiImageHolder ? '画好了 AI 图片' : '换了内容'
  if (came.length)
    return came.length > 1 ? `放了 ${came.length} 样东西` : came[0].meta?.studioFrom ? '放上改好的图' : `加了${spaced(kindWord(came[0]))}`
  if (went.length) return went.length > 1 ? `删了 ${went.length} 样东西` : `删了${spaced(kindWord(went[0]))}`
  if (!moved.length) return '改了设置'
  const [[from, to]] = moved,
    what = moved.length > 1 ? `${moved.length} 样东西` : kindWord(to),
    a = from.meta?.studioMarks ?? [],
    b = to.meta?.studioMarks ?? []
  if (moved.some(([one, other]) => one.meta?.studioSent !== other.meta?.studioSent)) return '标注发给了智能体'
  if (!same(a, b)) return a.length < b.length ? `标注了第 ${b.at(-1).n} 处` : a.length > b.length ? '去掉一处标注' : '改了标注'
  if (from.meta?.studioName !== to.meta?.studioName || (from.type === 'frame' && from.props.name !== to.props.name)) return `${kindWord(to)}改名`
  if (from.isLocked !== to.isLocked) return `${to.isLocked ? '锁定' : '解锁'}${what}`
  if (from.opacity !== to.opacity) return to.opacity === 0 ? `隐藏${what}` : from.opacity === 0 ? `显示${what}` : `${what}改透明度`
  if (from.parentId !== to.parentId) return `${what}换了位置`
  if (from.index !== to.index) return `${what}换了上下顺序`
  if (from.props.assetId !== to.props.assetId) return '换了图片'
  if (!same(from.props.crop, to.props.crop)) return '裁剪图片'
  if (!same(from.props.richText, to.props.richText) || from.props.text !== to.props.text) return '改了文字'
  if (from.props.w !== to.props.w || from.props.h !== to.props.h || from.props.scale !== to.props.scale) return `${what}改大小`
  if (from.rotation !== to.rotation) return `转动${what}`
  if (from.x !== to.x || from.y !== to.y) return `移动${what}`
  return `${what}改样式`
}

export function memoryBoard(snapshot) {
  let saved = snapshot,
    revision = 0,
    history
  const steps = atom('studio steps', { list: [], at: 0 })
  const accept = result => {
    saved = result.snapshot
    revision++
    return { ...result, revision: String(revision) }
  }
  const move =
    (turn, by) =>
    ({ expectedRevision, actor }) => {
      if (expectedRevision !== String(revision)) throw Object.assign(new Error('画板刚被改过。'), { code: 'conflict' })
      const result = turn(saved, history, actor)
      history = result.history
      steps.set({ ...steps.get(), at: steps.get().at + by })
      return accept(result)
    }
  return {
    steps,
    snapshot: () => saved,
    transport: {
      read: async () => ({ snapshot: saved, revision: String(revision) }),
      subscribe: () => () => {},
      async commit({ commands, actor }) {
        const result = executeCanvasCommands(saved, commands),
          { list, at } = steps.get()
        history = recordCanvasTransaction(history, actor, result.changes)
        if (shapes(result.changes.added).length || shapes(result.changes.updated).length || shapes(result.changes.removed).length) {
          const label = tell(result.changes)
          steps.set({
            list: [...list.slice(0, at), { id: `step-${revision + 1}`, label, at: Date.now(), kind: /标注/.test(label) ? 'mark' : 'board' }],
            at: at + 1,
          })
        }
        return accept(result)
      },
      undo: move(undoCanvasTransaction, -1),
      redo: move(redoCanvasTransaction, 1),
    },
  }
}
