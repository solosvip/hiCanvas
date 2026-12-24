import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join, resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { channel } from 'node:diagnostics_channel'
import { partFolder, stages } from './native-part.mjs'
import { startInteractionPreview } from './service.mjs'
import { runWebKitProcess } from './webkit-process.mjs'

const root=fileURLToPath(new URL('../../',import.meta.url))
// In WebKit (#622): each case's page in a Node process of its own (annotation-smoke.mjs). Red cases: a
// result asked for outside the run is refused before anything is written; the page and a child frame
// each try the clipboard, a dialog, the network, a model and a download, and are stopped. Electron's
// main process cases (its clipboard, dialogs, network and printing) went with it. The machines that share the check take
// the cases in turn (native-part.mjs), the walk itself first, as it is the longest.
const red=[['file','file-path'],...['page','frame'].flatMap(scope=>['clipboard','dialog','network','model','download'].map(name=>[`${scope}-${name}`,name]))]
const script=fileURLToPath(new URL('./annotation-smoke.mjs',import.meta.url))
export async function runAnnotationSmoke({port=Number(process.env.HICANVAS_ANNOTATION_PORT||43392)}={}){
  const output=partFolder(join(root,'.scratch/annotation-smoke')),stage=stages('annotation')
  await mkdir(output,{recursive:true})
  const run=await mkdtemp(join(output,'run-')),controller=new AbortController(),results=[],serviceNetwork=[]
  let preview
  // A case's process stops itself when this one is told to (webkit-process.mjs).
  const interrupt=()=>controller.abort(new Error('标注检查已停止。'))
  process.once('SIGINT',interrupt);process.once('SIGTERM',interrupt)
  const interaction=['index.js','create-annotation.js','annotation-plan.js','annotation-capture.js','snapshot-output.js','export.js',
    'text-editing.js','text-input.js','shortcuts.js','creation-controls.js','creation-presets.js']
  const tools=['annotation-check.mjs','annotation-smoke.mjs','annotation-fixture.js','annotation-probe.js','annotation-ui.js','main.js',
    'creation-ui.js','webkit-process.mjs','service.mjs']
  const sourceFiles=['engine/index.js','renderer/export-bounds.js','renderer/text-editing-layout.js',
    ...interaction.map(name=>`engine/interaction/${name}`),...tools.map(name=>`tools/renderer-preview/${name}`),'tools/webkit-page.mjs']
  async function fingerprint(){const hash=createHash('sha256');for(const file of sourceFiles)hash.update(file).update(await readFile(join(root,file)));return hash.digest('hex')}
  const source=await fingerprint(),origins=new Set()
  const observe=({request})=>{
    try{const url=request.origin?new URL(request.path,String(request.origin)):new URL(request.path,`${request.protocol||'http:'}//${request.getHeader('host')}`);serviceNetwork.push({url:url.href,external:!origins.has(url.origin)})}
    catch(error){serviceNetwork.push({external:true,error:String(error)})}
  }
  const channels=['http.client.request.start','undici:request:create'].map(name=>channel(name));for(const value of channels)value.subscribe(observe)
  try{
    controller.signal.throwIfAborted()
    preview=await startInteractionPreview({port,dataDir:join(run,'data'),watch:false});origins.add(preview.url)
    const response=await fetch(preview.url+'/api/health'),health=response.ok?await response.json():null
    const contentPort=health?.contentHost?.port
    if(contentPort)origins.add(`http://127.0.0.1:${contentPort}`)
    for(const [mode,expected]of [['smoke'],['output'],...red,['green']]){
      if(!stage(mode))continue
      controller.signal.throwIfAborted();assert.equal(await fingerprint(),source,'守卫证明和专项之间源码发生变化。')
      const manifest=join(run,`${mode}.json`),result=join(run,`${mode}-result.json`),refused=join(root,'.scratch',`annotation-refused-${basename(run)}.json`)
      if(mode==='file')await assert.rejects(access(refused),{code:'ENOENT'})
      await writeFile(manifest,JSON.stringify({url:preview.url,mode,contentPort,output,result:mode==='file'?refused:result,fingerprint:source}))
      let stderr='',pid
      const code=await runWebKitProcess(script,manifest,{
        timeout:170000,
        late:`标注原生检查超时：${mode}`,
        started:value=>{pid=value},
        told:chunk=>{stderr=(stderr+chunk).slice(-32000)},
      })
      let report
      if(mode==='file'){
        assert.notEqual(code,0)
        assert.match(stderr,/ANNOTATION_DENIED:file-path/)
        await assert.rejects(access(refused),{code:'ENOENT'})
        await assert.rejects(access(result),{code:'ENOENT'})
        report={ok:false,mode,fingerprint:source,pid,violations:['file-path'],rejectedBeforeWrite:true,stderr}
      }else report=JSON.parse(await readFile(result,'utf8'))
      const evidence=join(output,`${mode}-${basename(run)}.json`)
      await writeFile(evidence,JSON.stringify({...report,serviceNetwork},null,2))
      assert.equal(report.mode,mode);assert.equal(report.fingerprint,source)
      assert.equal(serviceNetwork.filter(row=>row.external).length,0,'合成本机服务发出了外部请求。')
      if(expected){assert.notEqual(code,0);assert.equal(report.error,undefined,report.error);assert.deepEqual(report.violations,[expected])}
      else{assert.equal(code,0,report.error);assert.equal(report.ok,true);assert.deepEqual(report.violations,[])}
      results.push({mode,code,expected:expected||'success',evidence,pid:report.pid})
    }
    assert.equal(await fingerprint(),source)
    assert.equal(results.length,stage.done().ran)
    await writeFile(join(output,'result.json'),JSON.stringify({ok:true,fingerprint:source,results,serviceNetwork},null,2))
    console.log(`标注：隔离探针（11红1绿）和原生走查这一份的 ${results.length} 样都通过：${output}`)
  }finally{
    process.removeListener('SIGINT',interrupt);process.removeListener('SIGTERM',interrupt)
    try{
      await preview?.close()
    }finally{
      for(const value of channels)value.unsubscribe(observe)
      await writeFile(join(output,`service-network-${basename(run)}.json`),JSON.stringify(serviceNetwork,null,2))
      await rm(run,{recursive:true,force:true})
    }
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await runAnnotationSmoke()
