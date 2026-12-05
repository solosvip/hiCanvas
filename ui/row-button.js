import { createElement as h } from 'react'
import { Toolbar as T } from 'radix-ui'
import { IconButton } from './kit/index.js'

// A button in a row read as one toolbar, the arrows moving along it (the navigation, the quick
// buttons, the 操作 panel): the kit's IconButton under the old app's test id, which the new one
// keeps so that the same steps find the same parts.
export const rowButton = (testId, props) => h(T.Button, { asChild: true, key: testId }, h(IconButton, { ...props, 'data-testid': testId }))

// What a pressed button does, its failure, at once or later, told through onError.
export function press(act, onError) {
  try { Promise.resolve(act()).catch(onError) } catch (error) { onError(error) }
}
