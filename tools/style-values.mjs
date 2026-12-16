import { parse as parseJs } from '@babel/parser'
import postcss from 'postcss'

// A percentage other than the whole (100%) or nothing (0%) is a chosen value, like a size; so
// is a duration other than none (#422). A number glued to a name (fade-2s) is part of the name.
const share = /(?<![\w.])(?!(?:0|100)(?:\.0+)?%)\d*\.?\d+%/
const duration = /(?<![\w.-])(?!0*\.?0+m?s\b)\d*\.?\d+m?s\b/i

// Where a drawing turns (transform-origin) belongs to the drawing, like its outline (#422).
const drawingProperties = new Set(['transform-origin', 'transformOrigin'])
// How many columns a block runs down is its structure, as a grid's tracks are, neither a colour
// nor a size (#459); the official token export has no unitless values to hold it.
const countProperties = new Set(['column-count', 'columnCount'])

function containsLiteral(value, property = '') {
  if (drawingProperties.has(property)) return false
  if (countProperties.has(property) && /^\s*\d+\s*$/.test(String(value))) return false
  const withoutTokens = String(value).replace(/var\([^)]*\)/g, '')
  return /#[\da-f]{3,8}\b|(?:rgb|hsl)a?\(|\b\d+(?:\.\d+)?(?:px|rem|em|vh|vw|pt)\b/i.test(withoutTokens)
    || share.test(withoutTokens) || duration.test(withoutTokens)
    || /^\s*-?[\d.]+(?:\s|$)/.test(withoutTokens)
    || (/(?:color|fill|stroke|background)$/i.test(property)
      && withoutTokens.trim() !== ''
      && !/^(?:none|transparent|currentColor|inherit|initial|unset)$/i.test(withoutTokens.trim()))
}

// 只检查界面样式；画板记录中的坐标、比例、形状颜色是用户数据。
export function styleLiterals(path, source) {
  const values = []
  if (path.endsWith('.css')) {
    postcss.parse(source).walkDecls(declaration => {
      // An @font-face says which font file a family's face is (its weight, the letters it holds),
      // not how anything looks; and a token cannot stand there, as var() is not read in it (#708).
      if (declaration.parent?.type === 'atrule' && declaration.parent.name === 'font-face') return
      if (containsLiteral(declaration.value, declaration.prop)) values.push(`${declaration.prop}:${declaration.value}`)
    })
  } else if (/\.(?:[jt]sx|js)$/.test(path)) {
    // The interface layer (ui/, ADR 0021) writes elements with createElement in .js files, so
    // there a `style: {…}` property counts like a JSX style attribute.
    const created = path.endsWith('.js')
    const visit = (node, inStyle = false) => {
      if (!node || typeof node !== 'object') return
      const style = inStyle || (node.type === 'JSXAttribute' && node.name?.name === 'style')
        || (created && node.type === 'ObjectProperty' && (node.key?.name ?? node.key?.value) === 'style')
      if (style && node.type === 'ObjectProperty') {
        const key = node.key.name ?? node.key.value ?? ''
        if (node.value.type === 'NumericLiteral' || (node.value.type === 'StringLiteral' && containsLiteral(node.value.value, key))) {
          values.push(`${key}:${node.value.value}`)
        }
      }
      for (const [key, child] of Object.entries(node)) {
        if (['loc', 'start', 'end', 'extra', 'comments'].includes(key)) continue
        if (Array.isArray(child)) child.forEach(item => visit(item, style))
        else if (child && typeof child === 'object') visit(child, style)
      }
    }
    visit(parseJs(source, { sourceType: 'module', plugins: ['jsx', 'typescript'] }))
  }
  return values.sort()
}

export function addedStyleLiterals(current, baseline = []) {
  const available = new Map()
  baseline.forEach(value => available.set(value, (available.get(value) ?? 0) + 1))
  return current.filter(value => {
    const count = available.get(value) ?? 0
    if (count > 0) { available.set(value, count - 1); return false }
    return true
  })
}
