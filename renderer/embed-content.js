import { EMBED_SERVICES, PICTURE_ADDRESS, resolveEmbedUrl, getEmbedServiceConstraints } from '../model/index.js'
import {contentSandbox} from '../content-channel/index.js'
import { shadows } from './card-shadow.js'
import { renderError } from './words.js'
import { serviceAway } from './content-turns.js'

// Until a validated publication supplies its own attributes, the frame is opaque.
export const EMBED_FRAME_ATTRIBUTES = Object.freeze({ sandbox: contentSandbox(), referrerPolicy: 'no-referrer', tabIndex: -1, draggable: false, frameBorder: '0' })
const virtualOrigin = 'https://cowart.local'

// Second approved constructor: resolveExternalEmbed only attaches these to
// model's HTTPS provider whitelist. Preserve the observed #83 permissions.
// A word the browser does not know is left out: it would be ignored all the same, and WebKit says on the
// console, at every frame, that it knows no allow-presentation (casting, which Chromium has) (#693).
const known = word => globalThis.document?.createElement?.('iframe').sandbox?.supports?.(word) !== false
const frame = extra => {
  const words = `allow-popups ${extra ? extra + ' ' : ''}allow-scripts allow-same-origin allow-forms`.split(' ').filter(known).join(' ')
  return Object.freeze({
    sandbox: words, referrerPolicy: 'strict-origin-when-cross-origin', allowFullScreen: true, tabIndex: -1, draggable: false, frameBorder: '0',
  })
}
const entry = (id, minimumObserved, extra = {}) => {
  const { name, size } = EMBED_SERVICES.find(service => service.id === id)
  const constraints = getEmbedServiceConstraints(id)
  return Object.freeze({ id, name, size: Object.freeze(size), minimumObserved: minimumObserved && Object.freeze(minimumObserved), canResize: constraints.canResize, lockAspectRatio: constraints.lockAspectRatio, attributes: frame(''), convert: (_url, raw) => { const result = resolveEmbedUrl(raw); return result?.id === id ? result.src : null }, ...extra })
}

// Independent black-box samples from the running legacy UI (2026-11-25).
// The observed limits describe that probe, not independently inferred minW/minH.
// Permissions preserve legacy behavior per #83 and ADR0013's controlled boundary.
export const EXTERNAL_EMBED_SERVICES = Object.freeze([
  entry('G05', [300, 300], { attributes: frame('allow-top-navigation') }),
  entry('G06', [200, 200]),
  entry('G07', [200, 200]),
  entry('G08', [200, 200], { attributes: frame('allow-presentation') }),
  entry('G09', [260, 100]),
  entry('G10', [300, 300]),
  entry('G11', [300, 300]),
  entry('G12', null),
  entry('G13', [355.556, 200], { attributes: frame('allow-popups-to-escape-sandbox allow-presentation') }),
  entry('G14', [460, 360], { attributes: frame('allow-popups-to-escape-sandbox') }),
  entry('G15', [460, 360], { attributes: frame('allow-popups-to-escape-sandbox') }),
  entry('G17', [200, 200]),
  entry('G18', [200, 200]),
  // #83 preserves observed permissions, including provider-specific capabilities.
  entry('G19', [200, 500]),
  entry('G20', [355.556, 200]),
  entry('G21', [200, 200]),
  entry('G22', [200, 200]),
])

export function resolveExternalEmbed(value) {
  const source = resolveEmbedUrl(value)
  if (!source || source.mode === 'isolated-gist') return null
  const service = EXTERNAL_EMBED_SERVICES.find(service => service.id === source.id)
  return { service, src: source.src, attributes: service.attributes }
}

function assetUrl(value, extensions = /\.html?$/i) {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value, virtualOrigin)
    if (![virtualOrigin, 'http://cowart.local'].includes(url.origin)) return null
    const parts = url.pathname.split('/').slice(1).map(decodeURIComponent)
    if (parts.some(part => !part || ['.', '..'].includes(part) || /[\\/\0]/.test(part))) return null
    const local = parts[0] === 'c' ? parts.slice(2) : parts
    if (!(local[0] === 'assets' && local.length === 2 || local[0] === 'page-assets' && local.length === 3)) return null
    return extensions.test(parts.at(-1)) ? `${url.pathname}${url.search}${url.hash}` : null
  } catch { return null }
}

const inlineHtml = value => typeof value === 'string' && /^data:text\/html(?:;[^,]*)?,/i.test(value)
export function describeEmbed(shape) {
  const source = inlineHtml(shape.props.url) ? shape.props.url : assetUrl(shape.meta?.cowartHtmlDraftAssetUrl) || assetUrl(shape.props.url)
  const draft = !!source || shape.meta?.cowartHtmlDraft === true
  // What it is, as a mark that never changes with the 界面语言 (its name is the renderer's words, kinds).
  const kind = shape.type === 'bookmark' ? 'bookmark' : !draft ? 'external'
    : shape.meta?.cowartFilm ? 'film' : shape.meta?.cowartAiSlidesParentShapeId ? 'slides' : 'page'
  return { kind, source: shape.type === 'bookmark' ? null : source, draft }
}

// An embed whose address no service takes, that is no page of the board's own and no
// Gist: the page draws it as a link card, and an export draws the same card (#274).
// 2026-12-04 对照隔离旧版：旧版导出把这种嵌入的网页元素原样塞进 SVG，看不到画面上的卡片。
export function embedAsCard(shape) {
  if (shape.type !== 'embed') return false
  const { source, draft } = describeEmbed(shape), resolved = resolveEmbedUrl(shape.props.url)
  return !source && !draft && !resolveExternalEmbed(shape.props.url) && resolved?.mode !== 'isolated-gist'
}

// The shadow it casts (#512). 2026-12-05 对照旧版：生成的网页（连同幻灯片的页）的投影被外框裁掉，
// 看不到；影片露出它自己的那层；书签、外部嵌入和画成卡片的地址是卡片的两层。
export function embedShadow(shape) {
  if (shape.type === 'bookmark') return shadows.card
  const { kind, draft } = describeEmbed(shape)
  return !draft ? shadows.card : kind === 'film' ? shadows.film : null
}

async function readAsset(url, { fetcher, signal }, image = false) {
  const response = await fetcher(url, { method: 'GET', mode: 'same-origin', credentials: 'same-origin', redirect: 'error', signal })
    .catch(error => { throw signal?.aborted ? error : serviceAway(error) })
  if (!response.ok) throw renderError('content.loadFailed', [response.status])
  const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  if (image ? !/^image\/(?:png|jpe?g|gif|webp|avif|apng|svg\+xml)$/i.test(type) : type !== 'text/html') throw renderError('content.wrongType')
  if (!image) return response.text()
  const bytes = new Uint8Array(await response.arrayBuffer()), chunks = []
  for (let offset = 0; offset < bytes.length; offset += 32768) chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 32768)))
  return `data:${type};base64,${btoa(chunks.join(''))}`
}

// A page's HTML just as it is saved, its pictures by their addresses: the content host gives them from there. Written
// into it, they made big ones too much to open, and an edit of a word saved them with the page for good (#859).
export async function loadEmbedHtml(source, { fetcher = globalThis.fetch, signal } = {}) {
  let html
  if (inlineHtml(source)) {
    // 浏览器 data URL 解码能保留裸百分号并处理百分号编码的 base64；与旧版一致。
    // 此处仅接受 data:text/html，既不请求 HTTP，也不经本机资源 fetcher。
    try { html = await (await globalThis.fetch(source, { signal })).text() }
    catch (error) { if (signal?.aborted) throw error; throw renderError('content.unreadable', [], { cause: error }) }
  } else {
    const url = assetUrl(source)
    if (!url) throw renderError('content.notOwn')
    html = await readAsset(url, { fetcher, signal })
  }
  if (!html.trim()) throw renderError('content.empty')
  return html
}

// The same HTML with the boards' pictures written into it, for a file that shows them wherever it is opened
// (导出为 HTML). One that cannot be read keeps its address.
export async function writePicturesIn(html, { fetcher = globalThis.fetch, signal } = {}) {
  const references = new Map(), here = globalThis.location?.origin
  for (const match of html.matchAll(PICTURE_ADDRESS)) {
    const url = assetUrl(match[0].startsWith(here + '/') ? match[0].slice(here.length) : match[0], /\.(?:apng|avif|gif|jpe?g|png|svg|webp)$/i)
    if (url) references.set(match[0], url)
  }
  const images = new Map()
  for (const url of new Set(references.values())) {
    signal?.throwIfAborted()
    try { images.set(url, await readAsset(url, { fetcher, signal }, true)) }
    catch (error) { if (signal?.aborted || error.name === 'AbortError') throw error }
  }
  return html.replace(PICTURE_ADDRESS, value => images.get(references.get(value)) || value)
}
