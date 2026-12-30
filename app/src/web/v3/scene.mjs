// Private viewer. SI meters. Positive x forward and z up. This renderer cannot
// write a car state. Only real-time integrated or recorded samples reach draw().
import * as T from '@local/web/node_modules/three/build/three.module.js'
import {GLTFLoader} from '@local/web/node_modules/three/examples/jsm/loaders/GLTFLoader.js'
import {RoomEnvironment} from '@local/web/node_modules/three/examples/jsm/environments/RoomEnvironment.js'
import {OrbitControls} from '@local/web/node_modules/three/examples/jsm/controls/OrbitControls.js'
import {hardware,crossTruck} from '@local/web/v3/hardware.mjs'
import {createRunway} from '@local/web/v3/runway.mjs'
import {levels} from '@local/web/v3/shell.mjs'
import {makeCompact} from '@local/web/v3/compact.mjs'
import {makeGate} from '@local/web/v3/submit.mjs'
import {makeQuality} from '@local/web/v3/resolution.mjs'
import {createCores} from '@local/web/v3/cores.mjs'
import {makeForces} from '@local/web/v3/forces.mjs'
import {createMist} from '@local/web/v3/mist.mjs'
import {loadDisplayModel} from '@local/web/lift/cutaway.mjs'

const V=(...a)=>new T.Vector3(...a), clamp=T.MathUtils.clamp
const wheelAxis=V(0,0,-1) // axle in glTF, mapped to lateral +Y
const glb=new URL('../../exports/roadster.glb',"https://local.invalid/web/v3/scene.mjs").href
let loading
async function metal(){
  if(!loading) loading=loadDisplayModel(new URL('../../exports/lift/site/assets/',"https://local.invalid/web/v3/scene.mjs").href)
  const shell=await loading
  shell.groups.Test.visible=false
  for(const name of ['Under','Side'])shell.groups[name].visible=true
  shell.body.traverse(o=>{
    if(o.material?.uniforms?.density)o.material.uniforms.density.value=.46
  })
  shell.root.position.z=-.55
  return shell
}
async function painted(){
  const root=new T.Group(),asset=await new GLTFLoader().loadAsync(glb)
  root.rotation.x=Math.PI/2
  root.position.z=-.55
  root.add(asset.scene)
  const wheels=[]
  asset.scene.traverse(o=>{
    if(/^(Thruster_|Nozzle_|PlateText$)/.test(o.name))o.visible=false
    if(/^Wheel_(?:FL|FR|RL|RR)$/.test(o.name)) wheels.push(o)
    if(!o.isMesh)return
    o.userData.displayMaterial=o.material.name
    o.castShadow=true
    const m=o.material
    if(m.name==='Car_Paint'){
      m.color.set(0x81aac6);m.metalness=.82;m.roughness=.25;m.envMapIntensity=1.12
      if(m.isMeshPhysicalMaterial){m.clearcoat=1;m.clearcoatRoughness=.12}
    }else if(m.name==='Car_Glass'){
      m.color.set(0x071420);m.roughness=.11;m.metalness=.5;m.envMapIntensity=.57;m.opacity=1;m.transparent=false
    }else if(/Car_Wheel$/.test(m.name)){m.color.set(0x849bb4);m.metalness=.85;m.roughness=.32}
    else if(m.name==='Car_Tyre'){m.color.set(0x0b1018);m.roughness=.86;m.metalness=.1}
    else if(/TailLight|HeadLight/.test(m.name)){m.emissive.set(/Head/.test(m.name)?0xcaeaff:0xff1a03);m.emissiveIntensity=2.9}
  })
  // Front pivots belong to their steering nodes and rear wheels have a
  // local axle transform in glTF. Check them with composed matrices.
  root.updateMatrixWorld(true)
  if(wheels.length!==4)throw Error('wheel mapping')
  for (const wheel of wheels) {
    const expected=wheel.getWorldPosition(V())
    const check=()=>{
      root.updateMatrixWorld(true)
      const center=new T.Box3().setFromObject(wheel,true).getCenter(V())
      if(expected.distanceTo(center)>.002 || Math.abs(Math.abs(center.y)-.84)>.002 ||
         Math.abs(Math.abs(center.x)-1.36)>.002 || Math.abs(center.z+.21)>.002)throw Error('wheel pivot')
    }
    check()
    wheel.quaternion.setFromAxisAngle(wheelAxis,1.2)
    check()
    wheel.quaternion.identity()
  }
  return {root,pivots:wheels}
}
function darkSpot(scene){
  const n=64, pixels=new Uint8Array(n*n*4)
  for(let j=0;j<n;j++) for(let i=0;i<n;i++){
    const r2=((j+.5)/n*2-1)**2+((i+.5)/n*2-1)**2
    pixels[4*(n*j+i)+3]=Math.round(255*Math.max(0,1-r2)**2)
  }
  const tex=new T.DataTexture(pixels,n,n);tex.magFilter=T.LinearFilter;tex.needsUpdate=true
  const mat=new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false})
  const spot=new T.Mesh(new T.PlaneGeometry(1,1),mat); scene.add(spot)
  return spot
}

// No renderer details are recorded. Detect a known CPU fallback once so we
// avoid multisampled rendering and a costly live shader change on those machines.
function cpuRasterizer(){
  const ctx=document.createElement('canvas').getContext('webgl2')
  if(!ctx)return false
  try{
    const ext=ctx.getExtension('WEBGL_debug_renderer_info')
    return !!ext && /swiftshader|llvmpipe|software rasterizer|softpipe/i.test(ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL))
  }catch{return false}
  finally{ctx.getExtension('WEBGL_lose_context')?.loseContext()}
}
export async function build(canvas) {
  const mobile=matchMedia('(max-width:700px)').matches
  const software=cpuRasterizer()
  const renderer=new T.WebGLRenderer({canvas,antialias:!software,alpha:false,powerPreference:'high-performance'})
  renderer.outputColorSpace=T.SRGBColorSpace
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.09
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  const camera=new T.PerspectiveCamera(38,1,.043,1750)
  camera.up.set(0,0,1);camera.position.set(4,-8,2)
  const world=new T.Scene(),runway=createRunway(world)
  if(mobile)runway.sun.shadow.mapSize.set(1024,1024)
  const studio=new RoomEnvironment()
  const env=new T.PMREMGenerator(renderer),texture=env.fromScene(studio,.035)
  world.environment=texture.texture
  world.environmentRotation.set(Math.PI/2,0,.34)
  world.environmentIntensity=.44
  studio.dispose();env.dispose()
  const pose=new T.Group();world.add(pose)
  const sheet=await painted()
  pose.add(sheet.root)
  const detail=levels(sheet.root)
  let cutaway=null
  const ports=hardware(pose)
  const truck=crossTruck(world,28)
  truck.root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}})
  const shadow=darkSpot(world)
  const cores=createCores(world)
  const vapor=createMist(world,mobile?3050:5600)
  const indicators=makeForces(world)
  const orbit=new OrbitControls(camera,canvas)
  orbit.maxDistance=34;orbit.minDistance=2.3;orbit.enablePan=false
  orbit.enableDamping=true;orbit.dampingFactor=.14
  orbit.enabled=false
  let mode='track',aspect=1,view='shell',last=V(),n=0
  const gate=makeGate(renderer.getContext())
  const quality=makeQuality(software)
  const compact=makeCompact()
  let motion=false,lastDraw=0
  function cadence(live,interactive=false){
    const now=performance.now()
    quality.sample((now-lastDraw)*.001,live)
    // Compiling a second shader set on pause or finish can block a CPU
    // renderer for seconds. Paused orbit and recorded CFD retain full detail.
    motion=live||(interactive&&software)
    lastDraw=now
    const W=canvas.clientWidth,H=canvas.clientHeight
    if(!W||!H)return
    const {tier}=quality.settings(W,H,window.devicePixelRatio||1,motion)
    if(canvas.dataset.quality!==tier)resize()
  }
  function resize(){
    const W=canvas.clientWidth,H=canvas.clientHeight
    if(!W||!H)return
    const next=quality.settings(W,H,window.devicePixelRatio||1,motion)
    canvas.dataset.quality=next.tier
    detail.sync(next.tier==='fast')
    compact.sync(world,next.tier==='fast')
    renderer.shadowMap.enabled=next.shadows
    renderer.setPixelRatio(next.ratio)
    renderer.setSize(W,H,false)
    if(vapor.root.material.uniforms.uScale) vapor.root.material.uniforms.uScale.value=H*renderer.getPixelRatio()*1.2
    aspect=camera.aspect=W/H
    camera.fov=aspect<.85?49:36
    camera.updateProjectionMatrix()
  }
  resize()
  async function skin(which){
    if(which==='cutaway'&&!cutaway){
      const a=await metal()
      pose.add(a.root)
      cutaway=a
      compact.invalidate()
      compact.sync(world,canvas.dataset.quality==='fast')
    }
    view=which
    sheet.root.visible=view==='shell'
    ports.setCutaway(!sheet.root.visible)
    if(cutaway)cutaway.root.visible=!sheet.root.visible
  }
  function setCamera(name) {
    mode=name; orbit.enabled=name==='orbit'
    if(orbit.enabled){orbit.target.copy(last);orbit.update()}
  }
  function look(subject,s) {
    const h=Math.max(0,s.p[2]-.55)
    const mobile=aspect<.83
    const scale=Math.max(1,1.15/Math.max(.38,aspect))
    const target=subject.clone()
    if(mode==='orbit'){
      camera.position.add(target.clone().sub(last))
      orbit.target.copy(target);orbit.update()
    }else{
      let off,framing=mobile?.68:1,fall=clamp(h/5,0,1)
      if(mode==='follow') off=V(-5.6,-3.5,1.75)
      else if(mode==='front') off=V(5.4,-3.3,.96)
      else if(mode==='high') off=V(-2.6,-3.,8)
      else if(mode==='side') off=V(-.4,-8.4,1.22)
      else {
        const a=T.MathUtils.smoothstep(s.p[0],0,33),b=T.MathUtils.smoothstep(s.p[0],37,69)
        off=V(4.6-8.2*a-1.0*b,-6.0-8.2*fall,1.36+4.8*fall)
        target.z-=2.0*fall
      }
      off.multiplyScalar(Math.max(1,scale*framing))
      // Keep camera above the road, and frame the car clear of the instruments.
      camera.position.copy(target).add(off)
      camera.position.z=Math.max(.4,camera.position.z)
      const forward=target.clone().sub(camera.position).normalize()
      const side=forward.clone().cross(camera.up).normalize()
      const shift=mobile?0:.038*clamp(aspect,1,2)
      target.addScaledVector(side,shift*off.length())
      target.z-=(mobile?.005:.005)*off.length()
      camera.lookAt(target)
    }
    last.copy(subject)
  }
  function draw(sample,dt,opts={}){
    const {p,q,jets,v,w}=sample
    pose.position.fromArray(p)
    pose.quaternion.set(q[1],q[2],q[3],q[0])
    for(const pivot of sheet.pivots)pivot.quaternion.setFromAxisAngle(wheelAxis,p[0]/.34)
    ports.update(jets)
    truck.root.visible=!!opts.truck
    truck.root.position.x=opts.crossing??28
    shadow.position.set(p[0],p[1],.009)
    const H=Math.max(0,p[2]-.55)
    shadow.scale.set(6+H*.46,3.1+.44*H,1)
    shadow.material.opacity=.89/(1+H*1.2)
    vapor.root.visible=!!opts.mist
    cores.root.visible=!!opts.mist
    if(opts.mist)cores.update(sample)
    if(dt>0&&opts.mist) vapor.update({p,q,jets,v,w},Math.min(1/30,dt))
    runway.update(sample.t)
    look(pose.position,sample)
    indicators.update(sample,camera,!!opts.loads)
    renderer.render(world,camera)
    n=renderer.info.render.calls
  }
  function clear(){ vapor.clear() }
  async function flightWire(){
    const shell=await metal()
    const wire=shell.body.clone()
    wire.position.z=-.55
    wire.traverse(o=>{
      if(!o.material)return
      o.material=o.material.clone()
      o.material.uniforms.density.value=o.isLineSegments ? .82 : .60
      o.renderOrder=3
    })
    return wire
  }
  return {flightWire,draw,cadence,gate,trail:(s,dt)=>vapor.update(s,dt),clear,skin,setCamera,resize,world,camera,pose,renderer,info:()=>({calls:n,triangles:renderer.info.render.triangles,shell:detail.info(),forces:indicators.stats(),view,mode,...vapor.stats()})}
}
