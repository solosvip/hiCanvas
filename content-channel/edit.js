import {createCowartHtmlDraftDomEditorSession} from './dom-editor.js'
import {MAX_EDIT_HTML_BYTES,cleanEditHtml} from './edit-protocol.js'
import {readPageWords} from './page-words.js'
import {contentError,contentFault} from './words.js'

// All DOM parsing stays in this instance's realm. Never ask the parent to parse
// returned HTML: resource-loading side effects must keep the child's authority.
export async function createContentEditController(host,{instanceId,onChange,onRequestExit,signal}){
  const response=await host.fetch('/.hicanvas-channel/'+instanceId+'/edit-source.txt',{mode:'same-origin',credentials:'omit',redirect:'error',signal})
  if(!response.ok)throw contentError('edit.unreadable')
  // Whole, also the mark that some files begin with: it is what is saved, but for the words changed.
  const source=new TextDecoder('utf-8',{ignoreBOM:true}).decode(await response.arrayBuffer())
  signal.throwIfAborted()
  if(source.length>MAX_EDIT_HTML_BYTES||new TextEncoder().encode(source).length>MAX_EDIT_HTML_BYTES)throw contentError('edit.sourceTooLarge')
  const words=readPageWords(host.document,source)
  let editor=null,offeredRevision=null
  const state=()=>editor?.getState()||{revision:0,savedRevision:0,dirty:false,refused:false}
  function stop(){editor?.dispose();editor=null;offeredRevision=null}
  return {
    command(command,value){
      if(command==='edit-start'){
        editor ||= createCowartHtmlDraftDomEditorSession(host.document,{words,onChange,onRequestExit})
        return state()
      }
      if(!editor)throw contentError('edit.notStarted')
      if(command==='edit-snapshot'){
        const {revision,savedRevision}=state(),html=words.write()
        if(!html||!cleanEditHtml(html,instanceId))throw contentError('edit.saveInvalid')
        offeredRevision=revision;return {revision,savedRevision,html}
      }
      if(command==='edit-ack'){
        if(value!==offeredRevision)throw contentFault('page-edit','Only a revision that was offered can be acknowledged.')
        return editor.acknowledge(value)
      }
      if(command==='edit-stop'){
        const current=state()
        if(!current.dirty||value===false)stop()
        return current
      }
      throw contentFault('page-edit','Unknown page edit command.')
    },
    dispose:stop,
  }
}
