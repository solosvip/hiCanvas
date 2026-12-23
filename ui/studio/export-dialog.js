import { createElement as h, useState } from 'react'
import { ImageDown } from 'lucide-react'
import { Button, Segments, Switch } from './parts.js'
import { Window } from './window.js'
import { words } from './words.js'

// The board or what is chosen, as one picture or each thing for itself; slides also as pages, a film as it is.
export function Export({ studio, board, open, shut }) {
  const said = words.export,
    { interaction } = board,
    chosen = interaction.state.get().selectedIds,
    some = chosen.length > 0,
    one = chosen.length === 1 ? board.kind(chosen[0]) : null
  const pages = one?.ai === 'slides' ? board.pagesOf(chosen[0]) : [],
    film = one && (one.ai === 'film' || one.type === 'video') ? board.filmOf(chosen[0]) : null
  const [what, setWhat] = useState(open.what === 'chosen' && some ? 'chosen' : 'all'),
    [how, setHow] = useState('one'),
    [picked, setPicked] = useState(pages.length ? 'pdf' : film ? 'film' : 'png')
  const [behind, setBehind] = useState(interaction.getOutputBackground() ?? true),
    [busy, setBusy] = useState(false)
  const formats = [...(what === 'chosen' && pages.length ? ['pdf'] : []), ...(what === 'chosen' && film ? ['film'] : []), 'png', 'svg'],
    format = formats.includes(picked) ? picked : 'png',
    drawn = ['png', 'svg'].includes(format)
  const each = what === 'chosen' ? chosen : board.topIds(),
    many = drawn && each.length > 1
  const name = what === 'all' ? board.name.get() : one ? one.name : `${board.name.get()} · ${words.bar.count(each.length)}`
  const run = async () => {
    if (format === 'pdf') return studio.host.savePages(pages, one.name)
    if (format === 'film') return studio.save(film.src, film.name)
    interaction.setOutputBackground(behind)
    if (many && how === 'each') return studio.host.saveZip(await board.filesOf(each, { format, behind }), name)
    return studio.host.saveDrawing(await board.drawing(each, { format, behind }), `${name}.${format}`)
  }
  const go = async () => {
    if (!each.length) {
      studio.toast({ text: said.none })
      return
    }
    setBusy(true)
    try {
      await run()
      studio.toast({ tone: 'good', text: said.done })
      shut()
    } catch (error) {
      studio.failed(error)
    } finally {
      setBusy(false)
    }
  }
  return h(
    Window,
    { studio, title: said.title, className: 'st-small-dialog', first: '[data-tone="brand"]', shut },
    h(
      'div',
      { className: 'st-export' },
      h(
        'div',
        null,
        said.what,
        some
          ? h(Segments, {
              label: said.what,
              options: [
                ['all', said.all],
                ['chosen', said.chosen],
              ],
              value: what,
              onPick: setWhat,
            })
          : h('span', null, said.all),
      ),
      many &&
        h(
          'div',
          null,
          said.how,
          h(Segments, {
            label: said.how,
            options: [
              ['one', said.one],
              ['each', said.each],
            ],
            value: how,
            onPick: setHow,
          }),
        ),
      h(
        'div',
        null,
        said.format,
        h(Segments, { label: said.format, options: formats.map(id => [id, said.formats[id]]), value: format, onPick: setPicked }),
      ),
      drawn && h('div', null, said.background, h(Switch, { label: said.background, on: behind, onTurn: setBehind })),
    ),
    h('div', { className: 'st-dialog-foot' }, h(Button, { icon: ImageDown, label: said.go, tip: false, tone: 'brand', busy, onClick: go }, said.go)),
  )
}
