import { holdSmallPicture } from '../../renderer/index.js'
import { createBoards } from '../conversations/boards.js'
import { listImageResults } from '../conversations/results.js'
import { createImageModels } from '../image-models/models.js'
import { followSettingsModels } from './image-generation.js'
import { saveOriginal } from './save-original.js'
import { createStudioBoards } from './studio-boards.js'

// What the studio interface has of the app beside the board (#947; ui/studio/index.js says what each does): the boards,
// the image models, the pictures made for this board and the desktop app, and `stand` for its theme and dock. The same data and the same work as the default
// interface's windows have (src/conversations/, src/image-models/). `own` is the host's (mount.js); `stop()` ends it.
export function createStudioApp({ document, logo, focusBoard, boardId, boardName, language, prepareNavigation, insertImage, onModelsChanged }) {
  const view = document.defaultView
  const boards = createStudioBoards(createBoards({ currentId: boardId, beforeLeaving: prepareNavigation, language, page: view }), { name: boardName })
  const models = createImageModels(), follow = followSettingsModels(onModelsChanged)
  const stop = models.subscribe(() => follow(models.get()))
  const save = ({ src }) => saveOriginal(document, { src, name: src.split('/').pop() })
  const beside = standBeside(document)
  return {
    app: Object.freeze({
      boards, models, results: Object.freeze({ list: listImageResults, put: insertImage, save }),
      holdPicture: holdSmallPicture, connection: view.hiCanvasDesktop ?? null, logo, focusBoard, stand: beside.stand,
    }),
    stop: () => { stop(); beside.stop() },
  }
}

// What of the editor's own stands outside the studio's root (#949): its short and long notices. They take the studio's
// theme and step aside with its dock, and a press on one is not a press beside a window that is open.
function standBeside(document) {
  const area = document.querySelector('.hicanvas-new-editor'), keep = event => event.stopPropagation()
  const lists = [...area.querySelectorAll(':scope > :is(.hicanvas-new-editor-toasts, .hicanvas-new-editor-alerts)')]
  for (const list of lists) list.addEventListener('pointerdown', keep)
  return {
    stand: ({ theme, shift }) => {
      if (theme !== undefined) area.dataset.canvasTheme = theme
      if (shift !== undefined) area.style.setProperty('--st-dock-shift', `${shift}px`)
    },
    stop: () => {
      for (const list of lists) list.removeEventListener('pointerdown', keep)
      delete area.dataset.canvasTheme
      area.style.removeProperty('--st-dock-shift')
    },
  }
}
