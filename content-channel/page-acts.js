// What the page's own scripts do, seen as they do it (./sharp.js asks): in the place of a method or a setter of the engine's
// stands one that does the same and tells of it. `acts`: whose, its name, the part of its description that is called, and what
// is told first of whom it was called on and what came of it. `told()`: after each of them.
export function watchActs(acts, told) {
  const watched = acts.map(([target, name, part, heed]) => {
    const own = Object.getOwnPropertyDescriptor(target, name)
    function seenAct(...given) {
      const made = own[part].apply(this, given)
      heed?.(this, made)
      told()
      return made
    }
    return {
      begin: () => Object.defineProperty(target, name, { ...own, [part]: seenAct }),
      end: () => { if (Object.getOwnPropertyDescriptor(target, name)?.[part] === seenAct) Object.defineProperty(target, name, own) },
    }
  })
  return {
    begin() { for (const act of watched) act.begin() },
    end() { for (const act of watched) act.end() },
  }
}
