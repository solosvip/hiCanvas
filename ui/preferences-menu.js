import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { canvasShortcutFor } from '../engine/index.js'
import { MenuCheckItem, MenuGroup, MenuSub } from './kit/index.js'
import { useUiText } from './language.js'
import { languageNames } from './language-names.js'

// A press leaves the menu open, as the old one's do; 专注模式 hides it with the rest.
const stayOpen = event => event.preventDefault()

// 偏好 in the main menu (#458), as the old one on 2026-12-05: eight switches, then 辅助功能, 输入设备
// and 主题, each row showing a preference of the editing layer by a tick and changing it there. In
// 输入设备 and 主题 one is on at a time; 反转鼠标缩放, below a line, is only for a mouse. 调试模式 is
// not part of this product (ADR 0003).
export function PreferencesMenu({ interaction, onError }) {
  const text = useUiText().preferences
  const now = useValue('preferences', () => interaction.getPreferences(), [interaction])
  const set = patch => { try { interaction.setPreferences(patch) } catch (error) { onError(error) } }
  // A switch for a preference that is on or off, with the keys that also switch it, greyed while `disabled`.
  const toggle = (name, keys = null, disabled = false) => h(MenuCheckItem, {
    key: name, label: text[name], shortcut: keys && canvasShortcutFor(keys), checked: now[name], disabled, mark: 'tick', onSelect: stayOpen,
    onCheckedChange: on => set({ [name]: on }),
  })
  // One of a preference's values, on while it is the one chosen; pressed again it stays.
  const choice = (name, value, label) => h(MenuCheckItem, {
    key: label, label, checked: now[name] === value, mark: 'tick', onSelect: stayOpen, onCheckedChange: () => set({ [name]: value }),
  })
  // A submenu under the old one's test id (its 'help menu …' names kept, so that the readings of both
  // can be compared, tools/ui-preview/preferences-scenario.mjs).
  const sub = (id, label, ...groups) => h(MenuSub, { key: id, label, testId: `main-menu-sub.help menu ${id}-button` }, ...groups)
  return h(MenuSub, { label: text.name, testId: 'main-menu-sub.preferences-button' },
    h(MenuGroup, null,
      toggle('snapMode'), toggle('toolLock', 'creation-lock'), toggle('grid', 'grid-toggle'), toggle('wrapMode'), toggle('focusMode', 'focus-toggle'),
      toggle('edgeScrolling'), toggle('dynamicSize'), toggle('pasteAtCursor')),
    h(MenuGroup, null,
      sub('accessibility', text.accessibility, h(MenuGroup, null, toggle('reduceMotion'), toggle('shortcuts'), toggle('enhancedAccessibility'))),
      sub('input-mode', text.inputDevice,
        h(MenuGroup, null,
          choice('inputDevice', null, text.auto), choice('inputDevice', 'trackpad', text.trackpad), choice('inputDevice', 'mouse', text.mouse)),
        h(MenuGroup, null, toggle('invertZoom', null, /* disabled: */ now.inputDevice !== 'mouse'))),
      // As wide as the old one's, which is at least a wide group's.
      sub('color-scheme', text.theme,
        h(MenuGroup, { wide: true }, choice('theme', 'light', text.light), choice('theme', 'dark', text.dark), choice('theme', 'system', text.system)))))
}

// 语言 in the main menu, below 偏好 as the old one's (#548): the two 界面语言, each in its own words,
// the one in use ticked, each marked as in its language for the screen reader. One chosen changes
// the whole app at once; the host keeps it.
export function LanguageMenu({ interaction, onError }) {
  const text = useUiText().preferences
  const now = useValue('language', () => interaction.getPreferences().language, [interaction])
  const choose = language => { try { interaction.setPreferences({ language }) } catch (error) { onError(error) } }
  return h(MenuSub, { label: text.language, testId: 'main-menu-sub.help menu language-button' },
    h(MenuGroup, null, Object.entries(languageNames).map(([language, name]) => h(MenuCheckItem, {
      key: language, label: name, checked: now === language, mark: 'tick', onSelect: stayOpen, onCheckedChange: () => choose(language),
      testId: `language-menu.${language}`, lang: language === 'en' ? 'en' : 'zh-CN',
    }))))
}
