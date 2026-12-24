import { holdSmallPicture } from '../../renderer/index.js'
import { createBoards } from '../conversations/boards.js'
import { listImageResults } from '../conversations/results.js'
import { createImageModels } from '../image-models/models.js'
import { followSettingsModels } from './image-generation.js'
import { saveOriginal } from './save-original.js'
import { createStudioBoards } from './studio-boards.js'

// What the studio interface has of the app beside the board (#947; ui/studio/index.js says what each does): the boards,
// the image models, the pictures made for this board and the desktop app. The same data and the same work as the default
// interface's windows have (src/conversations/, src/image-models/). `own` is the host's (mount.js); `stop()` ends it.
export function createStudioApp({ document, logo, focusBoard, boardId, boardName, language, prepareNavigation, insertImage, onModelsChanged }) {
  const view = document.defaultView
  const boards = createStudioBoards(createBoards({ currentId: boardId, beforeLeaving: prepareNavigation, language, page: view }), { name: boardName })
  const models = createImageModels(), follow = followSettingsModels(onModelsChanged)
  const stop = models.subscribe(() => follow(models.get()))
  const save = ({ src }) => saveOriginal(document, { src, name: src.split('/').pop() })
  return {
    app: Object.freeze({
      boards, models, results: Object.freeze({ list: listImageResults, put: insertImage, save }),
      holdPicture: holdSmallPicture, connection: view.hiCanvasDesktop ?? null, logo, focusBoard,
    }),
    stop,
  }
}
