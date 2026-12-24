import { atom } from '@tldraw/state'
import { executeCanvasCommands, plainTextDocument } from '../../engine/index.js'
import { createCanvasSnapshot } from '../../model/index.js'
import { memoryBoard } from './history.js'

// The preview's boards, all in memory: a set of 节气 posters, a cover, an app's screen, and new ones.
const jpeg = 'image/jpeg'
const asset = (id, name, src, w, h) => ({
  type: 'put',
  record: { id: `asset:${id}`, typeName: 'asset', type: 'image', props: { name, src, w, h, mimeType: jpeg, isAnimated: false }, meta: {} },
})
const image = (id, assetId, x, y, w, h) => ({
  type: 'create_shape',
  id: `shape:${id}`,
  shapeType: 'image',
  x,
  y,
  props: { assetId: `asset:${assetId}`, w, h },
})
const words = (id, x, y, text, props) => ({
  type: 'create_shape',
  id: `shape:${id}`,
  shapeType: 'text',
  x,
  y,
  props: { richText: plainTextDocument(text), font: 'sans', autoSize: true, ...props },
})

function starting(pictures) {
  const of = (key, id, x, y, w, h, name) => {
    const { scene } = pictures.info(pictures.startFile(id))
    return [asset(key, name ?? scene.name, pictures.startFile(id), scene.w, scene.h), image(key, key, x, y, w, h)]
  }
  return {
    jieqi: {
      name: '二十四节气 · 2027',
      commands: [
        words('heading', 0, -92, '二十四节气 · 四张主视觉', { size: 'l', color: 'black' }),
        ...of('lichun', 'lichun', 0, 0, 300, 400),
        ...of('dashu', 'dashu', 340, 0, 300, 400),
        ...of('bailu', 'bailu', 680, 0, 300, 400),
        ...of('daxue', 'daxue', 1020, 0, 300, 400),
        { type: 'create_shape', id: 'shape:refs', shapeType: 'frame', x: 0, y: 480, props: { w: 800, h: 376, name: '参考' } },
        ...of('photo', 'photo', 32, 512, 234, 312),
        ...of('app', 'app', 290, 512, 478, 299, '节气历 · 首页'),
        {
          type: 'create_shape',
          id: 'shape:brief',
          shapeType: 'note',
          x: 860,
          y: 492,
          props: { richText: plainTextDocument('四张一套，版式不变\n换景、换色、换字'), color: 'yellow', size: 's', font: 'sans' },
        },
      ],
      into: { 'shape:refs': ['shape:photo', 'shape:app'] },
    },
    cover: {
      name: '晨雾 · 竖版封面',
      commands: [
        ...of('photo', 'photo', 0, 0, 360, 480),
        words('cover', 420, 40, '进山的第一个早上', { size: 'xl', color: 'black' }),
        words('sub', 424, 120, '海拔 1400 米 · 六点零四分', { size: 's', color: 'grey' }),
      ],
    },
    app: { name: '节气历 App', commands: [...of('app', 'app', 0, 0, 640, 400, '节气历 · 首页'), ...of('lichun', 'lichun', 700, 0, 300, 400)] },
  }
}

const storeOf = board => {
  const snapshot = board.memory.snapshot()
  return snapshot.document?.store ?? snapshot.store
}

export function createBoards({ pictures }) {
  const empty = name => ({ name, commands: [], into: {} }),
    now = Date.now()
  function build(id, { name, commands, into = {} }, at) {
    let { snapshot } = commands.length ? executeCanvasCommands(createCanvasSnapshot(), commands) : { snapshot: createCanvasSnapshot() }
    const store = snapshot.document?.store ?? snapshot.store
    for (const [frame, ids] of Object.entries(into)) {
      const parent = store[frame]
      snapshot = executeCanvasCommands(
        snapshot,
        ids.map((one, i) => {
          const record = (snapshot.document?.store ?? snapshot.store)[one]
          return { type: 'put', record: { ...record, parentId: frame, x: record.x - parent.x, y: record.y - parent.y, index: `a${i + 1}` } }
        }),
      ).snapshot
    }
    return { id, name: atom(`name of ${id}`, name), memory: memoryBoard(snapshot), background: atom(`background of ${id}`, null), at, camera: null }
  }
  const start = starting(pictures),
    list = atom('studio boards', [
      build('jieqi', start.jieqi, now),
      build('cover', start.cover, now - 26 * 36e5),
      build('app', start.app, now - 75 * 36e5),
    ])
  let made = 0
  return {
    list,
    get: id => list.get().find(board => board.id === id),
    create() {
      const board = build(`board-${++made}`, empty(made > 1 ? `未命名画板 ${made}` : '未命名画板'), Date.now())
      list.set([board, ...list.get()])
      return board
    },
    copy(id) {
      const from = this.get(id),
        board = {
          id: `board-${++made}`,
          name: atom('name of a copy', `${from.name.get()} 副本`),
          memory: memoryBoard(from.memory.snapshot()),
          background: atom('background of a copy', from.background.get()),
          at: Date.now(),
          camera: from.camera,
        }
      list.set([board, ...list.get()])
      return board
    },
    remove(id) {
      list.set(list.get().filter(board => board.id !== id))
    },
    putBack(board) {
      if (!list.get().includes(board)) list.set([board, ...list.get()].sort((a, b) => b.at - a.at))
    },
    // How many things are on a board: every one, whether the small picture of it draws them or not.
    count: board => Object.values(storeOf(board)).filter(record => record.typeName === 'shape').length,
    // What a board looks like, small: its pictures and blocks where they lie.
    look(board) {
      const store = storeOf(board),
        records = Object.values(store).filter(record => record.typeName === 'shape' && record.opacity !== 0)
      const place = record => {
        let x = record.x,
          y = record.y
        for (let up = store[record.parentId]; up?.typeName === 'shape'; up = store[up.parentId]) {
          x += up.x
          y += up.y
        }
        return { x, y }
      }
      return records
        .filter(record => (record.props.w && record.type !== 'text') || record.type === 'note')
        .map(record => ({
          ...place(record),
          w: record.props.w ?? 200,
          h: record.props.h ?? 200,
          type: record.type,
          color: record.props.color,
          fill: record.props.fill,
          geo: record.props.geo,
          src: record.type === 'image' ? store[record.props.assetId]?.props.src : null,
        }))
        .sort((a, b) => (b.type === 'frame') - (a.type === 'frame'))
    },
  }
}
