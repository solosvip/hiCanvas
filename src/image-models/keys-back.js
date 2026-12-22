// The keys given back to `field`, which had them when a form was sent: a form that cannot be used while it
// is saved lets go of them, and the page has them after. Not when something else was pressed meanwhile (#723).
export function keysBack(field) {
  const page = field?.ownerDocument, active = page?.activeElement
  if (field?.isConnected && (!active || active === page.body)) field.focus({ preventScroll: true })
}
