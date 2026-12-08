import { createHash } from 'node:crypto'
import { normalizeGistId } from '../model/index.js'
import { serviceError, serviceWords } from './words.mjs'

// Immutable local code only, one for each language the page can be in: what it says when the Gist
// does not load. Its hash authorizes no caller-provided script.
const bootstrapIn = failed => [
  "(()=>{let failed=false;const fail=()=>{failed=true;let n=document.getElementById('hicanvas-gist-status');",
  "if(!n){n=document.createElement('p');n.id='hicanvas-gist-status';n.setAttribute('role','status');document.body.prepend(n)}",
  `n.textContent=${JSON.stringify(failed)}};`,
  "document.addEventListener('error',e=>{if(['SCRIPT','LINK'].includes(e.target?.tagName))fail()},true);",
  "addEventListener('securitypolicyviolation',fail);",
  "document.addEventListener('load',e=>{if(!failed&&e.target?.hasAttribute?.('data-hicanvas-gist'))",
  "document.getElementById('hicanvas-gist-status')?.remove()},true)})();",
].join('')
const bootstraps = new Map(['zh-cn', 'en'].map(language => {
  const code = bootstrapIn(serviceWords(language).content.gistFailed)
  return [language, { code, hash: createHash('sha256').update(code).digest('base64') }]
}))

// The page that shows the Gist `value`, in `language`: the one the request that asks for it reads.
export function createGistPublication(value, language = 'zh-cn') {
  const gistId = normalizeGistId(value)
  if (!gistId) throw serviceError('content.gistIdInvalid')
  const script = `https://gist.github.com/${gistId}.js`
  const bootstrap = bootstraps.get(language) ?? bootstraps.get('zh-cn'), loading = serviceWords(language).content.gistLoading
  const marked = language === 'en' ? 'en' : 'zh-CN'
  const html = `<!doctype html><html lang="${marked}"><head><meta charset="utf-8"><title>GitHub Gist</title><script>${bootstrap.code}</script></head>`
    + `<body><p id="hicanvas-gist-status" role="status">${loading}</p><script data-hicanvas-gist src="${script}"></script></body></html>`
  return {
    path: '/gist.html',
    files: new Map([['/gist.html', { bytes: Buffer.from(html), type: 'text/html; charset=utf-8' }]]),
    policy: `default-src 'none'; script-src 'sha256-${bootstrap.hash}' ${script}; script-src-attr 'none'; `
      + "style-src 'unsafe-inline' https://github.githubassets.com/assets/; img-src data:; connect-src 'none'; frame-src 'none'; "
      + "object-src 'none'; font-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'",
  }
}
