// The script of an attack page that says it runs, then leaves for the board when told to
// (./security-escapes.js tells it). Shared with the page served as a resource (../content-host-smoke.mjs).
export const leavingPage=(kind,board,target)=>
  `parent.postMessage({type:'escape-started',kind:${JSON.stringify(kind)}},${JSON.stringify(board)});`+
  `addEventListener('message',event=>{if(event.data==='leave')location.assign(${JSON.stringify(target)})})`
