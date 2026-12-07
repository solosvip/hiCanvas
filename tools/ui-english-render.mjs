import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UiLanguage } from '../ui/language.js'
import { hasChinese } from './check-language.mjs'

// A part of the interface drawn in English (#538), as the 界面语言 picks it: the editing layer's
// preference set, the part drawn under UiLanguage (with the host's `describe`, #540); its markup.
export function drawInEnglish(interaction, node, { describe } = {}) {
  interaction.setPreferences({ language: 'en' })
  return renderToStaticMarkup(h(UiLanguage, { interaction, describe }, node))
}

// That no Chinese is left in what was drawn, saying where the first is if there is any.
export function noChinese(markup) {
  const at = [...markup].findIndex(letter => hasChinese(letter))
  assert.equal(at, -1, `英文下还有中文：…${[...markup].slice(Math.max(0, at - 60), at + 30).join('')}…`)
}
