import { createElement as h, memo } from 'react'
import { useValue } from '@tldraw/state-react'
import { Text, FrameTitle, GeoLabel } from './text-view.js'
import { getShapeBounds } from './bounds.js'
import { Geometry } from './geo.js'
import { framePaint } from './palette.js'
import { useCanvasTheme } from './theme.js'
import { Embed } from './embed.js'
import { Bookmark } from './bookmark.js'
import { FrameState } from './frame-state.js'
import { Note } from './note.js'
import { Connection } from './connection.js'
import { Stroke } from './stroke.js'
import { BackgroundLayer } from './backgrounds.js'
import { ImageShape as Image } from './image.js'
import { Video } from './video.js'

const drawings = Object.freeze({ draw: { body: Stroke }, highlight: { body: Stroke, background: Stroke } })

const connectionTypes = { line: Connection, arrow: Connection }

// Body and border belong to the theme, whatever the frame's own colour is.
function FrameBody({ props, theme }) {
  const paint = framePaint(theme)
  return h('svg', { width: props.w, height: props.h, overflow: 'visible' },
    h('rect', { width: props.w, height: props.h, fill: paint.fill, stroke: paint.stroke, strokeWidth: 2 }))
}

const Children = memo(function Children({ scene, parentId, camera }) {
  const ids = useValue('child ids', () => scene.ids(parentId), [scene, parentId])
  return ids.map(id => h(Shape, { scene, id, camera, key: id }))
})

const Shape = memo(function Shape({ scene, id, camera }) {
  const theme = useCanvasTheme()
  const shape = useValue('shape record', () => scene.store.get(id), [scene, id])
  const editingText = useValue('shape text editing', () => scene.editingId?.get() === id, [scene, id])
  const erasing = useValue('shape erase preview', () => scene.eraserPreview?.read(id) || false, [scene, id])
  if (!shape || shape.opacity === 0) return null
  const props = shape.props
  let body = null
  if (shape.type === 'frame') body = [
    h(FrameBody, { key: 'body', props, theme }),
    h(FrameTitle, { key: 'title', text: props.name || '', width: props.w, camera, theme }),
    h('div', { key: 'children', 'data-frame-clip': id, style: { position: 'absolute', left: 0, top: 0, width: props.w, height: props.h, overflow: 'hidden' } }, h(BackgroundLayer, { scene, drawings, parentId: id }), h(Children, { scene, parentId: id, camera })),
    h(FrameState, { shape, key: 'generation-state' })
  ]
  else {
    if (connectionTypes[shape.type]) body = h(connectionTypes[shape.type], { scene, shape, theme, key: 'body' })
    else if (getShapeBounds(shape)) body = shape.type === 'note' ? h(Note, { scene, shape, theme, key: 'body' }) : shape.type === 'bookmark' ? h(Bookmark, { shape, scene, theme, key: 'body' }) : shape.type === 'embed' ? h(Embed, { shape, scene, theme, key: 'body' }) : shape.type === 'video' ? h(Video, { scene, shape, key: 'body' }) : shape.type === 'image' ? h(Image, { scene, props, key: 'body' }) : shape.type === 'text' ? h(Text, { props, theme, key: 'body' }) : drawings[shape.type]?.body ? h(drawings[shape.type].body, { shape, theme, key: 'body' }) : shape.type === 'geo' ? h(Geometry, { shape, theme, key: 'body' }) : null
    body = [body, h(Children, { scene, parentId: id, camera, key: 'children' })]
    if (shape.type === 'geo') body.push(h(GeoLabel, { key: 'label', props, theme }))
  }
  return h('div', { 'data-shape-id': id, 'data-shape-type': shape.type, ...(editingText && { 'data-shape-editing-text': '' }), ...(erasing && { 'data-erasing': '' }), style: { position: 'absolute', left: 0, top: 0, transform: `translate(${shape.x}px, ${shape.y}px) rotate(${shape.rotation || 0}rad)`, transformOrigin: '0 0', opacity: scene.eraserPreview.opacity(id, shape.opacity ?? 1) } }, body)
})

export function CanvasWorld({ scene, camera }) {
  const { x, y, z } = useValue(camera)
  // A 2D camera lets static siblings share their paint layer. Zero-depth 3D
  // can promote a shape and overlapping siblings; records stay unchanged.
  return h('div', { 'data-renderer-world': '', style: { position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `scale(${z}) translate(${x}px, ${y}px)` } }, h(BackgroundLayer, { scene, drawings }), h(Children, { scene, parentId: scene.pageId, camera }))
}
