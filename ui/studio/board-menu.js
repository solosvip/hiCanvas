import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import {
  AlignStartVertical, AppWindow, ArrowDownToLine, Bookmark, BringToFront, ClipboardPaste, Copy, CopyPlus, FileCode, Fullscreen, Group, Image,
  ImageDown, ImageUp, Layers, Link, Lock, LockOpen, Scissors, Shrink, SquareDashedMousePointer, SquareX, Trash2, Ungroup, UnfoldHorizontal,
} from 'lucide-react'
import { canvasShortcutFor } from '../../engine/index.js'
import { ContextMenu, MenuCheckItem } from '../kit/index.js'
import { useUiText } from '../language.js'
import { arrangeGroups, contextMenuState, reorderRows } from '../context-menu-state.js'
import { turnInto } from '../chosen-rows.js'
import { useAfterContextMenu } from '../after-close.js'
import { toolbarItems } from '../toolbar-items.js'
import { useStudioText } from './language.js'
import { Row, Rows, SubMenu } from './menu-parts.js'
import { keyText } from './parts.js'

// Which rows the menu shows, in its groups, by the names contextMenuState gives: a group with none is left out. On
// what is locked (chosen by the right press) only reading it and its lock are offered (#482), so with nothing to delete
// what is chosen is all locked, and the lock's row says 解锁.
export function boardRows(names) {
  const has = new Set(names), content = has.has('content'), when = (name, row = name) => has.has(name) && row
  const out = ['copy-as-png', 'copy-as-svg', 'export']
  const groups = !has.has('chosen') ? [
    ['paste', 'picture'],
    content && ['select-all', 'fit-all', ...out],
  ] : [
    [when('cut'), when('copy'), 'paste', when('duplicate'), content && 'select-all'],
    [when('reorder-front', 'order'), when('arrange'), when('group', has.has('ungroup') ? 'ungroup' : 'group'),
      ...['flatten', 'link', 'auto-size', 'fit-frame', 'remove-frame', 'bookmark', 'embed'].map(name => when(name)),
      when('toggle-lock', has.has('delete') ? 'lock' : 'unlock')],
    content && [...out, when('download')],
    [when('delete')],
  ]
  return groups.filter(Boolean).map(group => group.filter(Boolean)).filter(group => group.length)
}

const picture = toolbarItems.find(item => item.id === 'asset').button

// The menu the board opens on a right press or ⌘⇧Enter (#949), in place of the default one (context-menu.js): what
// it offers is the same, and a row chosen runs once the menu has shut and the board has the keys again.
export function BoardMenu({ interaction, navigate, media, onError }) {
  const all = useUiText(), studio = useStudioText(), text = studio.boardMenu, words = all.actions, panel = all.quickActions.panel
  const shown = JSON.parse(useValue('studio board menu', () => JSON.stringify(contextMenuState(interaction)), [interaction]))
  const background = useValue('studio menu background', () => interaction.getOutputBackground(), [interaction])
  const after = useAfterContextMenu(interaction, onError)
  const has = new Set(shown?.names)
  const keys = key => key && keyText(canvasShortcutFor(key))
  const row = (id, icon, label, key, act, extra) => h(Row, {
    key: id, icon, label, keys: keys(key), 'data-testid': `context-menu.${id}`, onPick: () => after.later(act), ...extra,
  })
  const action = (id, icon, label = words[id], extra) => row(id, icon, label, `action-${id}`, () => interaction.runAction(id), extra)
  const sub = (name, icon, label, ...groups) => h(SubMenu, { key: name, icon, label, testId: `context-menu-sub.${name}-button` }, ...groups)
  const offered = ([id, act], label) => has.has(act) && row(id, undefined, label, `action-${act}`, () => interaction.runAction(act))
  // 层级's rows by the old test ids, in this interface's words.
  const orders = { 'bring-to-front': text.front, 'bring-forward': text.forward, 'send-backward': text.backward, 'send-to-back': text.back }
  const rows = {
    cut: () => action('cut', Scissors),
    copy: () => action('copy', Copy),
    paste: () => action('paste', ClipboardPaste),
    duplicate: () => action('duplicate', CopyPlus, studio.menu.duplicate),
    'select-all': () => row('select-all', SquareDashedMousePointer, studio.menu.all, 'selection-all', () => interaction.select('all')),
    'fit-all': () => row('fit-all', Fullscreen, studio.zoomRows['fit-all'], { navigate: 'fit-all' }, () => navigate('fit-all')),
    picture: () => row('picture', ImageUp, studio.tools.asset, null, () => interaction.pressToolbarButton(picture),
      { keys: keyText(canvasShortcutFor(picture)) }),
    order: () => sub('order', BringToFront, text.order, h(Rows, null, reorderRows.map(pair => offered(pair, orders[pair[0]])))),
    arrange: () => sub('arrange', AlignStartVertical, text.arrange, ...arrangeGroups.filter(group => group.some(([, act]) => has.has(act)))
      .map((group, i) => h(Rows, { key: i }, group.map(pair => offered(pair, panel[pair[1]] ?? words[pair[1]]))))),
    group: () => action('group', Group),
    ungroup: () => row('ungroup', Ungroup, words.ungroup, 'action-ungroup', () => interaction.runAction('group')),
    flatten: () => row('flatten-to-image', Layers, words.flatten, 'flatten', () => interaction.flatten({ type: 'start' })),
    link: () => row('edit-link', Link, words.link, null, () => interaction.link({ type: 'open' })),
    'auto-size': () => action('auto-size', UnfoldHorizontal),
    'fit-frame': () => action('fit-frame', Shrink),
    'remove-frame': () => action('remove-frame', SquareX),
    bookmark: () => row('convert-to-bookmark', Bookmark, words['to-bookmark'], null, () => turnInto(interaction, 'bookmark')),
    embed: () => row('convert-to-embed', AppWindow, words['to-embed'], null, () => turnInto(interaction, 'embed')),
    lock: () => action('toggle-lock', Lock, text.lock),
    unlock: () => action('toggle-lock', LockOpen, text.unlock),
    'copy-as-png': () => action('copy-as-png', Image, text.copyImage),
    'copy-as-svg': () => action('copy-as-svg', FileCode, text.copySvg),
    export: () => sub('export-as', ImageDown, all.mainMenu.exportAs,
      h(Rows, null, ['svg', 'png'].map(format => row(`export-as-${format}`, undefined, format.toUpperCase(), `action-export-as-${format}`,
        () => interaction.runAction(`export-as-${format}`)))),
      h(Rows, null, h(MenuCheckItem, {
        label: all.mainMenu.transparent, checked: background === false, disabled: background == null, onSelect: event => event.preventDefault(),
        onCheckedChange: on => { try { interaction.setOutputBackground(!on) } catch (error) { onError(error) } },
      }))),
    download: () => row('download-original', ArrowDownToLine, all.imageToolbar.download, null, async () => {
      for (const file of shown.files) await media.download(file)
    }),
    delete: () => action('delete', Trash2, undefined, { danger: true }),
  }
  return h(ContextMenu, {
    at: shown?.at ?? null, keys: Boolean(shown?.keys), className: 'st-at-point', 'data-testid': 'context-menu',
    onOpenChange: after.onOpenChange, onCloseAutoFocus: after.onCloseAutoFocus,
  }, shown && boardRows(shown.names).map((group, i) => h(Rows, { key: i }, group.map(id => rows[id]()))))
}
