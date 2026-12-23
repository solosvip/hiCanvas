// The words of the interface, handed over by the host before the interface itself is loaded.
export const words = {}
export const speak = table => {
  Object.assign(words, table)
}
