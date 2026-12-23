import { createElement as h, Fragment, useEffect, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { describeEmbed, embedAsCard, embedShadow, loadEmbedHtml, resolveExternalEmbed, EMBED_FRAME_ATTRIBUTES } from './embed-content.js'
import { Bookmark } from './bookmark.js'
import {loadGeneratedFrame,loadGistFrame,embedRelayFrame} from './content-host.js'
import {embedRelayed} from '../content-channel/index.js'
import {resolveEmbedUrl} from '../model/index.js'
import { useShadow } from './card-shadow.js'
import { FilmBar } from './film-bar.js'
import { useRenderLanguage, useRenderWords, useSay } from './language.js'

export function ContentPlaceholder({ shape, title, message, shadow }) {
  return h('div', { 'data-content-placeholder': '', role: 'status', style: { width: shape.props.w, height: shape.props.h, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 'var(--spacing-sm)', padding: 'var(--spacing-md)', overflow: 'hidden', overflowWrap: 'anywhere', borderRadius: 'var(--radius-md)', boxShadow: shadow, background: 'var(--color-placeholder-surface)', color: 'var(--color-canvas-ink)', fontFamily: 'var(--font-body-md)', fontSize: 'var(--text-body-md)' } },
    h('strong', null, title), h('span', null, message))
}

// WebKit gives a right press to the page in the frame under the pointer even where that frame takes no pointer (#813: the words in it were
// chosen and no menu came). So while a frame is not in use a clear sheet lies over it, which the window does hit: what is pressed there is
// the board's own page's. It is there in use too, letting the pointer through: a frame moved in the document would load its page again.
const covered = (shape, interacting, frame) => h(Fragment, null, frame, h('div', { 'data-embed-cover': shape.id, style: {
  position: 'absolute', left: 'var(--spacing-none)', top: 'var(--spacing-none)', width: shape.props.w, height: shape.props.h,
  pointerEvents: interacting ? 'none' : 'auto',
} }))

function InteractiveFrame({ shape, scene, interacting, frame, serviceId, title, shadow }) {
  const src = frame.src || frame.attributes.src
  return covered(shape, interacting, h('iframe', { ...EMBED_FRAME_ATTRIBUTES, ...frame.attributes, key: frame.key ?? src, src,
    'data-embed-content': shape.id, 'data-external-service': serviceId, ...(interacting && { 'data-canvas-input-owner': 'embed' }),
    tabIndex: interacting ? 0 : -1, title,
    onLoad: event => { if (src && event.currentTarget.isConnected) scene.onEmbedInput?.({ type: 'frame-load', id: shape.id, url: shape.props.url }) },
    onError: event => { if (event.currentTarget.isConnected) scene.onEmbedInput?.({ type: 'frame-error', id: shape.id, url: shape.props.url }) },
    width: shape.props.w, height: shape.props.h,
    style: {
      display: 'block', pointerEvents: interacting ? 'auto' : 'none', borderRadius: 'var(--radius-md)', boxShadow: shadow, background: 'var(--color-surface)',
    } }))
}

// The address the frame of an outside page is to show: null for the page's own; for a player framed by a page
// of the content host's (#781), that page's, and '' until the host has said where it is.
function useRelayAddress(external) {
  const relayed = external && embedRelayed(external.src) ? external.src : null
  const [asked, setAsked] = useState(null)
  useEffect(() => {
    if (!relayed) return undefined
    let current = true
    embedRelayFrame(relayed).then(address => { if (current) setAsked({ source: relayed, address }) })
    return () => { current = false }
  }, [relayed])
  return relayed && (asked?.source === relayed ? asked.address : '')
}

export function Embed({ shape, scene, theme }) {
  const interacting = useValue('embed interaction', () => scene.embedInteraction?.get() === shape.id, [scene, shape.id])
  const held = useValue('embed hold', () => scene.heldEmbeds?.get().includes(shape.id) === true, [scene, shape.id])
  // What it is and why it cannot load, in the 界面语言; `kind` is a mark that never changes with it.
  const words = useRenderWords(), say = useSay(), language = useRenderLanguage()
  // The board's own pages cast none, films their own, and what comes from outside a card's (#512).
  const { kind, draft, ...shown } = describeEmbed(shape), shadow = useShadow(scene, shape, embedShadow(shape))
  // While a page's words are edited in place (#443) and until they are saved, it keeps the page it
  // loaded, as the old one's: saving gives it a new file, which would load the page again mid-edit.
  const pinned = useRef(null)
  if (!(interacting || held) || pinned.current?.id !== shape.id) {
    pinned.current = { id: shape.id, source: shown.source, revision: shape.meta?.cowartHtmlDraftContentHash }
  }
  const { source, revision } = pinned.current
  const duration=Number(shape.meta?.cowartFilmDuration)
  const filmDuration=Number.isFinite(duration)&&duration>0?Math.min(120,Math.max(1,duration)):15
  const external = !source && !draft ? resolveExternalEmbed(shape.props.url) : null
  const relay = useRelayAddress(external)
  const resolved = !source && !draft ? resolveEmbedUrl(shape.props.url) : null
  const gist = resolved?.mode === 'isolated-gist' ? resolved : null
  const loadKey = gist ? `gist:${gist.gistId}` : source
  const [loaded, setLoaded] = useState(null)
  useEffect(() => {
    if (!loadKey) return undefined
    const controller = new AbortController()
    let frame
    const invalidated = error => { if (!controller.signal.aborted) setLoaded({ source: loadKey, revision, error }) }
    const pending = gist
      // In the 界面语言 it is loaded in; a switch later does not load it again (#571).
      ? loadGistFrame(gist.gistId, { signal: controller.signal, onInvalidated: invalidated, language }).then(frame => ({ frame }))
      : loadEmbedHtml(source, { signal: controller.signal }).then(async html => ({ html, frame: await (scene.loadGeneratedFrame || loadGeneratedFrame)(html, { sourceUrl: source.startsWith('/') ? source : undefined, signal: controller.signal }) }))
    pending.then(result => {
        frame = result.frame
        if (controller.signal.aborted) { frame.dispose(); return }
        setLoaded({ source: loadKey, revision, ...result })
      })
      .catch(error => { if (!controller.signal.aborted) setLoaded({ source: loadKey, revision, error }) })
    return () => { controller.abort(); frame?.dispose() }
  }, [loadKey, revision])
  const current = loaded?.source === loadKey && loaded?.revision === revision ? loaded : null
  // The content channel a film's frame was bound to once it loaded, for its play bar (#510).
  const [bound, setBound] = useState(null)
  const channel = bound && bound.frame === current?.frame ? bound.channel : null
  useEffect(() => {
    if (gist && current?.error) scene.onEmbedInput?.({ type: 'frame-error', id: shape.id, url: shape.props.url })
  }, [gist?.gistId, current?.error, scene, shape.id, shape.props.url])
  if (gist) return current?.frame
    ? h(InteractiveFrame, { shape, scene, interacting, frame: current.frame, serviceId: 'G16', title: 'GitHub Gist', shadow })
    : h(ContentPlaceholder, { shape, title: 'GitHub Gist', message: current?.error ? say(current.error) : words.content.loading, shadow })
  if (embedAsCard(shape)) return h(Bookmark, { shape, scene, theme })
  if (!source && !draft) {
    // One frame for one player, empty until its address is known: keyed on the player, not the address.
    const frame = relay === null ? external : { ...external, key: external.src, src: relay || undefined }
    return h(InteractiveFrame, { shape, scene, interacting, frame, serviceId: external.service.id, title: external.service.name, shadow })
  }
  const film = { film: kind === 'film', duration: filmDuration, muted: shape.meta?.cowartFilmMuted === true }
  // What stands for a page or a film not yet there casts no shadow, as the old one's.
  const content = current?.html ? covered(shape, interacting, h('iframe', {
    ...EMBED_FRAME_ATTRIBUTES, 'data-embed-content': shape.id, title: words.kinds[kind], ...current.frame.attributes,
    onLoad: event => { const { frame } = current; setBound({ frame, channel: frame.bind(event.currentTarget, film) }) },
    allow: kind === 'film' ? 'autoplay' : undefined,
    // Its words edited in place (#443), it takes the pointer and the keys, as an outside page in use does.
    ...(interacting && { 'data-canvas-input-owner': 'embed' }), tabIndex: interacting ? 0 : -1,
    width: shape.props.w, height: shape.props.h,
    style: {
      display: 'block', pointerEvents: interacting ? 'auto' : 'none', borderRadius: 'var(--radius-md)', boxShadow: shadow,
      background: 'var(--color-surface)',
    },
  }))
    : h(ContentPlaceholder, {
      shape, title: words.kinds[kind],
      message: current?.error ? say(current.error) : source ? words.content.loading : draft ? words.content.unavailable : words.content.externalPlaceholder,
    })
  if (!film.film) return content
  // A film has its play bar below it, there while it loads too, as the old one's.
  return h('div', { style: { position: 'relative', width: shape.props.w, height: shape.props.h } }, content, h(FilmBar, {
    channel, duration: filmDuration, muted: film.muted, editing: interacting, locked: shape.isLocked === true,
    onMute: muted => scene.onEmbedInput?.({ type: 'film-mute', id: shape.id, muted }),
  }))
}
