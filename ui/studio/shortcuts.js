import { createElement as h } from 'react'
import { Window } from './window.js'
import { words } from './words.js'

// Every key there is, in groups.
export const Shortcuts = ({ studio, shut }) =>
  h(
    Window,
    { studio, title: words.shortcuts.title, className: 'st-shortcuts', shut },
    h(
      'div',
      { className: 'st-shortcut-groups' },
      words.shortcuts.groups.map(([title, rows]) =>
        h(
          'section',
          { key: title },
          h('h3', null, title),
          rows.map(([name, keys]) =>
            h(
              'div',
              { key: name },
              name,
              h(
                'span',
                { className: 'st-cap' },
                keys.split(' ').map(key => h('kbd', { key }, key)),
              ),
            ),
          ),
        ),
      ),
    ),
  )
