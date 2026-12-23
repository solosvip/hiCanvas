import {createCowartHtmlDraftDomEditorSession,serializeCowartHtmlDraftDocument,COWART_DOM_EDITOR_HOVER_ATTRIBUTE,COWART_DOM_EDITOR_SELECTED_ATTRIBUTE,COWART_DOM_EDITOR_EDITABLE_ATTRIBUTE,COWART_DOM_EDITOR_ADDED_CONTENTEDITABLE_ATTRIBUTE} from './dom-editor.js'
import {MAX_EDIT_HTML_BYTES,CONTENT_DEFAULT_MARK,cleanEditHtml} from './edit-protocol.js'
import {writtenFonts} from './system-fonts.js'
import {contentError,contentFault} from './words.js'

// Where an attribute, a style or a script may name a board's file: a whole address, never the end of a longer one.
const ADDRESS=/(?<![\w.:/-])(?:https?:\/\/[^/"'()\s<>]+)?\/(?:c|assets|page-assets)\/[^"'()\s<>]+/g
// All DOM parsing stays in this instance's realm. Never ask the parent to parse
// returned HTML: resource-loading side effects must keep the child's authority.
function restoreResources(original,root,parentOrigin){
  const normalize=text=>{
    for(const origin of ['http://cowart.local','https://cowart.local',parentOrigin])for(const prefix of ['/c/','/assets/','/page-assets/'])text=text.replaceAll(origin+prefix,prefix)
    return text
  }
  const byId=new Map([...root.querySelectorAll('[id]')].map(element=>[element.id,element]))
  const walk=(before,after)=>{
    if(!after||before.tagName!==after.tagName)return
    for(const attribute of before.attributes)if(after.getAttribute(attribute.name)===normalize(attribute.value))after.setAttribute(attribute.name,attribute.value)
    if(['SCRIPT','STYLE'].includes(before.tagName)&&after.textContent===normalize(before.textContent))after.textContent=before.textContent
    for(let i=0;i<before.children.length;i++){
      const child=before.children[i]
      walk(child,child.id?byId.get(child.id):after.children[i])
    }
  }
  walk(original.documentElement,root)
  // What the page's scripts put in moves the elements after it out of their places. An address that
  // the page spells in one way only has that spelling back wherever it is.
  const spellings=new Map()
  eachText(original.documentElement,text=>{
    for(const [spelling] of text.matchAll(ADDRESS)){
      const plain=normalize(spelling)
      spellings.set(plain,(spellings.get(plain)??spelling)===spelling?spelling:plain)
    }
    return text
  })
  eachText(root,text=>text.replace(ADDRESS,address=>spellings.get(address)??address))
}
// The attributes of an element and all in it, and the text of its scripts and styles, as `change` returns them.
function eachText(root,change){
  for(const element of [root,...root.querySelectorAll('*')]){
    for(const attribute of element.attributes){
      const text=change(attribute.value)
      if(text!==attribute.value)attribute.value=text
    }
    if(!['SCRIPT','STYLE'].includes(element.tagName))continue
    const text=change(element.textContent)
    if(text!==element.textContent)element.textContent=text
  }
}
export async function createContentEditController(host,{instanceId,parentOrigin,onChange,onRequestExit,signal}){
  const response=await host.fetch('/.hicanvas-channel/'+instanceId+'/edit-source.txt',{mode:'same-origin',credentials:'omit',redirect:'error',signal})
  if(!response.ok)throw contentError('edit.unreadable')
  const source=await response.text()
  signal.throwIfAborted()
  if(source.length>MAX_EDIT_HTML_BYTES||new TextEncoder().encode(source).length>MAX_EDIT_HTML_BYTES)throw contentError('edit.sourceTooLarge')
  const original=new host.DOMParser().parseFromString(source,'text/html')
  let editor=null,offeredRevision=null
  function serialize(document){
    const html=serializeCowartHtmlDraftDocument(document,root=>{
      // Capturing and editing can overlap; never persist capture-only nodes.
      // Ordinary data-html2canvas-ignore content belongs to the generated page.
      root.querySelectorAll('[data-hicanvas-capture-realm]').forEach(node=>node.remove())
      // Only the known injected bridge is removed. Other forbidden runtime
      // remnants fail validation rather than silently becoming saved content.
      for(const script of root.querySelectorAll('script[src]')){
        let url
        try{url=new URL(script.getAttribute('src'),host.location.href)}catch{continue}
        if(url.origin===host.location.origin&&url.pathname==='/.hicanvas-channel/'+instanceId+'/bootstrap.js')script.remove()
      }
      // The host's defaults, put in to show the page, are not the page's; before restoreResources,
      // which pairs the elements with the source's by their place.
      root.querySelectorAll('style['+CONTENT_DEFAULT_MARK+']').forEach(node=>node.remove())
      if(root.hasAttribute(CONTENT_DEFAULT_MARK)){
        root.removeAttribute(CONTENT_DEFAULT_MARK)
        root.removeAttribute('lang')
      }
      // The page's font names go back to the author's spelling (#848), also before the pairing below.
      for(const node of root.querySelectorAll('style'))if(writtenFonts(node.textContent)!==node.textContent)node.textContent=writtenFonts(node.textContent)
      for(const node of root.querySelectorAll('[style],[font-family]'))for(const name of ['style','font-family']){
        const value=node.getAttribute(name)
        if(value!==null&&writtenFonts(value)!==value)node.setAttribute(name,writtenFonts(value))
      }
      for(const attribute of [COWART_DOM_EDITOR_HOVER_ATTRIBUTE,COWART_DOM_EDITOR_SELECTED_ATTRIBUTE,COWART_DOM_EDITOR_EDITABLE_ATTRIBUTE,COWART_DOM_EDITOR_ADDED_CONTENTEDITABLE_ATTRIBUTE])root.removeAttribute(attribute)
      restoreResources(original,root,parentOrigin)
    })
    if(!cleanEditHtml(html,instanceId))throw contentError('edit.saveInvalid')
    return html
  }
  const state=()=>editor?.getState()||{revision:0,savedRevision:0,dirty:false}
  return {
    command(command,value){
      if(command==='edit-start'){
        editor ||= createCowartHtmlDraftDomEditorSession(host.document,{onChange,onRequestExit,serialize,protectUnsaved:true})
        return state()
      }
      if(!editor)throw contentError('edit.notStarted')
      if(command==='edit-snapshot'){
        const snapshot=editor.snapshot();offeredRevision=snapshot.revision;return snapshot
      }
      if(command==='edit-ack'){
        if(value!==offeredRevision)throw contentFault('page-edit','Only a revision that was offered can be acknowledged.')
        return editor.acknowledge(value)
      }
      if(command==='edit-stop'){
        const current=state()
        if(!current.dirty||value===false){editor.dispose({save:false});editor=null;offeredRevision=null}
        return current
      }
      throw contentFault('page-edit','Unknown page edit command.')
    },
    dispose(){editor?.dispose({save:false});editor=null;offeredRevision=null},
  }
}
