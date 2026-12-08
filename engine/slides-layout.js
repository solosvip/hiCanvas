import { isGeneratedHtmlEmbed } from './generated-html.js'
import { editError } from './words.js'

export const isSlidesContainer = shape => shape?.type === 'frame' && shape.meta?.cowartAiSlides === true

// A page of a slide set: an image, or HTML hiCanvas made (not an arbitrary online embed).
export const isSlidesPage = shape => shape?.type === 'image' || isGeneratedHtmlEmbed(shape)

const normalizeDimension = value => Math.max(1, Number(value) || 1)

/** Read-only direct pages, ordered by local horizontal center then parent index. */
export function getSlidesPages(container, children) {
  if (!isSlidesContainer(container)) return []
  return children.filter(shape => shape.parentId === container.id && isSlidesPage(shape)).sort((a, b) =>
    (a.x + normalizeDimension(a.props.w) / 2) - (b.x + normalizeDimension(b.props.w) / 2) || (a.index < b.index ? -1 : a.index > b.index ? 1 : a.id.localeCompare(b.id)))
}

const parameter = (value, fallback) => { const number = Number(value); return Number.isFinite(number) && number !== 0 ? number : fallback }
export function getSlidesSpacing(container, pages = []) {
  const padding = parameter(container.meta?.cowartAiSlidesPadding, 12)
  let gap = parameter(container.meta?.cowartAiSlidesGap, 32)
  // Keep consecutive centers at least one unit apart. Extreme saved negative
  // gaps must not reverse order and make the legacy timer write forever.
  for (let i = 1; i < pages.length; i++) gap = Math.max(gap, 1 - (normalizeDimension(pages[i - 1].props.w) / 2 + normalizeDimension(pages[i].props.w) / 2))
  return { padding, gap }
}

/** Pure plan shared by finalized commands and the legacy adapter; never writes. */
export function planSlidesLayout(container, children) {
  const pages = getSlidesPages(container, children)
  if (!pages.length) return []
  const { padding, gap } = getSlidesSpacing(container, pages)
  let cursor = padding, height = 0
  const updates = []
  for (const page of pages) {
    const w = normalizeDimension(page.props.w), h = normalizeDimension(page.props.h)
    if (![cursor, padding, w, h].every(Number.isFinite)) throw editError('slides.tooLarge', [], { code: 'slides-layout-overflow' })
    if (Math.abs(page.x - cursor) > .01 || Math.abs(page.y - padding) > .01 || page.rotation !== 0) updates.push({ id: page.id, type: page.type, x: cursor, y: padding, rotation: 0 })
    cursor += w + gap
    height = Math.max(height, h)
  }
  const w = Math.max(1048, cursor - gap + padding), h = Math.max(600, height + padding * 2)
  if (![cursor, w, h].every(Number.isFinite)) throw editError('slides.tooLarge', [], { code: 'slides-layout-overflow' })
  if (Math.abs(container.props.w - w) > .01 || Math.abs(container.props.h - h) > .01) updates.push({ id: container.id, type: container.type, props: { w, h } })
  return updates
}
