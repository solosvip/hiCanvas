// What look.mjs may find and it is meant to be so: in which looks, what, and why.
export const allowed = [
  // A menu, a window or a hint lies over what opened it: that is what it is for.
  [/^(crop|quick|mark|show|drop|toasts)/, /^叠在一起 .*st-(toast|quick)/],
  // The board's name stands at the head of the open panel: the panel leaves it that room.
  [/^layers/, /^叠在一起 st-top.*st-drawer/],
  // The new words of a title are written in a second row under the bar.
  [/^image-words$/, /^一行里高低不齐 st-bar/],
]
