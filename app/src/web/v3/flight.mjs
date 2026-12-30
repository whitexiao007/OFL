// Separate, private trajectory recording. Floor fields stay on their own timeline.
import {decodeMotion} from '@local/web/v3/motion.mjs'
import {webDigest} from '@local/web/v3/tape.mjs'

export async function flightTape(entry, read=fetch, digest=webDigest){
  if(entry?.kind!=='motion' || !/^liftV3[A-Za-z0-9]+$/.test(entry.name) ||
    typeof entry.hash!=='string'||!/^[a-f0-9]{64}$/.test(entry.hash))throw Error('Unknown motion record')
  async function get(suffix){
    const response=await read('./data/'+entry.name+suffix)
    if(!response.ok)throw Error('Motion record missing')
    return response
  }
  const meta=await (await get('.json')).json()
  if(meta.case!==entry.name || meta.sha256!==entry.hash || meta.lift!==entry.release ||
    meta.contact!==entry.contact || !Number.isFinite(entry.preview) ||
    entry.preview<0 || entry.preview>meta.last)throw Error('Recording mismatch')
  const payload=await (await get('.bin')).arrayBuffer()
  if(await digest(payload)!==entry.hash)throw Error('Invalid motion digest')
  const decoded=decodeMotion(meta,payload)
  const {lift,inversion,contact,truckX,last}=meta
  const complete=contact!==null
  const finite=Number.isFinite
  if(!finite(lift)||lift<=0||lift>=last)throw Error('Release time')
  if(complete){
    if(![inversion,contact,truckX].every(finite) || !(lift<inversion&&inversion<contact&&contact<last) ||
       decoded.sampleSeconds(inversion).domain!==1 || decoded.sampleSeconds(contact).domain!==2 ||
       Math.abs(decoded.sampleSeconds(inversion).p[0]-truckX)>.001)throw Error('Motion chronology')
  }else if(truckX!==null||inversion!==null||decoded.sampleSeconds(last).domain!==0)throw Error('Launch chronology')
  return decoded
}

export async function selfTest(){
  const a=new Float64Array(4*30)
  for(let i=0;i<4;i++){a[i*30]=i*.002;a[i*30+7]=1}
  const name='liftV3X', hash='3'.repeat(64)
  const meta={version:2,case:name,first:0,last:.006,dt:.002,n:4,stride:30,bytes:960,
    sha256:hash,inversion:null,contact:null,lift:.001,truckX:null}
  const row={kind:'motion',name,hash,preview:0,release:meta.lift,contact:null}
  const read=async()=>({ok:true,json:async()=>meta,arrayBuffer:async()=>a.buffer})
  const load=(r=row,h=hash)=>flightTape(r,read,async()=>h)
  const check=x=>{if(!x)throw Error('motion loader test')}
  const bad=async f=>{let threw=false;try{await f()}catch{threw=true}check(threw)}
  check((await load()).sampleSeconds(.002).p[0]===0)
  await bad(()=>load({...row,name:'../foo'}))
  await bad(()=>load(row,'0'.repeat(64)))
  await bad(()=>load({...row,release:.002}))
  meta.inversion=.003
  await bad(()=>load())
  return true
}

function fetch(req){const s=typeof req==='string'?req:req.url;return globalThis.readEmbedded(s.startsWith('./')?'https://local.invalid/web/v3/'+s.slice(2):s)}
