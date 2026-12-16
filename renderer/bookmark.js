import { createElement as h, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { cardPaint } from './palette.js'
import { shadows, useShadow } from './card-shadow.js'
import { cardRadius } from './text-tokens.js'
import { ExternalLink } from 'lucide'
import { Icon } from './icon-element.js'
import { useRenderWords } from './language.js'

function linkUrl(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url : null } catch { return null }
}

function imageUrl(value) {
  if (typeof value !== 'string') return null
  if (/^data:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml)[;,]/i.test(value)) return value
  if (/^\/(?!\/)/.test(value)) return value
  const url = linkUrl(value)
  if (url?.hostname === 'cowart.local') return url.pathname + url.search
  return url?.href || null
}

const clamp = lines => ({ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, overflow: 'hidden', textOverflow: 'ellipsis', overflowWrap: 'anywhere' })
const linkStyle = { display: 'flex', minWidth: 0, color: 'inherit', textDecoration: 'none' }

export function LinkIcon(props) {
  return h(Icon, { icon: ExternalLink, 'data-bookmark-link-icon': '', width: 15, height: 15, stroke: 'currentColor', style: { flexShrink: 0 }, ...props })
}

function Favicon({ src }) {
  const [failed, setFailed] = useState(false)
  return src && !failed ? h('img', { 'data-bookmark-favicon': '', src, alt: '', draggable: false, width: 16, height: 16, referrerPolicy: 'no-referrer', onError: () => setFailed(true), style: { flexShrink: 0 } }) : h(LinkIcon)
}

// The heights of cards without a picture in the legacy editor: with a title 101,
// with the address alone 46. Neither has room for a picture.
const titledHeight = 101
const frameHeight = 2 + 12 * 2, titleHeight = 29.6, titleLine = 21.6, addressHeight = 17, lineHeight = 18
// A picture lower than its button would be hidden behind it.
const tileSize = 32, tileInset = 6, pictureHeight = tileSize + tileInset * 2
const cover = { position: 'absolute', inset: 0, boxSizing: 'border-box', pointerEvents: 'none' }

// Document card metrics measured from the running legacy UI, not application
// chrome. Width/height always come from the record, including compact cards.
// 2026-11-30 在隔离旧版逐像素读（浅深两套，4 倍）：1 宽的边、圆角 6；图片区四周压在图
// 下面一道 1 宽的线，底边再加 1 宽作与文字区的分隔；资料还没取到时图片区是灰底，取到了
// 但没有图就不留图片区；文字区浅浅一层底；打开链接的底片 32 见方，距右上角各 6。
// 没有图时描述按剩下的高度画几行，一行也放不下就不画，不切半行（旧版这时不画描述）。
// 有图的卡片也一样：图片区至少放得下那块底片，放不下就不留；地址总在，其余按剩下的高度画。
// `blank` keeps the picture's place grey, for a picture that may not be read.
// Exports measure this card and draw it again (export-bookmark.js).
export function Bookmark({ shape, scene, theme, blank }) {
  const { board } = useRenderWords()
  const asset = useValue('bookmark metadata', () => shape.props.assetId ? scene.store.get(shape.props.assetId) : null, [scene, shape.props.assetId])
  const metadata = asset?.type === 'bookmark' ? asset.props : {}, url = linkUrl(shape.props.url), shadow = useShadow(scene, shape, shadows.card)
  const [failedImage, setFailedImage] = useState(null), paint = cardPaint(theme), { w, h: height } = shape.props
  const title = metadata.title || '', description = metadata.description || '', candidate = imageUrl(metadata.image), image = candidate !== failedImage ? candidate : null, favicon = imageUrl(metadata.favicon)
  const spare = height - frameHeight - addressHeight - (title ? titleHeight : 0)
  const area = spare < pictureHeight ? null : image ? 'image' : blank || (!asset && height > titledHeight) ? 'blank' : null
  const room = area ? spare - pictureHeight : spare, tight = !area && title && room < 0, titleLines = room >= titleLine ? 2 : 1
  const lines = Math.min(3, area ? Math.max(0, Math.floor((room - (titleLines - 1) * titleLine - 16) / lineHeight)) : Math.max(1, Math.floor((room - 8) / lineHeight)))
  const picture = { position: 'relative', display: 'block', boxSizing: 'border-box', width: '100%', height: '100%', borderBottom: `1px solid ${paint.muted}` }
  // Opened by a click, but no stop of Tab, as the old card's links (#498): Tab from the board goes on to 将焦点移至画布.
  const link = { href: url?.href, target: '_blank', rel: 'noopener noreferrer', draggable: false, tabIndex: -1, style: { ...linkStyle, maxWidth: '100%' } }
  const words = () => h('p', { 'data-bookmark-description': '', style: { ...clamp(lines), width: '100%', margin: '4px 0', fontSize: 12, lineHeight: `${lineHeight}px` } }, description)
  // The card's own fonts, without the interface's Chinese face: an exported picture has none (#708).
  const card = { width: w, height, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', overflow: 'hidden', border: `1px solid ${paint.border}`,
    borderRadius: cardRadius, background: paint.background, color: paint.ink, fontFamily: 'var(--font-card)', fontSize: 12, boxShadow: shadow }
  return h('div', { 'data-bookmark': shape.id, style: card },
    area ? h('div', { 'data-bookmark-preview': area, style: { position: 'relative', flex: '1 1 auto', minHeight: 0 } },
      h('div', { style: { ...cover, borderRadius: '4px 4px 0 0', boxShadow: `inset 0 0 0 1px ${paint.line}` } }),
      image ? h('img', { 'data-bookmark-image': '', src: image, alt: title, draggable: false, referrerPolicy: 'no-referrer', onError: () => setFailedImage(image), style: { ...picture, objectFit: 'cover' } }) : h('div', { style: { ...picture, background: paint.muted } }),
      image ? h('a', {
        ...link, 'data-bookmark-tile': '', title: shape.props.url, 'aria-label': board.openLink,
        style: {
          ...linkStyle, position: 'absolute', right: tileInset, top: tileInset, width: tileSize, height: tileSize,
          alignItems: 'center', justifyContent: 'center', borderRadius: 4, background: paint.background,
        },
      }, h(LinkIcon)) : null) : null,
    h('div', { 'data-bookmark-copy': '', style: { boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: tight || !(title || description) ? 'center' : 'flex-start', flex: area ? '0 0 auto' : '1 1 auto', padding: 12, minHeight: 0, background: paint.copy } },
      title ? h('a', link, h('h2', { 'data-bookmark-title': '', style: { ...clamp(titleLines), boxSizing: 'border-box', maxHeight: 51.2, margin: 0, paddingBottom: tight ? 0 : 4, fontSize: 16, lineHeight: 1.6, fontWeight: 700 } }, title)) : null,
      // A column that wraps: what does not fit goes beside it, out of sight.
      !description || tight || !lines ? null : area ? words() : h('div', { style: { display: 'flex', flexFlow: 'column wrap', flex: '1 1 0', minHeight: 0, width: '100%', overflow: 'hidden' } }, h('div', { style: { width: '100%' } }), words()),
      tight ? null : h('a', { ...link, style: { ...link.style, alignItems: 'center', gap: 8, height: addressHeight, lineHeight: `${addressHeight}px`, flexShrink: 0, marginTop: area ? (description && lines ? 8 : 0) : title || description ? 'auto' : 0 } }, h(Favicon, { src: favicon, key: favicon || 'missing' }), h('span', { 'data-bookmark-url': '', style: { overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' } }, url?.hostname.replace(/^www\./, '') || shape.props.url))))
}
