import {restoreSectionSteps} from '@local/web/v3/deltapack.mjs'
import * as T from '@local/web/node_modules/three/build/three.module.js'
import {OrbitControls} from '@local/web/node_modules/three/examples/jsm/controls/OrbitControls.js'
import {LineSegments2} from '@local/web/node_modules/three/examples/jsm/lines/LineSegments2.js'
import {LineSegmentsGeometry} from '@local/web/node_modules/three/examples/jsm/lines/LineSegmentsGeometry.js'
import {LineMaterial} from '@local/web/node_modules/three/examples/jsm/lines/LineMaterial.js'
import {PORTS} from '@local/web/v3/hardware.mjs'
import {webDigest} from '@local/web/v3/tape.mjs'
import {makeForces} from '@local/web/v3/forces.mjs'

const $ = id => document.getElementById(id)
const put = (id,text) => { $(id).textContent = text }
export async function loadSections(hash) {
  const meter=globalThis.flightBoot.replay
  const [meta, compressed, speeds, raw] = await Promise.all([
    fetch('./data/sections.json').then(r=>r.json()),
    fetch('./data/sections.bin').then(r=>r.arrayBuffer()),
    fetch('./data/stream-speed.json').then(r=>r.json()),
    fetch('./data/stream-speed.bin').then(r=>r.arrayBuffer())
  ])
  await meter.report(67,'Opening 3D airflow','3 of 4 · Restoring slices',true)
  const bytes=await restoreSectionSteps(meta,compressed,meter.restore)
  if(meta.motion!==hash || await meter.verify(bytes,meta.sha256,1)!==meta.sha256 ||
    meta.width!==121 || meta.height!==65 || JSON.stringify(meta.offsets)!=='[-0.4155,0,0.4155]') throw Error('Flow recording mismatch')
  if(speeds.sections!==meta.sha256 || speeds.count!==raw.byteLength ||
     await webDigest(raw)!==speeds.sha256)throw Error('Invalid streamline speeds')
  let offset=0, vertex=0
  for(const f of meta.frames){
    if(!Number.isFinite(f.t)||![0,1,2].includes(f.domain)||f.offset!==offset) throw Error('Invalid slice offset')
    offset+=meta.width*meta.height*meta.offsets.length+1
    f.vertex=vertex
    for(const n of f.lengths){offset+=6*n;vertex+=n}
  }
  if(offset!==bytes.byteLength||vertex!==speeds.count)throw Error('Truncated flow recording')
  return {...meta,bytes,speed:new Uint8Array(raw)}
}

export function sectionView(host,wire,rings,palette,data,redraw){
  const {width,height,offsets,frames,bytes}=data
  const scene=new T.Scene(), body=new T.Group(), box=$('field-box')
  const camera=new T.PerspectiveCamera(36,1,.043,1750)
  scene.background=new T.Color(0x061224)
  scene.add(body)
  body.add(wire)
  for(const ring of rings)body.add(ring.clone())
  const forces=makeForces(scene)
  const pixels=new Uint8Array(width*height*4)
  const texture=new T.DataTexture(pixels,width,height)
  texture.colorSpace=T.SRGBColorSpace
  texture.magFilter=texture.minFilter=T.LinearFilter
  const plane=new T.Mesh(new T.PlaneGeometry(7.26,3.90),
    new T.MeshBasicMaterial({map:texture,side:T.DoubleSide,transparent:true,
      depthWrite:false,toneMapped:false,opacity:.87,forceSinglePass:true}))
  plane.rotation.x=Math.PI/2
  body.add(plane)
  const lines=new T.Group()
  // Screen-space widths keep the outlet detail visible on phone displays.
  for(const [linewidth,opacity] of [[1.1,.78],[2.5,1]]){
    const layer=new LineSegments2(new LineSegmentsGeometry(),new LineMaterial({
      vertexColors:true,linewidth,opacity,transparent:true,depthWrite:false,toneMapped:false}))
    layer.renderOrder=lines.children.length+1
    lines.add(layer)
  }
  body.add(lines)
  // Stored code = 254 * sqrt(speed / 320). Preserve the 255 missing-data mask.
  let limit=140
  function makeRamp(maxSpeed){
    const gain=Math.sqrt(320/maxSpeed)
    return Array.from({length:256},(_,i)=>{
      if(i===255)return [0,0,0,0]
      const t=Math.min(1,i/254*gain), k=palette.findIndex(([stop],j)=>j>0&&stop>=t)
      const [a,c]=palette[k-1], [b,d]=palette[k]
      const col=new T.Color(c).lerp(new T.Color(d),(t-a)/(b-a)).convertLinearToSRGB()
      return [...col.toArray().map(x=>Math.round(x*255)),255]
    })
  }
  const ramps={140:makeRamp(140),320:makeRamp(320)}
  const buttons=Array.from($('slice-menu').querySelectorAll('[data-limit]'))
  for(const button of buttons)button.onclick=()=>{
    limit=Number(button.dataset.limit)
    for(const b of buttons)b.setAttribute('aria-pressed',String(b===button))
    lastIndex=-1
    sync()
    redraw()
  }
  function trackCamera(cam,s,W,H,outTarget){
    const aRatio=W/H
    const h=Math.max(0,s.p[2]-.55)
    const isMobile=aRatio<.83
    const scale=Math.max(1,1.15/Math.max(.38,aRatio))
    const framing=isMobile?.68:1,fall=T.MathUtils.clamp(h/5,0,1)
    const a=T.MathUtils.smoothstep(s.p[0],0,33),b=T.MathUtils.smoothstep(s.p[0],37,69)
    const off=new T.Vector3(4.6-8.2*a-1.0*b,-6.0-8.2*fall,1.36+4.8*fall)
    outTarget.fromArray(s.p)
    outTarget.z-=2.0*fall
    // Let the car clear the window line during the roll. In landscape the
    // original line of sight puts the roof sign behind the navigation.
    const pass=fall*T.MathUtils.smoothstep(s.p[0],10,24)*(1-T.MathUtils.smoothstep(s.p[0],34,51))
    off.x+=pass*(isMobile?.75:3.85)
    const rise=pass*(isMobile?.12:1.48)
    off.z-=rise
    outTarget.z+=rise
    off.multiplyScalar(Math.max(1,scale*framing))
    cam.aspect=aRatio
    cam.fov=aRatio<.85?49:36
    cam.near=.043
    cam.far=1750
    cam.zoom=1
    cam.up.set(0,0,1)
    // Keep camera above the road, and frame the car clear of the instruments.
    cam.position.copy(outTarget).add(off)
    cam.position.z=Math.max(.4,cam.position.z)
    const forward=outTarget.clone().sub(cam.position).normalize()
    const side=forward.clone().cross(cam.up).normalize()
    const shift=isMobile?0:.038*T.MathUtils.clamp(aRatio,1,2)
    outTarget.addScaledVector(side,shift*off.length())
    outTarget.z-=.005*off.length()
    cam.lookAt(outTarget)
    cam.updateProjectionMatrix()
    return outTarget
  }
  let prev=null, index=1, lastIndex=-1, viewMode='track', hasPose=false
  const lastPos=new T.Vector3(), deltaPos=new T.Vector3(), trackTarget=new T.Vector3()
  camera.up.set(0,0,1)
  const orbit=new OrbitControls(camera,box)
  orbit.enablePan=false
  orbit.addEventListener('start',()=>{viewMode='orbit'})
  orbit.addEventListener('change',redraw)
  const menu=$('slice-menu')
  document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))menu.open=false})
  menu.addEventListener('keydown',e=>{if(e.key==='Escape')menu.open=false})
  function move(i){
    index=i
    const text=offsets[i].toFixed(3)+' m'
    put('section-offset',text)
    for(const b of document.querySelectorAll('[data-slice]'))
      b.setAttribute('aria-pressed',String(+b.dataset.slice===i))
    redraw()
  }
  for(const b of document.querySelectorAll('[data-slice]'))b.onclick=()=>move(+b.dataset.slice)
  $('section-alpha').oninput=e=>{plane.material.opacity=e.target.value/100;redraw()}
  for(const [key,item] of Object.entries({plane,lines,wire})){
    const b=$('section-'+key)
    b.onclick=()=>{item.visible=!item.visible;b.setAttribute('aria-pressed',String(item.visible));redraw()}
  }
  function sync(){
    put('scale-title','Relative air speed · m/s · √ scale')
    put('lo','0');put('mid',String(limit/4));put('hi',limit+'+')
    $('scale-bar').style.background='linear-gradient(to right,'+palette.map(([x,c])=>c+' '+x*100+'%').join(',')+')'
  }
  // Three.js line vertex colors are linear. Match the section's sRGB bytes.
  const colors={}
  for(const [key,ramp] of Object.entries(ramps)){
    colors[key]=ramp.map(([r,g,b])=>new T.Color(r/255,g/255,b/255).convertSRGBToLinear())
  }
  let drawnLimit
  function update(f){
    if(prev!==f||drawnLimit!==limit){
      let pointer=f.offset+width*height*offsets.length+1, vertex=f.vertex
      const batches=lines.children.map(()=>({xyz:[],rgb:[]}))
      for(const n of f.lengths){
        const xyz=new Int16Array(bytes,pointer,n*3)
        const jet=PORTS.some(({p})=>Math.hypot(xyz[0]*.001-p[0],
          xyz[1]*.001-p[1],xyz[2]*.001-p[2])<.20)
        for(let j=1;j<n;j++){
          if(data.speed[vertex+j-1]===255||data.speed[vertex+j]===255)continue
          const batch=batches[jet&&j<=7?1:0]
          for(let k=j-1;k<=j;k++){
            batch.xyz.push(xyz[3*k]*.001,xyz[3*k+1]*.001,xyz[3*k+2]*.001)
            const c=colors[limit][data.speed[vertex+k]]
            batch.rgb.push(c.r,c.g,c.b)
          }
        }
        vertex+=n
        pointer+=xyz.byteLength
      }
      lines.children.forEach((layer,i)=>{
        const {xyz,rgb}=batches[i]
        layer.visible=xyz.length>0
        if(!layer.visible)return
        layer.geometry.dispose()
        layer.geometry=new LineSegmentsGeometry().setPositions(xyz).setColors(rgb)
      })
      drawnLimit=limit
    }
    if(prev!==f||lastIndex!==index){
      const ramp=ramps[limit]
      const values=new Uint8Array(bytes,f.offset+index*width*height,width*height)
      for(let i=0;i<values.length;i++)pixels.set(ramp[values[i]],i*4)
      texture.needsUpdate=true
      plane.position.y=offsets[index]
      put('clipped','Field '+f.t.toFixed(2)+' s')
      lastIndex=index;prev=f
    }
  }
  function draw(s,loads){
    // Never blend fields across a flow restart.
    const frame=frames.reduce((best,f)=>f.domain===s.domain&&
      (!best||Math.abs(s.t-f.t)<Math.abs(s.t-best.t))?f:best,null)
    update(frame)
    body.position.fromArray(s.p)
    body.quaternion.set(s.q[1],s.q[2],s.q[3],s.q[0])
    const W=host.renderer.domElement.clientWidth||host.renderer.domElement.width||1
    const H=host.renderer.domElement.clientHeight||host.renderer.domElement.height||1
    const aspect=W/H
    if(viewMode==='track'){
      trackCamera(camera,s,W,H,trackTarget)
      orbit.target.copy(trackTarget)
    }else{
      camera.aspect=aspect
      camera.fov=aspect<.85?49:36
      camera.near=.043
      camera.far=1750
      camera.zoom=1
      camera.updateProjectionMatrix()
      if(!hasPose){
        trackCamera(camera,s,W,H,trackTarget)
        orbit.target.copy(trackTarget)
      }else{
        deltaPos.copy(body.position).sub(lastPos)
        camera.position.add(deltaPos)
        orbit.target.add(deltaPos)
      }
    }
    lastPos.copy(body.position)
    hasPose=true
    forces.update(s,camera,loads)
    host.renderer.render(scene,camera)
  }
  function resetView(){viewMode='track';camera.up.set(0,0,1);hasPose=false;redraw()}
  orbit.minDistance=2.3;orbit.maxDistance=34
  resetView();move(1)
  return {sync,draw,resetView}
}

function fetch(req){const s=typeof req==='string'?req:req.url;return globalThis.readEmbedded(s.startsWith('./')?'https://local.invalid/web/v3/'+s.slice(2):s)}
