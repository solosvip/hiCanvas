import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareFilmAssets } from '../content-channel/film-frame-ready.js'
import { SYSTEM_FONT_FACES } from '../content-channel/system-fonts.js'

// A film's page as far as the wait for its fonts looks at it: nothing in it but those that could not be loaded.
const pageMissing = families => ({
  images: [], querySelectorAll: () => [], documentElement: { getBoundingClientRect() {} }, defaultView: {},
  fonts: Object.assign(families.map(family => ({ family, status: 'error' })), { ready: Promise.resolve() }),
})
// The families of the faces a page in the 中文界面 gets from us, as they are written there.
const ours = [...new Set([...SYSTEM_FONT_FACES.matchAll(/font-family:([^;]+);/g)].map(([, family]) => family))]

test('我们给内容页加的系统字体找不到，不拦影片导出（#888）', async () => {
  assert.ok(ours.length > 1, SYSTEM_FONT_FACES)
  await prepareFilmAssets(pageMissing(ours))
  // A browser may give a family's name in quotes.
  await prepareFilmAssets(pageMissing(ours.map(family => `"${family}"`)))
})

test('影片自己写的字体坏了照旧不导出，名字起得和我们的像也一样（#888）', async () => {
  for (const family of ['FilmTitle', 'hicanvas-title', `${ours[0]}-2`, `"my ${ours[0]}"`]) {
    await assert.rejects(prepareFilmAssets(pageMissing([...ours, family])), /影片字体加载失败/, family)
  }
})
