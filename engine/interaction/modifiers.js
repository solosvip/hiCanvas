// The key that goes with shortcuts: Command on a Mac, Ctrl elsewhere. The host says
// which, so that nothing here asks what it runs on.
export const holdsCommand = (input, { snapModifier }) => Boolean(input[snapModifier === 'meta' ? 'metaKey' : 'ctrlKey'])
