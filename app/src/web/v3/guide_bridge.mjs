// Nothing here downloads code from a third party. The ES graph is pinned to
// the same controller sources checked on the command line. File mode uses
// embedded compressed bytes. Verified blobs never leave the page.
import {makeDirector} from '@local/web/v3/director.mjs'
const KERNEL='a74567acce2f1136d5a018aea86c4bbb5192671e1657a1b081e239f0082dbd60'
const CODE='fc113a52c00888381af9fe8f629b1d6a4626e1e3b0445e8e23ad52707a02f0f9'
const PLAN='b2576b6cc34d3afb1ba86e973127ec7f2548b812152f70e0921e6fea9c000996'
async function local(file,expected){
  const r=await fetch('./'+file)
  if(!r.ok||!globalThis.FlightIntegrity?.digest)throw Error('verified planner unavailable')
  const data=await r.arrayBuffer()
  const sha=Array.from(new Uint8Array(await FlightIntegrity.digest(data)),
        x=>x.toString(16).padStart(2,'0')).join('')
  if(sha!==expected)throw Error('stale plan')
  return JSON.parse(new TextDecoder().decode(data))
}
export async function loadGuide(data,dyn,redraw=()=>{}){
  const [modules,route,kernel]=await Promise.all([local('guide-code.json',CODE),local('path.json',PLAN),local('forecast-kernel.json',KERNEL)])
  const urls=new Map()
  let worker,ready=false,fault=false,director
  function release(){
    if(worker)worker.terminate()
    worker=null
    for(const url of urls.values())URL.revokeObjectURL(url)
    urls.clear()
  }
  try{
    for (const [name,mod] of Object.entries(modules)){
      let text=mod.src.replace(/^(import +\{[\w, ]+\} +from +)(['"])([./\w-]+\.mjs)\2;? *$/gm,
          (whole,prefix,quote,link)=>{
            const dependency=urls.get(mod.deps[link])
            if(!dependency)throw Error('module order')
            return prefix+quote+dependency+quote
          })
      urls.set(name,URL.createObjectURL(new Blob([text],{type:'text/javascript'})))
    }
    const [{bundle},{pathOf}]=await Promise.all([
      import(urls.get('tracker.mjs')),import(urls.get('path_ref.mjs'))])
    const path=pathOf(route),control=bundle(dyn,data.ports,path)
    director=makeDirector(control,msg=>{
      if(!ready||fault)throw Error('no preview')
      worker.postMessage(msg)
    })
    const fail=()=>{ready=false;fault=true;release();redraw()}
    try{
      // In a file-origin worker a second level of Blob imports may be blocked.
      const link=URL.createObjectURL(new Blob([kernel.source],{type:'text/javascript'}))
      urls.set('kernel',link)
      worker=new Worker(link,{name:'local-preview'})
      worker.onmessage=({data:d})=>{
        if(d.type==='ready')ready=true
        else if(d.type==='preview')director.receive(d)
        else fail()
        redraw()
      }
      worker.onmessageerror=worker.onerror=fail
      worker.postMessage({type:'boot',data,route})
    }catch{fail()}
    return {director,path,route,release,state:()=>({...director.state(),ready,fault})}
  }catch(e){
    release()
    throw e
  }
}

function fetch(req){const s=typeof req==='string'?req:req.url;return globalThis.readEmbedded(s.startsWith('./')?'https://local.invalid/web/v3/'+s.slice(2):s)}
