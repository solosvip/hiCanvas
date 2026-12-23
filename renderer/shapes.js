import { createElement as h, memo } from 'react'
import { useValue } from '@tldraw/state-react'
import { Text, FrameTitle, GeoLabel } from './text-view.js'
import { getShapeBounds } from './bounds.js'
import { Geometry } from './geo.js'
import { FrameBody } from './frame-body.js'
import { useCanvasTheme } from './theme.js'
import { Embed } from './embed.js'
import { Bookmark } from './bookmark.js'
import { FrameState } from './frame-state.js'
import { GroupFrame } from './group-frame.js'
import { Note } from './note.js'
import { Connection } from './connection.js'
import { Stroke } from './stroke.js'
import { BackgroundLayer } from './backgrounds.js'
import { ImageShape as Image } from './image.js'
import { Video } from './video.js'
import { partIn } from './paint-bands.js'

export const drawings = Object.freeze({ draw: { body: Stroke }, highlight: { body: Stroke, background: Stroke } })

const connectionTypes = { line: Connection, arrow: Connection }

// `bands` and `band` are the board's cut into bands (paint-bands.js) and the one being drawn; without them all
// of it is drawn here.
export const Children = memo(function Children({ scene, parentId, camera, bands, band }) {
  const ids = useValue('child ids', () => {
    const all = scene.ids(parentId), span = bands?.get()?.span
    return span ? all.filter(id => span.get(id)?.has(band)) : all
  }, [scene, parentId, bands, band])
  return ids.map(id => h(Shape, { scene, id, camera, bands, band, key: id }))
})

const Shape = memo(function Shape({ scene, id, camera, bands, band }) {
  const theme = useCanvasTheme()
  // Its own body is drawn in one band; in the others it only holds what is inside it.
  const { mine, last, fades } = useValue('shape painted here', () => partIn(bands?.get(), id, band), [bands, band, id])
  const shape = useValue('shape record', () => scene.store.get(id), [scene, id])
  const editingText = useValue('shape text editing', () => scene.editingId?.get() === id, [scene, id])
  const erasing = useValue('shape erase preview', () => scene.eraserPreview?.read(id) || false, [scene, id])
  if (!shape || shape.opacity === 0) return null
  const props = shape.props
  let body = null
  const inside = () => h(Children, { scene, parentId: id, camera, bands, band, key: 'children' })
  if (shape.type === 'frame') body = [
    mine && h(FrameBody, { key: 'body', props, theme, camera }),
    mine && h(FrameTitle, { key: 'title', text: props.name || '', width: props.w, camera, theme }),
    h('div', { key: 'children', 'data-frame-clip': id, style: { position: 'absolute', left: 0, top: 0, width: props.w, height: props.h, overflow: 'hidden' } },
      mine && h(BackgroundLayer, { scene, drawings, parentId: id }), inside()),
    last && h(FrameState, { shape, key: 'generation-state' })
  ]
  else if (!mine) body = [null, inside()]
  else {
    if (connectionTypes[shape.type]) body = h(connectionTypes[shape.type], { scene, shape, theme, key: 'body' })
    else if (getShapeBounds(shape)) body = shape.type === 'note' ? h(Note, { scene, shape, theme, key: 'body' }) : shape.type === 'bookmark' ? h(Bookmark, { shape, scene, theme, key: 'body' }) : shape.type === 'embed' ? h(Embed, { shape, scene, theme, key: 'body' }) : shape.type === 'video' ? h(Video, { scene, shape, key: 'body' }) : shape.type === 'image' ? h(Image, { scene, props, key: 'body' }) : shape.type === 'text' ? h(Text, { props, theme, key: 'body' }) : drawings[shape.type]?.body ? h(drawings[shape.type].body, { shape, theme, key: 'body' }) : shape.type === 'geo' ? h(Geometry, { shape, theme, key: 'body' }) : null
    if (shape.type === 'group') body = h(GroupFrame, { scene, id, camera, key: 'frame' })
    body = [body, inside()]
    if (shape.type === 'geo') body.push(h(GeoLabel, { key: 'label', props, theme }))
  }
  const style = { position: 'absolute', left: 0, top: 0, transform: `translate(${shape.x}px, ${shape.y}px) rotate(${shape.rotation || 0}rad)`,
    transformOrigin: '0 0', opacity: fades ? scene.eraserPreview.opacity(id, shape.opacity ?? 1) : 1 }
  const named = mine ? { 'data-shape-id': id, 'data-shape-type': shape.type } : { 'data-shape-part': id }
  return h('div', { ...named, ...(editingText && { 'data-shape-editing-text': '' }), ...(erasing && { 'data-erasing': '' }), style }, body)
})
