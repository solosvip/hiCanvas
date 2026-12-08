import { serviceError, serviceSaid } from './words.mjs'
const IMAGE_LIMIT = 20 * 1024 * 1024

export function decodeImage(base64) {
  if (typeof base64 !== 'string' || base64.length > IMAGE_LIMIT * 1.4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw serviceError('images.dataInvalid')
  return imageBytes(Buffer.from(base64, 'base64'))
}
function imageBytes(bytes) {
  if (bytes.length > IMAGE_LIMIT) throw serviceError('images.tooLarge')
  let mimeType, extension
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) { mimeType = 'image/png'; extension = 'png' }
  else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) { mimeType = 'image/jpeg'; extension = 'jpg' }
  else if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') { mimeType = 'image/webp'; extension = 'webp' }
  else throw serviceError('images.outputKinds', [], 502)
  return { bytes, mimeType, extension }
}
export function decodeReference(dataUrl) {
  const match = typeof dataUrl === 'string' && dataUrl.match(/^data:image\/(png|jpeg|webp);base64,(.+)$/s)
  if (!match) throw serviceError('images.referenceKinds')
  return decodeImage(match[2])
}
async function limitedBytes(response, maxBytes) {
  if (Number(response.headers.get('content-length')) > maxBytes) { await response.body?.cancel(); throw serviceError('images.answerTooLarge', [], 502) }
  const chunks = []; let length = 0
  for await (const chunk of response.body || []) {
    length += chunk.length
    if (length > maxBytes) throw serviceError('images.answerTooLarge', [], 502)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
async function jsonRequest(url, options, signal) {
  const response = await fetch(url, { ...options, signal, redirect: 'error' })
  if (!response.ok) {
    await response.body?.cancel()
    // 不回显供应商原始响应，避免其把 Authorization、地址参数或参考图带回界面/日志。
    const advice = response.status === 401 || response.status === 403 ? serviceSaid('images.advice.key')
      : response.status === 429 ? serviceSaid('images.advice.quota') : serviceSaid('images.advice.format')
    throw serviceError('images.httpStatus', [response.status, advice], 502)
  }
  try { return JSON.parse((await limitedBytes(response, IMAGE_LIMIT * 2)).toString()) }
  catch (error) { if (error.status) throw error; throw serviceError('images.answerInvalid', [], 502) }
}
async function downloadImage(src, signal) {
  let url
  try { url = new URL(src) } catch { throw serviceError('images.addressInvalid', [], 502) }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))) throw serviceError('images.addressUnsafe', [], 502)
  // 图片地址通常是独立 CDN；绝不附带模型服务的密钥，也不跟随重定向。
  const response = await fetch(url, { signal, redirect: 'error' })
  if (!response.ok) { await response.body?.cancel(); throw serviceError('images.downloadFailed', [], 502) }
  return imageBytes(await limitedBytes(response, IMAGE_LIMIT))
}

// Gemini 的接口枚举使用比例而非像素尺寸；自定义框映射到最接近的支持比例。
// 来源：https://ai.google.dev/api/generate-content#ImageConfig
function geminiAspectRatio(value) {
  const [w, h] = String(value).split(':').map(Number)
  if (!(w > 0 && h > 0 && Number.isFinite(w / h))) throw serviceError('images.ratioInvalid')
  const supported = ['1:1', '1:4', '4:1', '1:8', '8:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9']
  return supported.reduce((best, ratio) => {
    const distance = r => { const [a, b] = r.split(':').map(Number); return Math.abs(Math.log(w / h / (a / b))) }
    return distance(ratio) < distance(best) ? ratio : best
  })
}

export async function requestImages(model, { prompt, references = [], size, aspectRatio }) {
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 32000) throw serviceError('images.promptLength')
  if (!Array.isArray(references) || references.length > 10) throw serviceError('images.referenceLimit')
  const images = references.map(decodeReference)
  const signal = AbortSignal.timeout(300000)
  try {
    if (model.protocol === 'gemini') {
      const parts = [{ text: prompt.trim() }, ...images.map(image => ({ inlineData: { mimeType: image.mimeType, data: image.bytes.toString('base64') } }))]
      const name = encodeURIComponent(model.model.replace(/^models\//, ''))
      const result = await jsonRequest(`${model.baseUrl}/models/${name}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', ...(model.apiKey ? { 'x-goog-api-key': model.apiKey } : {}) },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], ...(aspectRatio ? { imageConfig: { aspectRatio: geminiAspectRatio(aspectRatio) } } : {}) } })
      }, signal)
      const output = (result.candidates || []).flatMap(candidate => candidate.content?.parts || []).filter(part => part.inlineData && !part.thought)
      if (!output.length || output.length > 4) throw serviceError('images.noImage', [], 502)
      return output.map(part => decodeImage(part.inlineData.data))
    }
    const headers = model.apiKey ? { authorization: `Bearer ${model.apiKey}` } : {}
    let body, path
    if (images.length) {
      body = new FormData(); body.set('model', model.model); body.set('prompt', prompt.trim()); body.set('n', '1')
      if (size) body.set('size', size)
      images.forEach((image, index) => body.append('image[]', new Blob([image.bytes], { type: image.mimeType }), `reference-${index + 1}.${image.extension}`))
      path = '/images/edits'
    } else {
      headers['content-type'] = 'application/json'
      body = JSON.stringify({ model: model.model, prompt: prompt.trim(), n: 1, ...(size ? { size } : {}) }); path = '/images/generations'
    }
    const result = await jsonRequest(model.baseUrl + path, { method: 'POST', headers, body }, signal)
    if (!Array.isArray(result.data) || !result.data.length || result.data.length > 4) throw serviceError('images.imageCount', [], 502)
    const output = []
    for (const image of result.data) output.push(image.b64_json ? decodeImage(image.b64_json) : await downloadImage(image.url, signal))
    return output
  } catch (error) {
    if (error.status) throw error
    if (signal.aborted) throw serviceError('images.timedOut', [], 504)
    throw serviceError('images.unreachable', [], 502)
  }
}
