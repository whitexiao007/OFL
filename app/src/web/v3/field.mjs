// Read-only orthographic inspection of a signed local tape, on the same canvas.
// The interactive integrator is deliberately absent from this module.
import * as T from '@local/web/node_modules/three/build/three.module.js'
import {loadSections,sectionView} from '@local/web/v3/section.mjs'
const FLOOR_SPEED=140
import {loadTape} from '@local/web/v3/tape.mjs'
import {flightTape} from '@local/web/v3/flight.mjs'
import {makeReplay} from '@local/web/v3/replay.mjs'
import {floorMap} from '@local/web/v3/map.mjs'
import {replayKg} from '@local/web/v3/air_used.mjs'
const $=id=>document.getElementById(id)
const put=(id,value)=>{$(id).textContent=value}
const validCase=name=>/^liftV3[A-Za-z0-9]+$/.test(name)
const compact=n=>Math.abs(n)<.05?'0.0':n.toFixed(1)

async function outlineEdges(){
  const res=await fetch('./data/outline.bin')
  if(!res.ok)throw Error('Missing outline')
  const bytes=await res.arrayBuffer()
  if(!bytes.byteLength||bytes.byteLength%24!==0)throw Error('Invalid floor overlay')
  const shape=new T.BufferGeometry()
  shape.setAttribute('position',new T.BufferAttribute(new Float32Array(bytes),3))
  const stroke=new T.LineBasicMaterial({color:0xceeafa,transparent:true,opacity:.28,depthWrite:false,depthTest:false,toneMapped:false})
  const line=new T.LineSegments(shape,stroke)
  line.renderOrder=3
  return line
}
function makeOutline(){
  const wire=new T.Group()
  const ring=new T.RingGeometry(.127,.141,48)
  const bright=new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.92,depthWrite:false,depthTest:false,toneMapped:false})
  for(const x of [.94,-.94])for(const y of [.415,-.415]){
    const m=new T.Mesh(ring,bright)
    m.position.set(x,y,-.455);m.renderOrder=4;wire.add(m)
  }
  return wire
}
export async function fieldView(host,redraw){
  const [records,palette]=await Promise.all(['./data/tapes.json','./palette.json'].map(async p=>{
    const r=await fetch(p)
    if(!r.ok)throw Error('Missing field manifest')
    return r.json()
  }))
  const config=records.filter(r=>r.name!=='liftV3PathTest')
  const selector=$('case-choice'),scene=new T.Scene()
  const camera=new T.OrthographicCamera(-4,4,2.7,-2.7,.1,25)
  camera.position.z=10
  scene.background=new T.Color(0x061224)
  const wire=makeOutline()
  let outlineReady=false
  const rings=wire.children.slice()
  scene.add(wire)
  const names=config.map(a=>a.name)
  if(names.length===0||!names.every(validCase)||new Set(names).size!==names.length)throw Error('Recording list invalid')
  selector.replaceChildren(...config.map(({name,title})=>new Option(title,name)))
  selector.hidden=config.length<2
  let sections
  const replay=makeReplay({clear:host.clear,draw:(s,loads)=>sections.draw(s,loads)},put,$)
  const isMotion=()=>trace?.kind==='motion'
  let tape,map,trace,what='speed',when,showWire=true,rate=1,zoom=false
  async function select(name){
    const entry=config.find(x=>x.name===name)
    if(!entry)throw Error('Unknown recording')
    const flight=entry.kind==='motion'
    globalThis.flightBoot.selectPack(flight?'flight':name==='liftV3Coast050'?'touch':'lift')
    const meter=globalThis.flightBoot.replay
    await meter.report(16,flight?'Opening 3D airflow':'Opening floor map',
      flight?(sections?'Reusing 3D slices':'1 of 4 · Reading flight path'):'Reading the recording',true)
    const [recording,outline]=await Promise.all([
      flight?flightTape(entry):loadTape(name),
      !flight&&!outlineReady?outlineEdges():null
    ])
    if(outline){
      wire.add(outline)
      outlineReady=true
    }
    if(recording.meta.sha256!==entry.hash)throw Error('Recording mismatch')
    const next=flight?null:floorMap(scene,{...recording.meta,
      limits:{...recording.meta.limits,speed:FLOOR_SPEED}},palette)
    if(flight)meter.report(58,'Opening 3D airflow',sections?'Reusing 3D slices':'1 of 4 · Flight path ready')
    if(flight&&!sections){
      const [shell,data]=await Promise.all([host.flightWire(),loadSections(entry.hash)])
      await meter.report(85,'Opening 3D airflow','4 of 4 · Building the view',true)
      sections=sectionView(host,shell,rings,palette.speed,data,redraw)
    }
    if(flight){replay.set(recording.meta);sections?.resetView()}
    map?.dispose()
    selector.value=name
    tape=recording;map=next;trace=entry
    when=Math.min(tape.meta.last,Math.max(tape.meta.first,flight ? .16 : entry.preview))
    if(!flight)await globalThis.flightBoot.present(95,'Drawing floor map')
    else meter.report(91,'Preparing 3D view','Center, left and right jets ready')
    return tape.meta
  }
  function change(key){
    if(key==='rate')rate=rate===1?.25:1
    else if(key==='outline')showWire=!showWire
    else if(key==='zoom')zoom=!zoom
    else if(key==='speed'||key==='pressure')what=key
    else throw Error('Unknown field')
  }
  function layout(){
    const rect=$('field-box').getBoundingClientRect()
    const W=host.renderer.domElement.clientWidth,H=host.renderer.domElement.clientHeight
    const width=Math.max(120,rect.width),height=Math.max(125,rect.height)
    const s=Math.min(width/8,height/5.4)*(zoom?1.54:1)
    const x=(rect.left+rect.right)*.5,y=(rect.top+rect.bottom)*.5
    camera.left=-x/s;camera.right=(W-x)/s
    camera.top=y/s;camera.bottom=-(H-y)/s
    camera.updateProjectionMatrix()
  }
  function draw(){
    const s=tape.sampleSeconds(when)
    map.update(tape.frame,what)
    const stats=map.stats(),v=s.p
    layout()
    camera.position.set(v[0],v[1],10)
    wire.visible=showWire
    wire.position.fromArray(v)
    wire.quaternion.set(s.q[1],s.q[2],s.q[3],s.q[0])
    host.renderer.render(scene,camera)
    return {s,stats}
  }
  function sync(){
    $('study').classList.toggle('motion',isMotion())
    const slot=$(isMotion()?'motion-rate-slot':'floor-rate-slot')
    const rateButton=$('field-rate')
    if(rateButton.parentNode!==slot)slot.append(rateButton)
    rateButton.setAttribute('aria-label','Playback speed '+rate+' times')
    if(!isMotion())$('slice-menu').open=false
    if(isMotion()){
      replay.sync();sections.sync()
      put('field-rate',rate+'×')
      $('field-slider').min=tape.meta.first
      $('field-slider').max=tape.meta.last
      for(const [k,m] of [['release','lift'],['turn','inversion'],['land','contact']])
        $('motion-'+k).hidden=tape.meta[m]===null
      return
    }
    const pressure=what==='pressure'
    for(const k of ['speed','pressure','zoom','outline']){
      const value=k==='zoom'?zoom:k==='outline'?showWire:k===what
      $('field-'+k).setAttribute('aria-pressed',String(value))
    }
    put('field-rate',rate+'×')
    put('headline',pressure?'Floor pressure':'Air near the floor')
    put('condition',trace.title+' · '+tape.meta.n+' recorded fields')
    put('source','OpenFOAM · Replay')
    put('scale-title',pressure?'Gauge pressure · kPa · √ scale':'Adjacent cell speed · m/s')
    $('scale-bar').style.background='linear-gradient(to right,'+palette[what].map(([x,c])=>c+' '+((pressure?.5*(x+1):x)*100)+'%').join(',')+')'
    const speed=FLOOR_SPEED, pressurePa=tape.meta.limits.pressure
    put('lo',pressure?'−'+pressurePa/1000:'0')
    put('mid',pressure?'0':String(speed/2))
    put('hi',pressure?'+'+pressurePa/1000:String(speed))
    put('fieldMethod','OpenFOAM replays the recorded six-axis coupling. Driver inputs are disabled during replay. Pilot from here copies the nearest stored state and ten outlet speeds. Subsequent movement uses the reduced model with manual controls. The white body outline uses the display mesh. Rings locate the four bottom outlets. The computational floor is 10 cm lower than the display road. Both maps preserve the recorded grid and times, with field values rounded for display. Both floor views clip the speed color scale at 140 m/s. Speed is relative to the road in adjacent cells, at varying distances above it. At the wall itself the relative speed is zero. Gauge pressure uses a signed square-root scale. Time and position are interpolated between stored samples. Floor load is downward pressure plus shear over the entire wall, independent of wheel support.')
    $('fieldMethod').hidden=false
    put('rateTitle','Floor ↓')
    put('rateUnit','kN')
    put('turnTitle','Tires ↑')
    put('turnUnit','kN')
    put('legend','Recorded · '+(pressure?'wall pressure':'near-wall speed')+' · 1 m grid')
    $('field-slider').min=tape.meta.first
    $('field-slider').max=tape.meta.last
  }
  function ui(){
    if(isMotion()){
      const s=tape.sampleSeconds(when)
      replay.ui(s)
      $('field-slider').value=when
      $('field-slider').setAttribute('aria-valuetext',s.t.toFixed(2)+' seconds')
      return {s,kg:replayKg(trace.name,trace.hash,s.t)}
    }
    const {s,stats}=draw()
    put('seconds',s.t.toFixed(2))
    put('rise',(s.p[2]-.55).toFixed(2))
    put('speed',compact(s.floorDownN/1000))
    put('turn',compact(s.supportN/1000))
    put('fz',compact(s.airWorld[2]/1000))
    put('clipped',stats.clamped.total?'Clipped '+(stats.clamped.total*100/stats.finiteCount).toFixed(1)+'%':'In range')
    $('field-slider').value=when
    $('field-slider').setAttribute('aria-valuetext',s.t.toFixed(2)+' seconds')
    return {s,stats,kg:replayKg(trace.name,trace.hash,s.t)}
  }
  function advance(dt){
    when=Math.min(tape.meta.last,when+dt*rate)
    return when>=tape.meta.last-1e-9
  }
  function seek(t){
    if(!Number.isFinite(t))throw Error('Invalid field time')
    when=Math.max(tape.meta.first,Math.min(tape.meta.last,t))
  }
  await select(names.includes('liftV3FullFlight') ? 'liftV3FullFlight' : names[0])
  function branchPoint(){
    const frame=tape.nearest(when)
    when=frame.t
    const truckX=tape.meta.truckX??trace.truckX??28
    if(!Number.isFinite(truckX))throw Error('Invalid crossing location')
    return {frame,name:trace.name,hash:trace.hash,release:trace.release,contact:trace.contact,truckX}
  }
  function event(key){
    if(!isMotion())throw Error('Not a motion record')
    const t=replay.change(key)
    if(t!==null)seek(t)
  }
  return {ui,advance,seek,change,select,sync,branchPoint,event,isMotion,resetView:()=>sections?.resetView(),
    sample:()=>tape.sampleSeconds(when),start:()=>{when=tape.meta.first},
    ready:()=>isMotion()?{case:trace.name,when,quantity:'motion',rate,first:tape.meta.first,last:tape.meta.last,...replay.status()}:({case:trace.name,when,quantity:what,rate,showWire,zoom,first:tape.meta.first,last:tape.meta.last,stats:map.stats()})}
}

function fetch(req){const s=typeof req==='string'?req:req.url;return globalThis.readEmbedded(s.startsWith('./')?'https://local.invalid/web/v3/'+s.slice(2):s)}
