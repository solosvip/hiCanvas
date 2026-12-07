// Development switch for the new editor (#395): `?editor=new` opens boards in it until
// `?editor=old`. Only development builds ask (src/conversations/ConversationApp.jsx); the
// installed app always opens the old editor.
const KEY = 'hicanvas:editor'

export function wantsNewEditor({ search = '', storage = null } = {}) {
  const asked = new URLSearchParams(search).get('editor')
  try {
    if (asked === 'new') storage?.setItem(KEY, 'new')
    else if (asked === 'old') storage?.removeItem(KEY)
    return asked === 'new' || asked !== 'old' && storage?.getItem(KEY) === 'new'
  } catch { return asked === 'new' }
}

// The minimal interface (#444) in place of the default one, for this opening only: `?ui=minimal`.
export const wantsMinimalUi = ({ search = '' } = {}) => new URLSearchParams(search).get('ui') === 'minimal'
