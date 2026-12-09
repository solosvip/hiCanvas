import { uiText } from '../../ui/text.js'
import { readNavigation } from './navigation-scenario.mjs'
import { readQuickActions } from './quick-actions-scenario.mjs'
import { readMainMenu } from './main-menu-scenario.mjs'
import { adjustEditorSwitch, readEditorSwitch, walkEditorSwitch } from './editor-switch-scenario.mjs'
import { readPreferences } from './preferences-scenario.mjs'
import { readShortcutsDialog } from './shortcuts-dialog-scenario.mjs'
import { readContextMenu } from './context-menu-scenario.mjs'
import { readStylePanel } from './style-panel-scenario.mjs'
import { readImageToolbar } from './image-toolbar-scenario.mjs'
import { readVideoToolbar } from './video-toolbar-scenario.mjs'
import { adjustPageToolbar, readPageToolbar } from './page-toolbar-scenario.mjs'
import { adjustSlidesToolbar, readSlidesToolbar, slidesBoard } from './slides-toolbar-scenario.mjs'
import { generationBoard, readGenerationPanel } from './generation-panel-scenario.mjs'
import { draftBoard, readDraftPanel } from './draft-panel-scenario.mjs'
import { filmBoard, readFilmPanel } from './film-panel-scenario.mjs'
import { readSlidesPanel, slidesBoard as emptySlidesBoard } from './slides-panel-scenario.mjs'
import { adjustLinkDialog, readLinkDialog } from './link-dialog-scenario.mjs'
import { adjustFilmBar, readFilmBar } from './film-bar-scenario.mjs'
import { adjustScreenReader, readScreenReader, screenReaderBoard } from './screen-reader-scenario.mjs'
import { hostMenuBoard, readHostMenu } from './host-menu-scenario.mjs'
import { adjustSlidesShow, readSlidesShow } from './slides-show-scenario.mjs'
import { adjustEmbedDialog, readEmbedDialog } from './embed-dialog-scenario.mjs'

// The parts of the new editor's interface held to readings of the old one's, by name: the steps
// that read it (the same on both), the file the old one's readings are kept in, what shows once
// the page is ready, and what is left out of the comparison on purpose (`adjust`, given a
// reading, whether it is the old one's and the theme). Run by tools/renderer-preview/readings-check.mjs.
const ownWords = '（按自己的字，宽度不比）'
// The AI frame's part of the style panel (#441, C05), its places from its own top: what is above
// it differs, the old showing another tool's styles there (#435). In the dark the old one's field
// turns white while typed into, its words staying light, and its lock under the pointer takes the
// light theme's tile; this one keeps to the dark (阶段 5 决策页), which the old one's readings are
// held to instead.
function aiFromItsTop(ai, old, theme) {
  const top = ai.rest.box[1]
  const shift = value => {
    if (Array.isArray(value)) value.forEach(shift)
    else if (value && typeof value === 'object') {
      if (Array.isArray(value.box)) value.box[1] = Math.round((value.box[1] - top) * 64) / 64
      Object.entries(value).forEach(([key, inner]) => key !== 'box' && shift(inner))
    }
  }
  shift(ai)
  if (!old || theme !== 'dark') return
  ai.focused[0][0].field['background-color'] = 'rgb(32, 32, 37)'
  Object.assign(ai.lockHover, { 'background-color': 'rgba(255, 255, 255, 0.05)', color: 'rgb(249, 250, 251)' })
  ai.lockHover.icon.color = 'rgb(249, 250, 251)'
}
// The font buttons' faces (#441): the old one's are black squares, this one's a sample in each font.
const fontSample = '（字体按钮写字样，不比图标）'
// Where a part's check is told its port: its lane's, when tools/run-native-checks.mjs runs it.
export const portVariable = name => `HICANVAS_${name.toUpperCase().replaceAll('-', '_')}_PORT`
export const readingParts = Object.freeze({
  // The navigation and 返回内容 (#442). The zoom menu's rows take the feature list's names, so
  // the menu's width and its rows' are left out; so does 退出手写笔模式 (#550), where the old one
  // says 退出钢笔模式: its words are held to that name, its width to its own.
  navigation: {
    name: '导航', read: readNavigation, readings: 'navigation-readings.json', ready: '[data-testid="minimap.zoom-menu-button"]', port: 43406,
    adjust: (reading, old) => {
      const menu = reading.menu?.menu
      if (menu) {
        menu.box[2] = ownWords
        for (const row of menu.rows) row[3] = ownWords
      }
      const pen = reading.pen
      for (const look of [pen?.shown[1], pen?.hovered[0]]) {
        if (!look) continue
        look.box[2] = ownWords
        look.words.at[2] = ownWords
        if (old) look.words.text = uiText.navigation.exitPen
      }
      for (const [id, box] of pen?.far ?? []) {
        if (id === 'helper-buttons.exit-pen-mode') box[2] = ownWords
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
  // they are in are as wide as each one's words make them. 恢复 100% leaves the old one open with
  // the keys on the page; the new one closes as after any other row and gives the keys back to its
  // button (feature list, intentional differences), so that is what it is held to.
  'main-menu': {
    name: '主菜单', read: readMainMenu, readings: 'main-menu-readings.json', ready: '[data-testid="main-menu.button"]', port: 43408,
    adjust: (reading, old) => {
      for (const menu of [reading.none?.['view-button'], reading.empty?.['view-button'], reading.one, reading.two, reading.group, reading.fixedText,
        reading.frame]) {
        if (menu) menu.width = ownWords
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
  // 键盘快捷方式 (#459). Its look and how it opens and closes are the old one's. Which rows each
  // group has and their words are each one's own (the old one lists tldraw's tools, the new one
  // this product's; the unit test holds the rows to the editing layer's keys), so the first
  // group's height is too. Closed, the old one gives the focus back to its board, an element of
  // its own (role application) with a faint edge of its own; the new board takes its keys from
  // the window, with the focus on the page: the same for the keys, so that is what it is held to,
  // and what shows around the page is not read.
  'shortcuts-dialog': {
    name: '键盘快捷方式', read: readShortcutsDialog, readings: 'shortcuts-dialog-readings.json', ready: '[data-testid="main-menu.button"]', port: 43410,
    adjust: (reading, old) => {
      if (reading.dialog) reading.dialog.group[0][3] = ownWords
      for (const step of reading.steps ?? []) {
        if (old && step[2] === 'application') step[2] = 'body'
        if (step[2] === 'body') step[5] = '（页面本身，不读焦点框）'
      }
    },
  },
  // The board's right-click menu (#440). 编辑's and 排列's rows take the feature list's names, so
  // those menus' widths are left out, and with them where 排列's keys end within a pixel. On the
  // board once it is empty the old one draws the line of the group below 粘贴 though that group is
  // empty, along its bottom edge; the new one leaves an empty group out with its line (a difference
  // on purpose, the feature list's).
  'context-menu': {
    name: '右键菜单', read: readContextMenu, readings: 'context-menu-readings.json', ready: '[data-testid="main-menu.button"]', port: 43411,
    adjust: (reading, old) => {
      for (const name of ['one', 'two', 'group', 'fixedText']) {
        const edit = reading[name]?.['edit-button'], arrange = reading[name]?.['arrange-button']
        if (edit) edit.width = ownWords
        if (name !== 'two' || !arrange) continue
        arrange.width = ownWords
        for (const row of arrange.rows) if (typeof row[11] === 'number') row[11] = Math.round(row[11])
      }
      const empty = reading.empty?.[1]
      if (old && empty?.lines.at(-1)?.[0] === empty.height - 1) { empty.lines.pop(); empty.height -= 1 }
    },
  },
  // The style panel at the top right (#441). Its hints say each one's own words, so their text and
  // width, and with it where they start, are left out, as is the name of the button for more fills.
  // A press with the pointer leaves the keys with the board: the old one's board is an element of its
  // own (role application), the new one takes its keys from the window with the focus on the page.
  // The panel has the toolbar's shadows, whose farthest is of no colour in the dark (the old
  // toolbar's too); the old panel leaves that one out there. A shadow of no colour paints nothing,
  // so the panels' shadows are compared without one.
  'style-panel': {
    name: '样式面板', read: readStylePanel, readings: 'style-panel-readings.json', ready: '[data-testid="main-menu.button"]', port: 43412,
    adjust: (reading, old, theme) => {
      if (reading.ai) aiFromItsTop(reading.ai, old, theme)
      const pickers = reading.pickers ?? {}
      const panels = [...Object.values(reading.tools ?? {}), reading.after, reading.note?.after, pickers.geoAfter, pickers.arrowAfter, pickers.lineAfter,
        reading.enhanced?.panel, reading.chosen?.pen]
      for (const panel of panels) {
        if (!panel) continue
        panel['box-shadow'] = panel['box-shadow'].split(/, (?![^(]*\))/).filter(layer => !/^rgba\(\d+, \d+, \d+, 0\)/.test(layer)).join(', ')
        for (const control of panel.controls) if (control[0].startsWith('style.font.')) control.splice(6, 2, fontSample, fontSample)
      }
      for (const [, hint] of Object.values(reading.hover ?? {})) {
        if (hint) Object.assign(hint, { text: ownWords, at: [ownWords, hint.at[1], ownWords, hint.at[3]] })
      }
      for (const button of [reading.more?.[5], reading.note?.vertical?.[5]]) if (button) button.label = ownWords
      // 增强辅助功能模式's headings name the rows in this one's words, as its buttons do.
      for (const heading of reading.enhanced?.headings ?? []) heading.text = ownWords
      // The pickers' buttons say their own words: the shape's names are the toolbar's, as in the old.
      for (const key of ['kind', 'start', 'end', 'spline']) {
        const look = pickers[key]?.[4]
        if (look) look.label = ownWords
        if (look?.words) look.words.text = ownWords
      }
      if (reading.text?.[1]) Object.assign(reading.text[1], { text: ownWords, at: [ownWords, reading.text[1].at[1], ownWords, reading.text[1].at[3]] })
      if (!old) return
      for (const press of [...Object.values(reading.pressed ?? {}), reading.fill, ...Object.values(reading.note ?? {}), reading.chosen?.pressed]) {
        if (Array.isArray(press) && press[1] === 'application') press[1] = 'body'
      }
    },
  },
  // The toolbar over a chosen image (#443), on a board with pictures (`photos`), 按标注修改 and
  // 按标注生成网页 pressed on the check's own service. Differences on purpose (the feature list's):
  // after 确定 the old one leaves the focus on 下载原图, which took 确定's place, and this one on the
  // page; Esc on the zoom slider ends cropping, and the old one also lets the picture go; a press on
  // the board ends a description being written, and the old one also takes it as a press there,
  // letting the picture go; moved by the wheel, the old toolbar keeps the height it had a turn before
  // (where the picture lies wholly below the window's top it belongs above it, as this one stays),
  // this one following the view; once the picture has been zoomed the old menu ticks no proportion
  // (not 原比例 even back at none), this one 原比例, the frame's still; once pressed, the old 按标注
  // buttons come into the Tab order, this one's stay out of it as the rest of the toolbar.
  'image-toolbar': {
    name: '图片工具条', read: readImageToolbar, readings: 'image-toolbar-readings.json', ready: '[data-testid="main-menu.button"]', port: 43413,
    photos: true,
    adjust: (reading, old) => {
      if (!old) return
      if (reading.crop?.confirmed?.active === 'tool.image-download') reading.crop.confirmed.active = 'body'
      if (reading.crop?.escaped?.shown === false) reading.crop.escaped.shown = true
      if (reading.alt?.outside === false) reading.alt.outside = true
      const right = reading.places?.right
      if (Array.isArray(right?.y) && right.y[1] > 16) right.y = 'above'
      // Ticks are where 正方形's is drawn once it is chosen (image-toolbar-scenario.mjs, menu).
      const menu = reading.crop?.menu, tick = reading.crop?.squared?.menu?.rows[1]?.[5]
      if (menu?.rows.every(([ticked]) => ticked !== 'true') && tick) Object.assign(menu.rows[0], { 0: 'true', 5: tick })
      // Once pressed, the old annotation buttons come into the Tab order; this one's stay out of it.
      for (const { done, after } of Object.values(reading.annotations ?? {})) {
        for (const look of [done?.[1], after?.[1]]) if (look?.tab === 0) look.tab = -1
      }
    },
  },
  // The toolbar over a chosen video (#443), on a board with a video (`videos`). Differences on purpose
  // (the feature list's): a press on the board ends a description being written, and the old one also
  // takes it as a press there, letting the video go.
  'video-toolbar': {
    name: '视频工具条', read: readVideoToolbar, readings: 'video-toolbar-readings.json', ready: '[data-testid="main-menu.button"]', port: 43414,
    videos: true,
    adjust: (reading, old) => {
      if (old && reading.alt?.outside === false) reading.alt.outside = true
    },
  },
  // The toolbar over a web page and a film hiCanvas made (#443), on a board with them (`pages`); what
  // is left out on purpose is in page-toolbar-scenario.mjs.
  'page-toolbar': {
    name: '网页影片工具条', read: readPageToolbar, readings: 'page-toolbar-readings.json', ready: '[data-testid="main-menu.button"]', port: 43415,
    pages: true, adjust: adjustPageToolbar,
  },
  // The toolbar over a slide set (#443 part 5), on a board with two sets (`board`), one with a page hiCanvas
  // made (`content`: shown from the content host); what is left out on purpose is in slides-toolbar-scenario.mjs.
  'slides-toolbar': {
    name: '幻灯片工具条', read: readSlidesToolbar, readings: 'slides-toolbar-readings.json', ready: '[data-testid="main-menu.button"]', port: 43416,
    board: slidesBoard, content: true, adjust: adjustSlidesToolbar,
  },
  // 编辑链接 (#443); what is left out on purpose is in link-dialog-scenario.mjs.
  'link-dialog': {
    name: '编辑链接对话框', read: readLinkDialog, readings: 'link-dialog-readings.json', ready: '[data-testid="main-menu.button"]', port: 43417,
    adjust: adjustLinkDialog,
  },
  // The play bar under a film (#510), on films the steps add themselves (shown from the content host);
  // what is left out on purpose is in film-bar-scenario.mjs.
  'film-bar': {
    name: '影片播放条', read: readFilmBar, readings: 'film-bar-readings.json', ready: '[data-testid="main-menu.button"]', port: 43419,
    content: true, adjust: adjustFilmBar,
  },
  // The panel under a chosen AI image frame (#447), on a board with two AI image frames and two made-up
  // image models (`board`). Differences on purpose (the feature list's): in the dark theme the old card
  // stays light, this one takes the dark colours (DESIGN.md), so there each colour is left out and the
  // rest compared; Esc on the models' list shuts it, and the old one lets the frame go too, so all that
  // is compared then is that the list is shut. The board holding the focus is named by each its own way.
  'generation-panel': {
    name: 'AI 图片生成面板', read: readGenerationPanel, readings: 'generation-panel-readings.json', ready: '[data-testid="main-menu.button"]', port: 43418,
    board: generationBoard, adjust: adjustGenerationPanel,
  },
  // What only the keys and a screen reader meet (#498), on one of each kind of object; what is left out
  // on purpose is in screen-reader-scenario.mjs.
  'screen-reader': {
    name: '读屏与键盘', read: readScreenReader, readings: 'screen-reader-readings.json', ready: '[data-testid="main-menu.button"]', port: 43420,
    board: screenReaderBoard, adjust: adjustScreenReader,
  },
  // hiCanvas's own buttons after the main menu (#446): 设置, the board menu and 图片结果, and the panels they open.
  // 设置's panel was drawn anew (#607: sections down its left, a fixed size); the old and the new editor
  // open the same one, so its look is not held to the old readings. What has the keys once it opens,
  // Esc and its own close button still are; its size is held by settings-dialog-place.test.mjs.
  'host-menu': {
    name: '设置画板和图片结果', read: readHostMenu, readings: 'host-menu-readings.json', ready: '.hc-conversation-trigger', port: 43421,
    board: hostMenuBoard, adjust: reading => { if (reading.settings?.panel) reading.settings.panel = '（#607 重画，新旧编辑器同一个，不比）' },
  },
  // A slide set's show (#447), on the slide sets of the slides toolbar's check (shown from the content
  // host); what is left out on purpose is in slides-show-scenario.mjs.
  'slides-show': {
    name: '幻灯片演示', read: readSlidesShow, readings: 'slides-show-readings.json', ready: '[data-testid="main-menu.button"]', port: 43422,
    board: slidesBoard, content: true, adjust: adjustSlidesShow,
  },
  // The panel under a chosen AI web page frame (#447 part 2), on a board with two AI web page frames.
  // In the dark theme the old card stays light, this one takes the dark colours (as the image frame's).
  'draft-panel': {
    name: 'AI 网页生成面板', read: readDraftPanel, readings: 'draft-panel-readings.json', ready: '[data-testid="main-menu.button"]', port: 43423,
    board: draftBoard, adjust: adjustGenerationPanel,
  },
  // The panel under a chosen AI film frame (#447 part 2): the web page frame's, with the film's styles and
  // length. In the dark theme the old card stays light, this one takes the dark colours.
  'film-panel': {
    name: 'AI 影片生成面板', read: readFilmPanel, readings: 'film-panel-readings.json', ready: '[data-testid="main-menu.button"]', port: 43424,
    board: filmBoard, adjust: adjustGenerationPanel,
  },
  // The panel under a chosen AI slide set with no pages yet (#447 part 3): the web page frame's, with how
  // many pages. In the dark theme the old card stays light, this one takes the dark colours.
  'slides-panel': {
    name: 'AI 幻灯片生成面板', read: readSlidesPanel, readings: 'slides-panel-readings.json', ready: '[data-testid="main-menu.button"]', port: 43425,
    board: emptySlidesBoard, adjust: adjustSlidesPanel,
  },
  // 创建嵌入 (#443 part 7), opened from the main menu and with ⌘I, on the three shapes. The two embeds it
  // makes ask for their services' pages, which are turned away as every outside page is. 编辑 with the
  // last one chosen is as wide as its words make it, as the main menu's (#445).
  'embed-dialog': {
    name: '创建嵌入对话框', read: readEmbedDialog, readings: 'embed-dialog-readings.json', ready: '[data-testid="main-menu.button"]', port: 43426,
    adjust: (reading, old) => {
      adjustEmbedDialog(reading, old)
      if (reading.createdEdit) reading.createdEdit.width = ownWords
    },
    refuses: ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'https://www.desmos.com/calculator/abcdefghij?embed'],
  },
  // The trial's switch between the editors (#584), in a window with the desktop shell's preload, as in the
  // app: the main menu's last row 换回旧编辑器 like 键盘快捷方式, the rest as the old main menu with nothing
  // chosen; pressed, the old editor with the board as it was, and the shell's menu bringing the new one back. The
  // old editor asks tldraw's site for its fonts, icons and translations, turned away as every outside page is (the
  // new one is held to asking nothing outside by every other part here).
  'editor-switch': {
    name: '换编辑器', read: readEditorSwitch, walk: walkEditorSwitch, readings: 'main-menu-readings.json', desktop: true,
    ready: '.ui-canvas [data-testid="main-menu.button"]', port: 43427, adjust: adjustEditorSwitch,
    refuses: [/^https:\/\/cdn\.tldraw\.com\//],
  },
})

// Esc in the list of how many pages shuts only it in this one (as the model's list); the old one lets
// the set go too. Only whether the list shut is compared.
function adjustSlidesPanel(reading, old, theme) {
  reading.escaped = reading.escaped?.pages?.menu ?? null
  adjustGenerationPanel(reading, old, theme)
}

function adjustGenerationPanel(reading, old, theme) {
  reading.menuEscaped = reading.menuEscaped?.menu ?? null
  const walk = value => {
    if (Array.isArray(value)) return value.map(walk)
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, walk(inner)]))
    if (typeof value !== 'string') return value
    const body = old && value === 'tldraw' ? '画板' : value
    return theme === 'dark' ? body.replaceAll(/rgba?\([^)]*\)/g, '（深色用自己的颜色）') : body
  }
  Object.assign(reading, walk(reading))
}
