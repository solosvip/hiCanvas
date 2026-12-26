// The layer list's edits (#979), each one semantic command through the session's usual commit path,
// so each is one undo step and carries the same revision checks as every other edit.
export function createLayerEditing({ session }) {
  return {
    renameShape(id, name) { return session.commitCommands([{ type: 'rename_shape', id, name }]) },
  }
}
