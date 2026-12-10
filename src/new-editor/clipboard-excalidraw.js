import { EXTERNAL_CLIPBOARD_LIMITS as limits } from '../../engine/index.js'
import { appError, describe, wording } from '../app-language.js'
import { nearestBoardColor } from './nearest-color.js'

const colors = new Map([['#1e1e1e', 'black'], ['#ffffff', 'white'], ['#e03131', 'red'], ['#1971c2', 'blue'], ['#2f9e44', 'green'], ['#f08c00', 'orange']])
const backgrounds = new Map([['#ffc9c9', 'light-red'], ['#a5d8ff', 'light-blue']])
const invalid = reason => { throw appError(`excalidraw.${reason}`) }
const object = value => value && typeof value === 'object' && !Array.isArray(value)
const add = (counts, key, amount = 1) => { counts[key] = (counts[key] || 0) + amount }

export function hasClipboardType(text, type) {
  if (!text.trimStart().startsWith('{')) return false
  let depth = 0, readingKey = false, key = null, colon = false
  // Recognize a root type property even when later JSON is broken. A mention
  // of the format name in prose or a nested value is ordinary text instead.
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '"') {
      const start = i++
      for (; i < text.length; i++) { if (text[i] === '\\') i++; else if (text[i] === '"') break }
      let token
      try { token = JSON.parse(text.slice(start, i + 1)) } catch { return false }
      if (depth === 1 && readingKey) { key = token; readingKey = false }
      else if (depth === 1 && colon && key === 'type') return token === type
    } else if (char === '{' || char === '[') { depth++; if (depth === 1) readingKey = true }
    else if (char === '}' || char === ']') { if (--depth === 0) return false }
    else if (depth === 1 && char === ',') { readingKey = true; key = null; colon = false }
    else if (depth === 1 && char === ':') colon = true
  }
  return false
}

function validateJson(value) {
  const stack = [[value, 0]]
  let nodes = 0
  while (stack.length) {
    const [item, depth] = stack.pop()
    if (++nodes > limits.jsonNodes || depth > limits.depth) invalid('structure')
    if (typeof item === 'number' && !Number.isFinite(item)) invalid('number')
    if (!item || typeof item !== 'object') continue
    for (const [key, child] of Object.entries(item)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) invalid('field')
      stack.push([child, depth + 1])
      if (stack.length + nodes > limits.jsonNodes) invalid('structure')
    }
  }
}

function validateElement(element, ids) {
  if (!object(element) || typeof element.id !== 'string' || !element.id || element.id.length > 512 || ids.has(element.id)) invalid('ids')
  ids.add(element.id)
  if (typeof element.type !== 'string' || !element.type || element.type.length > 64) invalid('type')
  const numbers = ['x', 'y', 'width', 'height', 'angle', 'strokeWidth', 'roughness', 'opacity']
  if (!numbers.every(key => Number.isFinite(element[key]))) invalid('values')
  const { width, height, strokeWidth, roughness, opacity } = element
  if (width <= 0 || height <= 0 || strokeWidth <= 0 || roughness < 0 || opacity < 0 || opacity > 100) invalid('bounds')
  const styles = ['strokeColor', 'backgroundColor', 'strokeStyle', 'fillStyle']
  if (!styles.every(key => typeof element[key] === 'string' && element[key].length <= 128)) invalid('style')
  const reference = id => typeof id === 'string' && id && id.length <= 512
  if (element.groupIds !== undefined && (!Array.isArray(element.groupIds) || !element.groupIds.every(reference))) invalid('groups')
  for (const key of ['frameId', 'link', 'fileId']) if (element[key] != null && typeof element[key] !== 'string') invalid('references')
  for (const key of ['isDeleted', 'locked']) if (element[key] !== undefined && typeof element[key] !== 'boolean') invalid('state')
  const binding = value => object(value) && reference(value.id) && typeof value.type === 'string'
  if (element.boundElements != null && (!Array.isArray(element.boundElements) || !element.boundElements.every(binding))) invalid('bindings')
}

function convert(element, ids, counts) {
  if (element.isDeleted) { add(counts, 'deletedElements'); return null }
  if (!['rectangle', 'ellipse', 'diamond'].includes(element.type)) { add(counts, 'unsupportedTypes'); return null }
  const bindings = element.boundElements || []
  add(counts, 'droppedBindings', bindings.filter(binding => !ids.has(binding.id)).length)
  if (bindings.some(binding => ids.has(binding.id)) || element.groupIds?.length || element.frameId || element.roundness != null || element.link || element.fileId || element.locked || element.startBinding || element.endBinding || ![0, 1, 2].includes(element.roughness) || !['solid', 'dashed', 'dotted'].includes(element.strokeStyle)) {
    add(counts, 'unsupportedFeatures'); return null
  }
  let color = colors.get(element.strokeColor.toLowerCase()), fill = 'none'
  if (!color) {
    // Another colour is the board's nearest one (#613); one written some other way is black as before.
    color = nearestBoardColor(element.strokeColor)?.color
    add(counts, color ? 'nearestColors' : 'colorsToBlack')
    color ||= 'black'
  }
  if (element.backgroundColor !== 'transparent') {
    let background = backgrounds.get(element.backgroundColor.toLowerCase())
    // A background nearest to black, grey or white (one next to white, say) leaves the stroke's colour,
    // so that the shape is not drawn all in white.
    const nearest = background ? null : nearestBoardColor(element.backgroundColor)
    if (nearest && !nearest.neutral) { background = nearest.color; add(counts, 'nearestColors') }
    if (!background) add(counts, 'backgroundFallbacks')
    else { if (background !== color) add(counts, 'mergedColors'); color = background }
    if (['hachure', 'cross-hatch'].includes(element.fillStyle)) { fill = 'pattern'; add(counts, 'patternFills') }
    else { fill = 'solid'; if (element.fillStyle !== 'solid') add(counts, 'solidFills') }
  }
  const width = element.strokeWidth
  const size = width <= 1.5 ? 's' : width <= 2.5 ? 'm' : width <= 3.5 ? 'l' : 'xl'
  if (![1, 2, 3, 4].includes(width)) add(counts, 'binnedWidths')
  const dash = element.strokeStyle === 'solid' && element.roughness > 0 ? 'draw' : element.strokeStyle
  if (dash === 'draw') add(counts, 'roughLines')
  const rotation = ((element.angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  const cos = Math.cos(rotation), sin = Math.sin(rotation), w = element.width, h = element.height
  const x = element.x + w / 2 - cos * w / 2 + sin * h / 2
  const y = element.y + h / 2 - sin * w / 2 - cos * h / 2
  if (![x, y, x + w, y + h].every(Number.isFinite)) invalid('coordinates')
  return { geo: element.type, x, y, w, h, rotation, color, fill, size, dash, opacity: element.opacity / 100 }
}


export function parseExcalidrawClipboard(text) {
  let value
  try { value = JSON.parse(text) } catch {
    if (hasClipboardType(text, 'excalidraw/clipboard')) invalid('json')
    return null
  }
  if (value?.type !== 'excalidraw/clipboard') return null
  validateJson(value)
  if (!Array.isArray(value.elements) || value.elements.length > limits.elements || value.files !== undefined && !object(value.files)) invalid('list')
  const ids = new Set(), counts = {}
  // Validate every element before filtering anything. An unsupported element
  // cannot conceal a malformed number or duplicate ID and cause partial paste.
  for (const element of value.elements) validateElement(element, ids)
  const shapes = value.elements.map(element => convert(element, ids, counts)).filter(Boolean)
  if (value.files && Object.keys(value.files).length) add(counts, 'unsupportedFiles', Object.keys(value.files).length)
  const nonzero = Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 0))
  // Its notes are said where the notice is shown, in the language then (app-language.js); the message
  // is the Chinese, for what reads it as it is.
  const said = { wording: wording('notices.excalidraw', [nonzero, !shapes.length]) }
  const notice = !shapes.length || Object.keys(nonzero).length ? { source: 'clipboard', message: describe(said, 'zh-cn'), counts: nonzero, ...said } : null
  return { data: { type: 'excalidraw', shapes }, notice }
}
