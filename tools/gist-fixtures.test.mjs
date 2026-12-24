import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createContext, runInContext } from 'node:vm'
import { GIST_FIXTURE_IDS, createGistFixtures } from './renderer-preview/gist-fixtures.mjs'

// The malicious script run in a frame that has one neighbour in its parent, as far as it needs one; what each try came to.
function attempts(mineFirst) {
  const refused = () => { throw new DOMException('Blocked a frame', 'SecurityError') }
  const neighbour = Object.defineProperties({}, { document: { get: refused }, localStorage: { get: refused } })
  const heard = {}, frame = {
    addEventListener: (type, hear) => { heard[type] = hear }, console: { info: () => {} }, location: { origin: 'http://a.localhost' },
    document: { title: 'mine', write: () => {}, querySelector: () => ({ addEventListener: () => {} }) },
    localStorage: { getItem: () => null, setItem: () => {} }, MessageChannel: class { port1 = {}; port2 = {} },
  }
  frame.window = frame
  // What the script itself has for `window`, and only that, is the same as it.
  const page = createContext(frame), own = runInContext('window', page)
  frame.parent = { frames: mineFirst ? [own, neighbour] : [neighbour, own], postMessage: () => {} }
  const url = `https://gist.github.com/${GIST_FIXTURE_IDS[0]}.js`
  runInContext(createGistFixtures().serve({ url, method: 'GET', resourceType: 'script' }).body, page)
  heard.message({ data: { kind: 'gist-fixture-attacks', parentOrigin: 'http://parent' } })
  return new Map([...frame.__gistFixture.attempts].map(({ label, error, result }) => [label, error ?? `看到了 ${result}`]))
}

test('合成的恶意 Gist 试探的是旁边那个框，不管两个框谁先到（#918）', () => {
  for (const mineFirst of [true, false]) {
    const came = attempts(mineFirst)
    assert.equal(came.get('neighbor-dom'), 'SecurityError')
    assert.equal(came.get('neighbor-storage'), 'SecurityError')
  }
})
