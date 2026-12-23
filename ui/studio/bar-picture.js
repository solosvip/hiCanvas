import { createElement as h, Fragment, useEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import {
  ArrowDownToLine,
  Check,
  Crop,
  Ellipsis,
  Expand,
  FlipHorizontal2,
  FlipVertical2,
  ImageUpscale,
  Layers2,
  Replace,
  RotateCw,
  SlidersHorizontal,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { Menu, Popover } from '../kit/index.js'
import { act, line, useBusy } from './bar-parts.js'
import { Cutout, Spark } from './icons.js'
import { Button, Row, Rows, Slider, SubMenu } from './parts.js'
import { words } from './words.js'

const said = words.bar

// The bar of a picture, and the one while it is cropped.
export function Picture({ studio, board, id }) {
  const { host, ui } = studio,
    busy = useBusy(studio, id),
    picture = useValue('picture', () => board.picture(id), [board, id]),
    tuning = useValue('tuning', () => ui.tuning.get()?.id === id, [ui, id]),
    [title, setTitle] = useState(null)
  const one = (icon, name, run, label = name) =>
    h(
      Button,
      { icon: busy === name ? null : icon, label, side: 'top', tip: false, disabled: Boolean(busy), onClick: run },
      busy === name && h('i', { className: 'st-spin' }),
      name,
    )
  const ask = text => host.agent.ask(id, text)
  useEffect(() => {
    if (picture) void host.pictures.meet(picture.src, picture.name)
  }, [picture?.src])
  if (!picture) return h(Fragment, null, h(Button, { icon: Replace, label: said.replace, onClick: () => board.chooseReplacement(id) }, said.replace))
  return h(
    Fragment,
    null,
    h(Button, { icon: Spark, label: said.quick, tip: false, onClick: () => studio.openQuick(id) }, said.quick, h('kbd', null, 'Tab')),
    line('a'),
    one(ImageUpscale, said.sharp, () => ask(said.sharp)),
    one(Cutout, said.cutout, () => ask(said.cutout)),
    h(Button, { icon: Crop, label: said.crop, onClick: () => board.interaction.cropImage({ type: 'start', id }) }),
    h(Tune, { studio, board, id, picture, open: tuning }),
    line('b'),
    h(
      Menu,
      { trigger: h(Button, { icon: Ellipsis, label: said.more }), align: 'end' },
      h(
        Rows,
        null,
        h(Row, { icon: Layers2, label: said.split, disabled: Boolean(busy), onPick: () => split(studio, board, id) }),
        h(
          SubMenu,
          { icon: Expand, label: said.expand },
          h(
            Rows,
            null,
            said.expands.map(([name, ratio]) => h(Row, { key: name, label: name, onPick: () => host.agent.expand(id, ratio, name) })),
          ),
        ),
        h(Row, { icon: Type, label: said.words, onPick: () => setTimeout(() => setTitle('')) }),
        h(Row, { icon: Replace, label: said.replace, onPick: () => board.chooseReplacement(id) }),
      ),
      h(
        Rows,
        null,
        h(Row, { icon: FlipHorizontal2, label: said.flipX, keys: '⇧H', onPick: act(studio, 'flip-x') }),
        h(Row, { icon: FlipVertical2, label: said.flipY, keys: '⇧V', onPick: act(studio, 'flip-y') }),
        h(Row, { icon: RotateCw, label: said.turn, onPick: () => board.quarterTurn(id) }),
      ),
      h(Rows, null, h(Row, { icon: ArrowDownToLine, label: said.download, onPick: () => studio.save(picture.src, picture.name) })),
    ),
    title !== null &&
      h(TitleWords, {
        onDone: text => {
          setTitle(null)
          if (text) ask(said.askTitle(text))
        },
      }),
  )
}
const TitleWords = ({ onDone }) => {
  const [text, setText] = useState(''),
    field = useRef(null)
  useEffect(() => {
    field.current.focus()
  }, [])
  return h(
    'form',
    {
      className: 'st-bar-under',
      onSubmit: event => {
        event.preventDefault()
        onDone(text.trim())
      },
      onKeyDown: event => {
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          onDone('')
        }
      },
    },
    h('input', {
      ref: field,
      className: 'st-field',
      value: text,
      maxLength: 8,
      placeholder: said.titleHint,
      'aria-label': said.titleNow,
      onChange: event => setText(event.target.value),
    }),
    h(Button, { type: 'submit', tone: 'brand', label: said.done, tip: false, disabled: !text.trim() }, said.done),
  )
}

// 调色: shown on the board as its sliders move, on a small copy laid over the picture.
const knobs = [
    ['light', said.light],
    ['contrast', said.contrast],
    ['color', said.colourful],
    ['warmth', said.warmth],
  ],
  level = { light: 0, contrast: 0, color: 0, warmth: 0 }
function Tune({ studio, board, id, picture, open }) {
  const { ui, host } = studio,
    [values, setValues] = useState(level),
    changed = knobs.some(([key]) => values[key])
  const move = (key, value) => {
    const next = { ...values, [key]: value }
    setValues(next)
    ui.tuning.set({ id, src: picture.src, adjust: wish(next) })
  }
  const turn = next => {
    setValues(level)
    ui.tuning.set(next ? { id, src: picture.src, adjust: null } : null)
  }
  const use = () =>
    studio.work(id, said.tune, async () => {
      const image = await host.pictures.change(picture.src, { adjust: wish(values) }, { name: picture.name })
      await board.replaceImage(id, image)
      turn(false)
      studio.toast({ tone: 'good', text: said.tuned, label: words.undo, action: () => board.interaction.undo() })
    })
  return h(
    Popover,
    {
      trigger: h(Button, { icon: SlidersHorizontal, label: said.tune }),
      open,
      onOpenChange: turn,
      side: 'bottom',
      align: 'center',
      className: 'st-tune',
    },
    knobs.map(([key, name]) =>
      h(
        'label',
        { key },
        h('span', null, name),
        h(Slider, { label: name, value: values[key], min: -100, max: 100, onMove: value => move(key, value) }),
        h('output', null, values[key] > 0 ? `+${values[key]}` : values[key]),
      ),
    ),
    h(
      'div',
      { className: 'st-tune-foot' },
      h(
        Button,
        {
          label: said.reset,
          tip: false,
          size: 'small',
          disabled: !changed,
          onClick: () => {
            setValues(level)
            ui.tuning.set({ id, src: picture.src, adjust: null })
          },
        },
        said.reset,
      ),
      h(Button, { label: said.apply, tip: false, size: 'small', tone: 'brand', disabled: !changed, onClick: use }, said.apply),
    ),
  )
}
const wish = values => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value / 100]))
async function split(studio, board, id) {
  const picture = board.picture(id)
  await studio.work(id, said.split, async () => {
    const { parts, w } = await studio.host.pictures.split(picture.src)
    if (parts.length < 2) {
      studio.toast({ text: said.splitNone })
      return
    }
    await board.putParts(id, parts, picture.w / w, `${picture.name} · ${said.split}`)
    studio.toast({ tone: 'good', text: said.splitDone(parts.length), label: words.undo, action: () => board.interaction.undo() })
  })
}

export function Cropping({ board }) {
  const { interaction } = board,
    zoom = useValue('crop zoom', () => interaction.state.get().cropZoom, [interaction]),
    aspect = useValue('crop shape', () => interaction.getMediaToolbar()?.aspect ?? null, [interaction]),
    held = useRef(false)
  const move = value => {
      if (!held.current) {
        held.current = true
        interaction.cropImage({ type: 'zoom_begin' })
      }
      interaction.cropImage({ type: 'zoom', value: value / 100 })
    },
    end = () => {
      if (held.current) {
        held.current = false
        interaction.cropImage({ type: 'zoom_end' })
      }
    },
    by = step => {
      move(Math.max(0, Math.min(100, Math.round(zoom * 100) + step)))
      end()
    }
  return h(
    Fragment,
    null,
    h(
      'div',
      { className: 'st-crop-zoom' },
      h(Button, { icon: ZoomOut, label: words.menu.zoomOut, size: 'small', quiet: true, disabled: zoom <= 0, onClick: () => by(-10) }),
      h(Slider, { label: words.strip.zoom, value: Math.round(zoom * 100), onMove: move, onDone: end }),
      h(Button, { icon: ZoomIn, label: words.menu.zoomIn, size: 'small', quiet: true, disabled: zoom >= 1, onClick: () => by(10) }),
    ),
    line('a'),
    h(
      Menu,
      { trigger: h(Button, { label: said.ratio, caret: true, tip: false }, said.ratios[aspect] ?? said.ratio) },
      Object.entries(said.ratios).map(([id, name]) =>
        h(Row, { key: id, label: name, ticked: aspect === id, onPick: () => interaction.cropImage({ type: 'aspect', preset: id }) }),
      ),
    ),
    h(Button, { label: said.reset, tip: false, onClick: () => interaction.cropImage({ type: 'reset' }) }, said.reset),
    line('b'),
    h(
      Button,
      { icon: Check, label: said.done, tone: 'brand', tip: false, onClick: () => interaction.cropImage({ type: 'finish', toBoard: true }) },
      said.done,
    ),
  )
}
