// Rows that fit only some chosen objects (#549), as every menu reads them: 自动大小 for one text of
// fixed width, the frame's two, and what a chosen embed or bookmark can be turned into.

// What an embed or a bookmark turns into, by the row's test id.
export const conversions = Object.freeze([['convert-to-bookmark', 'bookmark'], ['convert-to-embed', 'embed']])
const chosenActions = Object.freeze(['auto-size', 'fit-frame', 'remove-frame'])

// Which of them the editing layer offers now, by name: the actions above and 'bookmark' or 'embed'.
export const chosenRowsFor = interaction => [
  ...chosenActions.filter(id => interaction.canRunAction(id)),
  ...conversions.filter(([, to]) => interaction.embed({ type: 'conversion-intent', to })).map(([, to]) => to),
]

// Turns the chosen embed into a bookmark or back, where it still can.
export function turnInto(interaction, to) {
  const intent = interaction.embed({ type: 'conversion-intent', to })
  return intent && interaction.embed(intent)
}
