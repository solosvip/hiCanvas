import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {CHILD_ASSETS} from '../content-channel/index.js'

const directory=new URL('../content-channel/',import.meta.url)
const compiled=new Map(),bundledFiles=new Set()
let assets
// What the channel says, which every bundle written into a page says its failures with.
const words=['words.js','text.js','text-en.js']
const bundles={
  // The player is written into every exported page, so it keeps only what it uses: the channel's
  // tables are frozen objects, which the bundler drops unused when told freezing has no other effect.
  'offline-slides.js':{format:'iife',pure:['Object.freeze'],files:['offline-slides.js','slides.js','content-policy.js','protocol.js',...words]},
  'edit.js':{files:['edit.js','dom-editor.js','page-words.js','page-places.js','edit-protocol.js',...words]},
  'capture.js':{dependency:'html2canvas',files:['capture.js','capture-realm.js','capture-render.js','capture-clip-fix.js','capture-protocol.js',...words]},
  'film-export.js':{
    dependency:'mediabunny',external:['./capture.js'],
    files:[
      'film-export.js','film-export-protocol.js','film-frame-ready.js','film-video-frames.js','film-export-clock.js','film-deadline.js','film-time.js',...words,
    ],
  },
}
async function bundledAsset(name,source){
  const config=bundles[name],label=name.slice(0,-3)+'-bundle'

  // Desktop staging publishes only the finished fixed asset. This branch must
  // never resolve esbuild or any source dependency in the installed application.
  if(source.toString('utf8',0,100).startsWith('// hiCanvas '+label+' sha256:'))return source
  const version=config.dependency?JSON.parse(await readFile(new URL('../node_modules/'+config.dependency+'/package.json',import.meta.url),'utf8')).version:''
  const hash=createHash('sha256').update(name).update(version)
  for(const name of config.files)hash.update(name).update(await readFile(new URL(name,directory)))
  const key=hash.digest('hex')
  if(!compiled.has(key))compiled.set(key,(async()=>{
    // Source/dev only; esbuild is already a locked dependency. Builds are local
    // and deterministic: no network access, timestamps or absolute source paths.
    const {build}=await import('esbuild')
    const result=await build({
      entryPoints:[fileURLToPath(new URL(name,directory))],bundle:true,external:config.external,write:false,platform:'browser',
      format:config.format||'esm',pure:config.pure,target:'es2022',minify:true,legalComments:'inline',metafile:true,logLevel:'silent',
    })
    for(const path of Object.keys(result.metafile.inputs))bundledFiles.add(resolve(path))
    return Buffer.concat([Buffer.from('// hiCanvas '+label+' sha256:'+key+'\n'),result.outputFiles[0].contents])
  })())
  return compiled.get(key)
}
export function readChannelAssets(){
  // Only names from the immutable project whitelist reach filesystem reads.
  return assets ||= Promise.all(CHILD_ASSETS.map(async name=>{
    const source=await readFile(new URL(name,directory))
    return [name,bundles[name]?await bundledAsset(name,source):source]
  })).catch(error=>{assets=undefined;throw error})
}

// Source files inside the generated assets; the desktop packer lists their
// packages. Empty in the installed app, where nothing is generated.
export async function channelBundleFiles(){
  await readChannelAssets()
  return [...bundledFiles]
}
