import { readNavigation } from './navigation-scenario.mjs'
import { readQuickActions } from './quick-actions-scenario.mjs'

// The parts of the new editor's interface held to readings of the old one's, by name: the steps
// that read it (the same on both), the file the old one's readings are kept in, what shows once
// the page is ready, and what is left out of the comparison on purpose (`adjust`, given a
// reading and whether it is the old one's). Run by tools/renderer-preview/readings-check.mjs.
const ownWords = '（按自己的字，宽度不比）'
export const readingParts = Object.freeze({
  // The navigation and 返回内容 (#442). The zoom menu's rows take the feature list's names, so
  // the menu's width and its rows' are left out.
  navigation: {
    name: '导航', read: readNavigation, readings: 'navigation-readings.json', ready: '[data-testid="minimap.zoom-menu-button"]', port: 43406,
    adjust: reading => {
      const menu = reading.menu?.menu
      if (menu) {
        menu.box[2] = ownWords
        for (const row of menu.rows) row[3] = ownWords
      }
    },
  },
  // The quick buttons at the top left and the 操作 panel (#439). The old name of 逆时针旋转 leaves
  // out the comma of its keys (⇧ ,); the new one writes it. A click on the board that closes the
  // panel leaves the keys with the board, where the old one gives them back to the 操作 button
  // (feature list, intentional differences).
  'quick-actions': {
    name: '左上快捷按钮和操作面板', read: readQuickActions, readings: 'quick-actions-readings.json', ready: '[data-testid="quick-actions.undo"]', port: 43407,
    adjust: (reading, old) => {
      const turn = old && reading.three?.panel?.buttons.find(([id]) => id === 'rotate-ccw')
      if (turn) turn[5] = '⇧ ,'
      if (reading.outside) reading.outside[1] = '（焦点去向按各自的，不比）'
    },
  },
})
