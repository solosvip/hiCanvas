import { DefaultColorStyle } from '@tldraw/tlschema'
import { createCanvasSnapshot } from '../../model/index.js'
import { executeCanvasCommands } from '../execute.js'
import { createClipboardContent } from './content.js'
import { checkExternalText } from './external-text.js'
import { editError } from '../words.js'

export const EXTERNAL_CLIPBOARD_LIMITS = Object.freeze({
  plainBytes: 256 * 1024, htmlBytes: 1024 * 1024, jsonBytes: 4 * 1024 * 1024,
  totalBytes: 4 * 1024 * 1024, textPoints: 100000, htmlNodes: 10000,
  depth: 64, elements: 1000, jsonNodes: 100000,
})

const fail = key => { throw editError(key) }
const keys = (value, allowed) => {
  if (!value || Array.isArray(value) || Object.keys(value).some(key => !allowed.includes(key))) fail('external.unsupportedField')
}

function plainData(input) {
  const queue = [[input, 0]], seen = new Set()
  let nodes = 0, bytes = 0
  while (queue.length) {
    const [value, depth] = queue.pop()
    bytes += 2
    if (++nodes > EXTERNAL_CLIPBOARD_LIMITS.jsonNodes || depth > EXTERNAL_CLIPBOARD_LIMITS.depth) fail('external.tooComplex')
    if (typeof value === 'string') {
      if (value.length > EXTERNAL_CLIPBOARD_LIMITS.jsonBytes) fail('external.tooLarge')
      bytes += new TextEncoder().encode(value).length
      if (bytes > EXTERNAL_CLIPBOARD_LIMITS.jsonBytes) fail('external.tooLarge')
      continue
    }
    if (value === null || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value)) continue
    if (!value || typeof value !== 'object' || ![Object.prototype, Array.prototype, null].includes(Object.getPrototypeOf(value)) || seen.has(value)) {
      fail('external.notPlain')
    }
    seen.add(value)
    if (Array.isArray(value)) {
      const names = Object.getOwnPropertyNames(value)
      if (value.length > EXTERNAL_CLIPBOARD_LIMITS.jsonNodes || names.length !== value.length + 1
        || names.some(key => key !== 'length' && (!/^\d+$/.test(key) || String(Number(key)) !== key || Number(key) >= value.length))) fail('external.badArray')
    }
    for (const key of Reflect.ownKeys(value)) {
      if (Array.isArray(value) && key === 'length') continue
      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      if (typeof key !== 'string' || ['__proto__', 'constructor', 'prototype'].includes(key) || !Object.hasOwn(descriptor, 'value')) fail('external.badField')
      bytes += new TextEncoder().encode(key).length + 3
      if (bytes > EXTERNAL_CLIPBOARD_LIMITS.jsonBytes) fail('external.tooLarge')
      queue.push([descriptor.value, depth + 1])
      if (queue.length + nodes > EXTERNAL_CLIPBOARD_LIMITS.jsonNodes) fail('external.tooComplex')
    }
  }
  const json = JSON.stringify(input)
  if (new TextEncoder().encode(json).length > EXTERNAL_CLIPBOARD_LIMITS.jsonBytes) fail('external.tooLarge')
  return JSON.parse(json)
}

function geometryData(shape) {
  keys(shape, ['geo', 'x', 'y', 'w', 'h', 'rotation', 'size', 'color', 'fill', 'dash', 'opacity'])
  if (!['rectangle', 'ellipse', 'diamond'].includes(shape.geo) || !['x', 'y', 'w', 'h', 'rotation', 'opacity'].every(key => Number.isFinite(shape[key]))
    || shape.w <= 0 || shape.h <= 0 || shape.opacity < 0 || shape.opacity > 1) fail('external.badGeometry')
  // Any of the board's colours: a pasted colour may be the nearest one of all of them (#613).
  if (!['s', 'm', 'l', 'xl'].includes(shape.size) || !DefaultColorStyle.values.includes(shape.color)
    || !['none', 'solid', 'pattern'].includes(shape.fill) || !['solid', 'dashed', 'dotted', 'draw'].includes(shape.dash)) fail('external.badStyle')
  return shape
}

// This builds temporary, validated records through the ordinary commands.
// It never receives browser objects or opens a transaction on a live board.
export function createExternalClipboardContent(input) {
  input = plainData(input)
  let commands
  if (input?.type === 'url') {
    keys(input, ['type', 'url', 'source'])
    if (!['url', 'iframe'].includes(input.source)) fail('external.badUrlSource')
    commands = [{ type: 'insert_url', id: 'shape:external-url', url: input.url, source: input.source }]
  } else if (input?.type === 'text') {
    keys(input, ['type', 'richText'])
    const richText = checkExternalText(input.richText, EXTERNAL_CLIPBOARD_LIMITS.textPoints)
    if (!richText) return null
    commands = [{ type: 'create_shape', id: 'shape:external-text', shapeType: 'text', props: { richText } }]
  }
  else if (input?.type === 'excalidraw' && Array.isArray(input.shapes)) {
    keys(input, ['type', 'shapes'])
    if (input.shapes.length > EXTERNAL_CLIPBOARD_LIMITS.elements) fail('external.tooManyShapes')
    commands = input.shapes.flatMap((shape, i) => {
      shape = geometryData(shape)
      const id = `shape:external-${i}`
      return [{ type: 'create_shape', id, shapeType: 'geo', x: shape.x, y: shape.y, rotation: shape.rotation,
        props: { geo: shape.geo, w: shape.w, h: shape.h, size: shape.size, color: shape.color, fill: shape.fill, dash: shape.dash } },
      { type: 'update', id, changes: { opacity: shape.opacity } }]
    })
  } else throw editError('external.unsupported')
  if (!commands.length) return null
  const result = executeCanvasCommands(createCanvasSnapshot(), commands)
  const roots = commands.flatMap((command, i) => command.type === 'create_shape' ? [command.id] : result.results[i]?.shapeId ? [result.results[i].shapeId] : [])
  return createClipboardContent(result.snapshot, roots)
}
