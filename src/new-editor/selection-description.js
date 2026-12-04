// What the old app writes beside the board as the current selection (src/editor/selection.jsx,
// getCowartSelection), field for field, so whoever reads /api/selection (the AI's get_canvas)
// reads the same thing from the new editor. The kind checks are those of src/editor/holderMeta.jsx
// and assets.jsx, written again here: those files reach the restricted tldraw packages.
const HTML_DRAFT_ORIGIN = 'http://cowart.local'
const localAsset = src => typeof src === 'string'
  && (src.startsWith('/page-assets/') || src.startsWith('/assets/') || /^\/c\/[^/]+\/(?:page-assets|assets)\//.test(src))
const htmlAsset = src => localAsset(src) && /\.html?(?:$|[?#])/i.test(src)
const htmlDataUrl = src => typeof src === 'string' && /^data:text\/html(?:;[^,]*)?,/i.test(src)
function htmlAssetFromVirtualUrl(src) {
  if (htmlAsset(src)) return src
  if (typeof src !== 'string') return null
  try {
    const url = new URL(src)
    const asset = `${url.pathname}${url.search}${url.hash}`
    return url.origin === HTML_DRAFT_ORIGIN && htmlAsset(asset) ? asset : null
  } catch { return null }
}
const isHtmlDraft = shape => shape?.type === 'embed'
  && (shape.meta?.cowartHtmlDraft === true || Boolean(htmlAssetFromVirtualUrl(shape.props?.url) || htmlDataUrl(shape.props?.url)))
const isDraftHolder = shape => shape?.type === 'frame' && shape.meta?.cowartAiDraftHolder === true

function describeAsset(asset) {
  if (!asset) return null
  const props = asset.props
  return {
    id: asset.id, type: asset.type, name: props?.name ?? null, src: props?.src ?? null, w: props?.w ?? null, h: props?.h ?? null,
    mimeType: props?.mimeType ?? null, fileSize: props?.fileSize ?? null,
  }
}

// `get(id)` reads a record of the board.
export function describeSelection(ids, get) {
  return {
    selectedShapes: ids.map(id => {
      const shape = get(id), asset = shape?.props?.assetId ? get(shape.props.assetId) : null
      return {
        id, type: shape?.type ?? null, parentId: shape?.parentId ?? null, x: shape?.x ?? null, y: shape?.y ?? null,
        rotation: shape?.rotation ?? null, meta: shape?.meta ?? null,
        isAiImageHolder: shape?.meta?.cowartAiImageHolder === true, isAiDraftHolder: shape?.meta?.cowartAiDraftHolder === true,
        isAiFilmHolder: isDraftHolder(shape) && shape.meta?.cowartAiFilmHolder === true,
        isFilm: isHtmlDraft(shape) && shape.meta?.cowartFilm === true, isAiSlides: shape?.meta?.cowartAiSlides === true,
        isHtmlDraft: isHtmlDraft(shape), props: shape?.props ?? null, asset: describeAsset(asset),
      }
    }),
  }
}
