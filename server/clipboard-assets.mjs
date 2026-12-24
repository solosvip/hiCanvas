import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import { createAttemptFiles } from './asset-attempt-files.mjs'
import { createCanvasMedia } from './canvas-media.mjs'
import { contentAssetType, createContentAssets, namedFile, openContentAsset } from './content-assets.mjs'
import { contentBase, rewriteContentReferences } from './content-references.mjs'
import { createClipboardContent, validateClipboardContent, MAX_CLIPBOARD_BYTES, MAX_CLIPBOARD_FILES, MAX_CLIPBOARD_FILE_BYTES, MAX_CLIPBOARD_RESOURCE_BYTES } from '../engine/index.js'
import { serviceError, serviceSaid } from './words.mjs'

// Copying and pasting with the files that go along. A copy has every file its shapes and pages are shown with on the
// board, another board's pictures too, and says which of the addresses in it had nothing there (#873). Small ones are in
// it whole, so that it can be pasted when the board is gone or in another hiCanvas; larger ones, the pictures, films,
// sound and fonts, are told by where and what they are, and a paste takes them from there.
//
// How much of those goes whole, all together: the user chose copies that are made and pasted at once over large pictures
// that can be pasted on another computer (#959). A paste still takes as much as the clipboard holds: a copy an earlier
// version made has it whole.
const wholeBytes = 1024 * 1024
const virtual = 'http://cowart.local'
const limits = {
  maxFileBytes: MAX_CLIPBOARD_FILE_BYTES, maxBytes: MAX_CLIPBOARD_RESOURCE_BYTES, maxFiles: MAX_CLIPBOARD_FILES,
  recursiveText: true, preserveUrls: true, shown: true, onDisk: true,
}
const attribute = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
const kindOf = type => /^(?:text\/javascript|application\/javascript)/i.test(type) ? 'javascript' : /^text\/css/i.test(type) ? 'css' : /^(?:text\/html|image\/svg\+xml)/i.test(type) ? 'html' : null
const sum = numbers => numbers.reduce((total, one) => total + one, 0)

// The bytes of an open file as they are read, adding up to its fingerprint; it is closed after the last.
async function* bytesOf({ file }, hash) {
  for await (const chunk of file.createReadStream({ highWaterMark: 1024 * 1024 })) { hash.update(chunk); yield chunk }
}
async function fingerprint(opened) {
  const hash = createHash('sha256')
  for await (const chunk of bytesOf(opened, hash)) void chunk
  return hash.digest('hex')
}
// An address a script merely mentions may be of something else than the board (another site's, put together there),
// unless it is written in full, as a copy writes those of the files it has.
const unsure = (value, item) => item?.mention && !/^https?:\/\/cowart\.local\//i.test(value)
function nameIn(path) {
  try { return decodeURIComponent(basename(path)) } catch { return basename(path) }
}

function inlineHtml(value) {
  const match = /^data:text\/html((?:;[^,]*)?),([\s\S]*)$/i.exec(value)
  if (!match) return null
  const input = Buffer.from(match[2]), bytes = Buffer.allocUnsafe(input.length)
  let length = 0
  for (let i = 0; i < input.length; i++) {
    if (input[i] === 37 && /^[\da-f]{2}$/i.test(input.subarray(i + 1, i + 3).toString())) { bytes[length++] = parseInt(input.subarray(i + 1, i + 3).toString(), 16); i += 2 }
    else bytes[length++] = input[i]
  }
  let decoded = bytes.subarray(0, length)
  if (/;base64$/i.test(match[1])) {
    const base64 = decoded.toString('latin1').replace(/[\t\n\r\f ]/g, '')
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length % 4 === 1 || base64.includes('=') && base64.length % 4) {
      throw serviceError('clipboard.dataInvalid')
    }
    decoded = Buffer.from(base64, 'base64')
  }
  if (decoded.length > MAX_CLIPBOARD_BYTES) throw serviceError('clipboard.htmlTooLarge', [], 413)
  return decoded.toString('utf8')
}
function rewriteText(source, base, kind, resolve) {
  const actual = kind === 'html' ? contentBase(source, base) : base
  return rewriteContentReferences(source, (value, item) => {
    if (item.tag === 'base') return '/'
    if (bare(value, item) || actual === base && ofItself(value)) return value
    const replacement = resolve(value, actual, item)
    if (item.mention) return replacement
    // A base is resolved once; local target URLs must not inherit an external base.
    const result = replacement === value && actual !== base ? new URL(value, actual).href : replacement
    return item.attribute ? attribute(result) : result
  }, { modules: true, pictures: true, kind, maxBytes: MAX_CLIPBOARD_BYTES })
}
// A place in the page itself (#end), or nothing at all: as a file's address it would keep to the page as it is now.
const ofItself = value => /^\s*(?:#|$)/.test(value)
// A module by its name alone, which an import map says the address of.
const bare = (value, item) => item.module && !/^(?:[./]|[a-z][a-z\d+.-]*:)/i.test(value)
function references(text, base, kind, visit) {
  if (kind === 'html') base = contentBase(text, base)
  rewriteContentReferences(text, (value, item) => {
    if (item.tag !== 'base' && !bare(value, item)) visit(value, base, item)
    return value
  }, { modules: true, pictures: true, kind })
}

// These are resource-bearing fields, not arbitrary strings or navigation links: each becomes what `address` makes of it,
// or, when it is a page written out, that page as `page` returns it.
function mapFields(content, address, page) {
  const map = (value, base) => {
    const html = inlineHtml(value)
    if (html === null) return address(value, base)
    const next = page(html, base)
    return next === html ? value : `data:text/html;base64,${Buffer.from(next).toString('base64')}`
  }
  for (const asset of content.assets) for (const key of ['src', 'image', 'favicon']) if (typeof asset.props[key] === 'string') asset.props[key] = map(asset.props[key], virtual + '/')
  for (const shape of content.shapes) {
    const source = shape.meta?.cowartHtmlDraftAssetUrl
    const base = typeof source === 'string' && source ? new URL(source, virtual + '/').href : virtual + '/'
    if (shape.type === 'embed') shape.props.url = map(shape.props.url, base)
    if (source) shape.meta.cowartHtmlDraftAssetUrl = map(source, virtual + '/')
  }
}

export function createClipboardAssets(workspace) {
  const media = createCanvasMedia(workspace), collect = createContentAssets(workspace, limits)

  // What is there of the files a copy names and of those they name.
  async function gather(id, paths, parentOrigin) {
    const { path, files } = await collect(paths.map(one => `<img src="${attribute(one)}">`).join(''), { conversationId: id, parentOrigin })
    return new Map([...files].filter(([url, { bytes, size }]) => url !== path && (bytes || size !== undefined)))
  }
  async function pack(id, snapshot, ids, parentOrigin) {
    const content = createClipboardContent(snapshot, ids, { boardId: id }), roots = new Set()
    const find = (value, base) => {
      const file = namedFile(value, base, parentOrigin, id)
      if (file?.shown) roots.add(file.path)
    }
    mapFields(content, (value, base) => {
      if (value.startsWith('blob:')) throw serviceError('clipboard.temporaryAcross')
      find(value, base)
      return value
    }, (html, base) => { references(html, base, 'html', find); return html })

    const there = await gather(id, [...roots], parentOrigin), missing = new Set()
    // Every address of a board's file is written in full, for the paste to know it by.
    const canonical = (value, base, item) => {
      const file = namedFile(value, base, parentOrigin, id)
      if (!file || unsure(value, item) && !there.has(file.path)) return value
      if (!there.has(file.path)) missing.add(file.path)
      const { search, hash } = new URL(value, base)
      return virtual + file.path + search + hash
    }
    mapFields(content, canonical, (html, base) => rewriteText(html, base, 'html', canonical))
    const kept = []
    let weight = 0
    for (const [url, { type, size, bytes, open }] of there) {
      if (!bytes) { kept.push({ url, type, size, open }); weight += size; continue }
      const kind = kindOf(type), data = kind ? Buffer.from(rewriteText(bytes.toString('utf8'), virtual + url, kind, canonical)) : bytes
      content.resources.push({ url, mimeType: type, data: data.toString('base64') }); weight += data.length
    }
    if (missing.size) content.missing = [...missing]

    const words = Buffer.byteLength(JSON.stringify(content))
    if (words > MAX_CLIPBOARD_BYTES || missing.size > MAX_CLIPBOARD_FILES) throw serviceError('clipboard.tooMuch', [], 413)
    const whole = sum(kept.map(one => one.size)) <= wholeBytes && weight <= MAX_CLIPBOARD_RESOURCE_BYTES
      && words + sum(kept.map(one => 4 * Math.ceil(one.size / 3) + one.url.length + one.type.length + 50)) <= MAX_CLIPBOARD_BYTES
    for (const { url, type, size, open } of kept) {
      const opened = await open()
      content.resources.push({ url, mimeType: type, ...whole
        ? { data: (await opened.file.readFile().finally(() => opened.file.close())).toString('base64') }
        : { size, sha256: await fingerprint(opened) } })
    }
    return validateClipboardContent(content)
  }
  async function copy(id, { ids, expectedRevision, recordBasis, parentOrigin = virtual }) {
    return workspace.inspectCommands(id, expectedRevision, () => [{ type: 'copy_content', ids }], async snapshot => {
      try { return await pack(id, snapshot, ids, parentOrigin) } catch (error) {
        throw error.status === 413 ? serviceError('clipboard.tooMuch', [], 413) : error
      }
    }, { recordBasis })
  }

  async function prepare(id, command, parentOrigin) {
    const content = validateClipboardContent(command.content), named = (value, base) => namedFile(value, base, parentOrigin, content.origin.boardId)
    const resources = new Map(content.resources.map(resource => {
      const file = named(resource.url, virtual + '/'), kind = kindOf(resource.mimeType)
      if (!file?.shown || file.path !== resource.url) throw serviceError('clipboard.pathInvalid', [], 403)
      if (resource.mimeType.toLowerCase() !== contentAssetType(file.path).toLowerCase()) throw serviceError('clipboard.typeMismatch')
      // What names other files is always in the copy itself.
      if (resource.data === undefined && kind) throw serviceError('clipboard.missing')
      return [file.path, { ...resource, file, kind, bytes: resource.data === undefined ? null : Buffer.from(resource.data, 'base64') }]
    }))
    const missing = new Set(content.missing), reached = new Set(), queue = []
    const visit = (value, base, item) => {
      const path = named(value, base)?.path
      if (!path || unsure(value, item) && !resources.has(path)) return
      if (!resources.has(path) && !missing.has(path)) throw serviceError('clipboard.missing')
      if (!reached.has(path)) { reached.add(path); if (resources.has(path)) queue.push(path) }
    }
    mapFields(content, (value, base) => {
      if (value.startsWith('blob:')) throw serviceError('clipboard.temporary')
      visit(value, base)
      return value
    }, (html, base) => { references(html, base, 'html', visit); return html })
    while (queue.length) {
      const path = queue.shift(), { kind, bytes } = resources.get(path)
      if (kind) references(bytes.toString('utf8'), virtual + path, kind, visit)
    }
    if (resources.size + missing.size !== reached.size) throw serviceError('clipboard.unreferenced')
    // An address with nothing there gets a new name on this board too, so that it is of no file here or elsewhere.
    const destinations = new Map()
    for (const path of reached) destinations.set(path, await media.assetDestination(id, nameIn(path)))
    const rewrite = (value, base) => {
      const destination = destinations.get(named(value, base)?.path)
      if (!destination) return value
      const { search, hash } = new URL(value, base)
      return destination.assetUrl + (search + hash).replace(/["'<>\\]/g, c => encodeURIComponent(c))
    }
    mapFields(content, rewrite, (html, base) => rewriteText(html, base, 'html', rewrite))
    content.resources = []
    delete content.missing
    const prepared = { ...command, content }
    // The shared submit path validates these commands after checking the basis,
    // still before prepareResources can write any file.
    const files = [...resources].map(([path, { kind, bytes, file, size, sha256 }]) => ({
      ...destinations.get(path),
      ...bytes ? { bytes: kind ? Buffer.from(rewriteText(bytes.toString('utf8'), virtual + path, kind, rewrite)) : bytes } : { from: { file, size, sha256 } },
    }))
    const weights = files.map(file => file.bytes?.length ?? 0)
    if (Math.max(0, ...weights) > MAX_CLIPBOARD_FILE_BYTES || sum(weights) > MAX_CLIPBOARD_RESOURCE_BYTES) throw serviceError('clipboard.tooLarge', [], 413)
    return { command: prepared, files }
  }
  // A file the copy only tells of, from the board it is on, deleted since or not: that very file, by its bytes, or none.
  const kept = { storageFor: workspace.keptStorageFor }
  async function take(created, destination, { file, size, sha256 }) {
    const opened = await openContentAsset(kept, file).catch(() => null), hash = createHash('sha256')
    let same = opened?.size === size
    try {
      if (same) await created.write(destination, bytesOf(opened, hash))
      same &&= hash.digest('hex') === sha256
    } finally { await opened?.file.close() }
    if (!same) throw serviceError('clipboard.sourceGone')
  }
  async function paste(id, { expectedRevision, commands, recordBasis, parentOrigin = virtual }, actor) {
    if (!Array.isArray(commands) || commands.length !== 1 || commands[0]?.type !== 'paste_content') throw serviceError('clipboard.pasteNeeded')
    const created = createAttemptFiles((await workspace.storageFor(id)).canvasDir)
    let prepared
    try {
      return await workspace.submitCommands(id, expectedRevision, actor, async () => {
        prepared = await prepare(id, commands[0], parentOrigin)
        return [prepared.command]
      }, { recordBasis, prepareResources: async () => {
        for (const { bytes, from, ...destination } of prepared.files) await (bytes ? created.write(destination, bytes) : take(created, destination, from))
      } })
    } catch (error) {
      // Only files created by this attempt, never a pre-existing target file.
      const { failures } = await created.rollback()
      if (failures.length) {
        const { message, wording } = serviceSaid('clipboard.cleanupIncomplete')
        throw Object.assign(new AggregateError([error, ...failures], message), { wording })
      }
      throw error
    }
  }
  return { copy, paste }
}
