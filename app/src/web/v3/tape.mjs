import {unpackFloorSteps} from '@local/web/v3/floorpack.mjs'
import {decode} from '@local/web/v3/packet.mjs';

const NAME=/^liftV3[A-Za-z0-9]+$/;
const near=(a,b,e=3e-6)=>Number.isFinite(a)&&Math.abs(a-b)<=e;

export function validate(m,expected){
  if(!m||typeof m!=='object'||m.version!==1||typeof expected!=='string'||m.case!==expected||!NAME.test(expected))return false;
  const {w,h,n,first,last,dt,bytes}=m;
  if(!Number.isInteger(w)||!Number.isInteger(h)||!Number.isInteger(n))return false;
  if(w<4||w>300||h<4||h>300||n<2||n>600)return false;
  if(!Number.isFinite(first)||!Number.isFinite(last)||!(first<last)||typeof dt!=='number'||!Number.isFinite(dt)||!(dt>0))return false;
  const L=m.limits;
  const landing=expected==='liftV3Return050'||expected==='liftV3Coast050';
  if(!L||L.speed!==(landing?300:140)||L.pressure!==(landing?100000:30000)||Object.keys(L).length!==2)return false;
  if(typeof m.sha256!=='string'||!/^[0-9a-f]{64}$/.test(m.sha256))return false;
  const size=(31+w*h*3)*n*4;
  return bytes===size&&bytes<=48*1024*1024&&m.state===30&&m.channels===3;
}

export async function webDigest(b){
  const s=FlightIntegrity;
  if(!s)throw new Error('WebCrypto SHA-256 required');
  const a=new Uint8Array(await s.digest(b));
  return Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');
}

export async function loadTape(name,{read=fetch,digest}={}){
  if(typeof name!=='string'||!NAME.test(name))throw new Error('Invalid tape name');
  const r=await read('./data/'+name+'.json');
  if(!r||!r.ok)throw new Error('Metadata fetch failed');
  const meta=await r.json();
  if(!validate(meta,name))throw new Error('Invalid metadata');
  const rb=await read('./data/'+name+'.bin');
  if(!rb||!rb.ok)throw new Error('Binary fetch failed');
  const encoded=await rb.arrayBuffer();
  const ui=globalThis.flightBoot;
  const hash=await (digest?digest(encoded):meta.displaySha256&&ui?.replay?
    ui.replay.verify(encoded,meta.displaySha256,1):webDigest(encoded));
  if(hash!==(meta.displaySha256??meta.sha256))throw new Error('SHA-256 mismatch');
  if(meta.displaySha256)ui.stage(68,'Decoding floor colors','0 / '+meta.n+' frames')
  const buffer=meta.displaySha256?await unpackFloorSteps(meta,encoded,
    (done,n)=>ui.present(68+20*done/n,'Decoding floor colors',done+' / '+n+' frames')):encoded;
  if(buffer.byteLength!==meta.bytes)throw new Error('Size mismatch');
  if(meta.displaySha256){
    await ui.present(91,'Checking recorded states',meta.n+' frames')
    // The air ledger is tied to the original recording, including exact states.
    const states=new Uint8Array(124*meta.n);
    const stride=124+12*meta.w*meta.h;
    for(let f=0;f<meta.n;f++)states.set(new Uint8Array(buffer,stride*f,124),124*f);
    if(await webDigest(states)!==meta.stateSha256)throw new Error('State mismatch');
  }
  const d=decode(meta,buffer),ts=d.times;
  if(!ts||ts.length!==meta.n||!ts.every(Number.isFinite))throw new Error('Invalid times');
  if(!near(ts[0],meta.first)||!near(ts[meta.n-1],meta.last))throw new Error('Time endpoints');
  for(let i=0;i<meta.n-1;i++){
    const span=ts[i+1]-ts[i],lastInterval=i===meta.n-2;
    if(!(span>0)||(lastInterval?span>meta.dt+3e-6:!near(span,meta.dt)))throw new Error('Time spacing');
  }
  // Map the header clock to the stored float32 clock on each interval.
  // Otherwise even a scrub to an exact row blends in its neighbor.
  const clock=Array.from(ts,(_,i)=>i===meta.n-1?meta.last:meta.first+i*meta.dt);
  if(!clock.every((t,i)=>near(t,ts[i])&&(!i||t>clock[i-1])))throw new Error('Time drift');
  const frame=d.blank();
  let current=meta.first;
  const sampleSeconds=t=>{
    if(!Number.isFinite(t))throw new Error('Nonfinite time');
    const tc=Math.min(meta.last,Math.max(meta.first,t));
    const i=Math.max(0,Math.min(meta.n-2,Math.floor((tc-meta.first)/meta.dt)));
    const u=(tc-clock[i])/(clock[i+1]-clock[i]);
    const at=near(tc,clock[i],1e-10)?ts[i]:near(tc,clock[i+1],1e-10)?ts[i+1]:
      ts[i]+(ts[i+1]-ts[i])*u;
    if(d.sample(at,frame)!==frame)throw new Error('Sample target');
    const s=frame.state;
    if(!(s instanceof Float32Array)||s.length!==30||!near(s[20],tc,1e-4))throw new Error('Sample time');
    current=tc;
    return {p:Array.from(s.slice(0,3)),v:Array.from(s.slice(3,6)),q:Array.from(s.slice(6,10)),
      jets:Array.from(s.slice(10,20)),t:tc,roll:s[21],airWorld:Array.from(s.slice(22,25)),
      floorDownN:s[25],supportN:s[26],w:Array.from(s.slice(27,30)),mass:1800};
  };
  function nearest(t){
    if(!Number.isFinite(t))throw Error('Invalid time')
    let k=0
    for(let i=1;i<clock.length;i++)if(Math.abs(clock[i]-t)<Math.abs(clock[k]-t))k=i
    return sampleSeconds(clock[k])
  }
  return {meta,sampleSeconds,nearest,frame,get mark(){return (current-meta.first)/(meta.last-meta.first);}};
}

export async function selfTest(){
  const ok=(x,m)=>{if(!x)throw new Error('selfTest: '+m);};
  const meta={version:1,case:'liftV3self',w:4,h:4,n:2,first:.1,last:.2,dt:.1,
    limits:{speed:140,pressure:30000},sha256:'a'.repeat(64),state:30,channels:3,
    bytes:79*2*4};
  const raw=new ArrayBuffer(meta.bytes),f=new Float32Array(raw),stride=79;
  for(let k=0;k<2;k++){
    const b=k*stride,t=.1+k*.1,base=b+1;
    f[b]=t;f[base]=k+1;f[base+3]=2;f[base+6]=1;f[base+10]=3;f[base+20]=t;f[base+21]=7;
    f[base+22]=4;f[base+25]=5;f[base+26]=6;f[base+27]=8;
  }
  const copy=()=>raw.slice(0);
  const read=async()=>({ok:true,json:async()=>({...meta}),arrayBuffer:async()=>copy()});
  const digest=async b=>new DataView(b).getFloat32(4,true)>99?'c'.repeat(64):'a'.repeat(64);
  const tape=await loadTape(meta.case,{read,digest});
  ok(tape.mark===0,'initial mark');
  ok(near(tape.nearest(.149).t,.1)&&near(tape.nearest(.151).t,.2),'actual recorded neighbor');
  const a=tape.sampleSeconds(-5),b=tape.sampleSeconds(5);
  ok(a.p[0]===1&&a.q.length===4&&a.jets.length===10&&a.mass===1800&&Array.isArray(a.airWorld),'indexing');
  ok(a.floorDownN===5&&a.supportN===6&&a.roll===7,'row fields');
  ok(near(a.t,.1,1e-4)&&near(b.t,.2,1e-4)&&tape.mark===1,'bounds/time/mark');
  const landing={...meta,first:4.088,last:4.096,dt:.008,
    case:'liftV3Coast050',limits:{speed:300,pressure:100000}};
  const times=copy(), samples=new Float32Array(times);
  for(const [n,t] of [landing.first,landing.last].entries())
    samples[n*stride]=samples[n*stride+21]=t;
  const land=await loadTape(landing.case,{read:async()=>({ok:true,
    json:async()=>landing,arrayBuffer:async()=>times}),digest});
  ok(land.nearest(4.08).t===landing.first&&land.sampleSeconds(7).t===landing.last,'absolute tape endpoints');
  ok(land.nearest(4.096).p[0]===2&&land.sampleSeconds(4.088).p[0]===1,'exact endpoint poses');
  const close={...landing,first:4.424,last:4.437,n:3,bytes:stride*3*4};
  const rows=new Float32Array(stride*3);
  for(const [i,t] of [4.424,4.432,4.437].entries()){
    rows[i*stride]=rows[i*stride+21]=t;
    rows[i*stride+7]=1;
    rows[i*stride+11]=i===1?240:0;
  }
  const closeTape=await loadTape(close.case,{read:async()=>({ok:true,
    json:async()=>close,arrayBuffer:async()=>rows.buffer}),digest});
  ok(closeTape.sampleSeconds(4.432).jets[0]===240&&closeTape.nearest(4.432).jets[0]===240,'exact interior pose');
  ok(near(closeTape.sampleSeconds(4.4345).jets[0],120),'short final interval');
  let threw=false;try{tape.sampleSeconds(NaN);}catch{threw=true;}ok(threw,'nonfinite');
  ok(!validate({...meta,w:3},meta.case)&&!validate({...meta,sha256:'A'.repeat(64)},meta.case)&&!validate({...meta,dt:NaN},meta.case),'validation');
  threw=false;try{await loadTape('bad/name',{read,digest});}catch{threw=true;}ok(threw,'name');
  const badRead=async p=>p.endsWith('.json')?{ok:true,json:async()=>meta}:{ok:true,arrayBuffer:async()=>{const c=copy();new DataView(c).setFloat32(4,100,true);return c;}};
  threw=false;try{await loadTape(meta.case,{read:badRead,digest});}catch{threw=true;}ok(threw,'digest');
  return true;
}

function fetch(req){const s=typeof req==='string'?req:req.url;return globalThis.readEmbedded(s.startsWith('./')?'https://local.invalid/web/v3/'+s.slice(2):s)}
