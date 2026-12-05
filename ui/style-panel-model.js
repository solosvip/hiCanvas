// What the style panel offers (#441): while something is chosen, the styles it has (each that some
// of it takes); else those the tool in hand makes its shape with, none for a tool that makes none.
// The AI tools are left out: the old panel offers their frame's size there instead (C05, to come).
// Each with its choices and the value it shows, null while the chosen differ.
export function panelStyles(styles, toolId) {
  const keys = styles.source === 'selection' ? Object.keys(styles.styles).filter(key => styles.styles[key].state !== 'unsupported')
    : toolId?.startsWith('ai-') ? [] : styles.toolKeys
  return Object.fromEntries(keys.map(key => [key, { choices: styles.styles[key].choices, value: styles.styles[key].value ?? null }]))
}
