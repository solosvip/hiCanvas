import { readNavigation } from './navigation-scenario.mjs'
import { readQuickActions } from './quick-actions-scenario.mjs'
import { readMainMenu } from './main-menu-scenario.mjs'
import { readPreferences } from './preferences-scenario.mjs'

// The parts of the new editor's interface held to readings of the old one's, by name: the steps
// that read it (the same on both), the file the old one's readings are kept in, what shows once
// the page is ready, and what is left out of the comparison on purpose (`adjust`, given a
// reading and whether it is the old one's). Run by tools/renderer-preview/readings-check.mjs.
const ownWords = '（按自己的字，宽度不比）'
// Where a part's check is told its port: its lane's, when tools/run-native-checks.mjs runs it.
export const portVariable = name => `HICANVAS_${name.toUpperCase().replaceAll('-', '_')}_PORT`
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
  // (feature list, intentional differences). Esc after 编辑链接 closes the link's editing and leaves the object
  // chosen, where the old one's lets go of it too (#461): which is how the new one is seen to have
  // opened the editing, its own dialog to come (#443).
  'quick-actions': {
    name: '左上快捷按钮和操作面板', read: readQuickActions, readings: 'quick-actions-readings.json', ready: '[data-testid="quick-actions.undo"]', port: 43407,
    adjust: (reading, old) => {
      const turn = old && reading.three?.panel?.buttons.find(([id]) => id === 'rotate-ccw')
      if (turn) turn[5] = '⇧ ,'
      if (reading.outside) reading.outside[1] = '（焦点去向按各自的，不比）'
      const [lit] = old && reading.link?.[1] || []
      if (lit) for (const state of reading.link[1]) if (['delete', 'duplicate'].includes(state[0])) state.splice(1, 2, 1, lit[2])
    },
  },
  // The main menu (#457). 视图's rows are the navigation's words, and 复制副本, 组合, 解组 and
  // 扁平化成图片 the feature list's where the old ones' were unclear or doubled (#434): the menus
  // they are in are as wide as each one's words make them. 语言 and 键盘快捷方式 at the foot of the
  // old one come with their own tickets (#434, #459), so its foot is left out until then.
  // 恢复 100% leaves the old one open with the keys on the page; the new one closes as after any
  // other row and gives the keys back to its button (feature list, intentional differences), so
  // that is what it is held to.
  'main-menu': {
    name: '主菜单', read: readMainMenu, readings: 'main-menu-readings.json', ready: '[data-testid="main-menu.button"]', port: 43408,
    adjust: (reading, old) => {
      for (const menu of [reading.none?.['view-button'], reading.empty?.['view-button'], reading.one, reading.two, reading.group]) {
        if (menu) menu.width = ownWords
      }
      for (const top of [reading.none?.top, reading.empty?.top]) {
        if (!old || !top) continue
        top.rows = top.rows.filter(row => !['help menu language-button', 'keyboard-shortcuts-button'].includes(row[0]))
        // The foot of the rows kept: the last one's top and height (main-menu-scenario.mjs, rows).
        const foot = Math.max(...top.rows.map(row => row[5] + row[6]))
        top.lines = top.lines.filter(line => line[0] < foot)
        top.height = foot
      }
      if (old && reading.zoomReset) reading.zoomReset = [0, 'button', reading.zoomReset[2]]
    },
  },
  // 偏好 in the main menu and 专注模式 (#458). The old one's 调试模式, the ninth switch, is not part of
  // this product (ADR 0003): its row is taken out of the old readings, the rows and the separator
  // below it moved up by its place.
  preferences: {
    name: '偏好', read: readPreferences, readings: 'preferences-readings.json', ready: '[data-testid="main-menu.button"]', port: 43409,
    adjust: (reading, old) => {
      if (!old) return
      const debug = 8, menu = reading.menus?.['preferences-button']
      if (menu) {
        const step = menu.rows[debug][5] - menu.rows[debug - 1][5]
        menu.rows.splice(debug, 1)
        for (const row of menu.rows.slice(debug)) row[5] -= step
        for (const line of menu.lines) if (line[0] > menu.rows[debug - 1][5]) line[0] -= step
        menu.height -= step
      }
      const states = [...(reading.switches ?? []).map(press => press[2]), reading.remembered?.['preferences-button']]
      for (const rows of states) rows?.splice(debug, 1)
    },
  },
})
