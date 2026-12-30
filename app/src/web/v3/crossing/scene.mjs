// Open Flight Lab. SI meters. Positive x forward and z up. This renderer cannot
// write a car state. Only real-time integrated or recorded samples reach draw().
import * as T from '@local/web/node_modules/three/build/three.module.js'
import {GLTFLoader} from '@local/web/node_modules/three/examples/jsm/loaders/GLTFLoader.js'
import {RoomEnvironment} from '@local/web/node_modules/three/examples/jsm/environments/RoomEnvironment.js'
import {OrbitControls} from '@local/web/node_modules/three/examples/jsm/controls/OrbitControls.js'
import {createVeil} from '@local/web/v3/crossing/v53_veil.mjs'
import {crossTruck,PORTS} from '@local/web/v3/hardware.mjs'
import {createRunway} from '@local/web/v3/crossing/runway.mjs'
import {paintDashboard} from '@local/web/v3/crossing/dashboard.mjs'
import {stageCamera} from '@local/web/v3/crossing/inspection-view.mjs'
import {createCrossingCar} from '@local/web/v3/crossing/car/car.mjs'
import {makeCompact} from '@local/web/v3/compact.mjs'
import {makeGate} from '@local/web/v3/submit.mjs'
import {makeQuality} from '@local/web/v3/resolution.mjs'
import {createCores} from '@local/web/v3/cores.mjs'
import {makeForces} from '@local/web/v3/forces.mjs'
import {createMist} from '@local/web/v3/mist.mjs'
import {loadFlightShell} from '@local/web/lift/cutaway.mjs'

const V=(...a)=>new T.Vector3(...a), clamp=T.MathUtils.clamp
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
  const uri=new URL('./car/TrackD.glb',"https://local.invalid/web/v3/crossing/scene.mjs").href
  const ready= new GLTFLoader().loadAsync(uri)
  const software=cpuRasterizer()
  const renderer=new T.WebGLRenderer({canvas,antialias:!software,alpha:false,powerPreference:'high-performance'})
  renderer.outputColorSpace=T.SRGBColorSpace
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.09
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  const camera=new T.PerspectiveCamera(38,1,.043,1750)
  camera.up.set(0,0,1);camera.position.set(4,-8,2)
  const world=new T.Scene()
  const studio=new RoomEnvironment()
  const env=new T.PMREMGenerator(renderer),texture=env.fromScene(studio,.035,.1,100,{size:mobile?128:256})
  world.environment=texture.texture
  world.environmentRotation.set(Math.PI/2,0,.34)
  world.environmentIntensity=.44
  studio.dispose();env.dispose()
  const pose=new T.Group()
  const asset=await ready
  const car=await createCrossingCar(asset)
  await globalThis.flightBoot.buildPart(3)
  const runway=createRunway(world)
  if(mobile)runway.sun.shadow.mapSize.set(1024,1024)
  world.add(pose)
  pose.add(car.root)
  // The independent flight ledger is complete before this read-only replay
  // display is painted. Keep the car's original display throughout the flight.
  const cockpit=asset.scene.getObjectByName('Display')?.material.map
  const ink=cockpit?.isCanvasTexture?cockpit.image.getContext('2d'):null
  const stock=ink?.getImageData(0,0,ink.canvas.width,ink.canvas.height)
  let trace=null
  function showFlight(rise,kg){
    if(!ink || rise.length!==320 || !Number.isFinite(kg))return
    ink.save()
    try{
      ink.setTransform(ink.canvas.width/512,0,0,ink.canvas.height/256,0,0)
      paintDashboard(ink,rise,kg)
      trace={sampleCount:rise.length,peak:Math.max(...rise),airKg:kg}
      cockpit.needsUpdate=true
    } finally {ink.restore()}
  }
  const panels=['Door_L','Door_R'].map(name=>asset.scene.getObjectByName(name))
  if(!panels.every(Boolean))throw Error('missing door pivot')
  const truck=crossTruck(world,28)
  truck.root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}})
  const shadow=darkSpot(world)
  const cores=createCores(world)
  const vapor=createMist(world,mobile?3050:5600)
  const banks=['lift','rear','side'].map(name=>createVeil(T,world,PORTS,name))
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
  function skin(which){
    if(which===view)return
    compact.invalidate()
    car.setCutaway(which==='cutaway')
    compact.sync(world,canvas.dataset.quality==='fast')
    view=which
  }
  function setCamera(name) {
    mode=name; orbit.enabled=name==='orbit'
    camera.fov=aspect<.85?49:36
    camera.updateProjectionMatrix()
    if(orbit.enabled){orbit.target.copy(last);orbit.update()}
  }
  function look(subject,s) {
    const h=Math.max(0,s.p[2]-.55)
    const mobile=aspect<.83
    const scale=Math.max(1,1.15/Math.max(.38,aspect))
    const target=subject.clone()
    if(mode==='curb'){
      camera.position.set(33,24,1.6)
      const d=Math.max(8,camera.position.distanceTo(subject))
      const portrait=1-T.MathUtils.smoothstep(aspect,.55,.95)
      const nearTruck=1-T.MathUtils.smoothstep(Math.hypot(subject.x-28,subject.y),4,14)
      const wanted=clamp(.35-.16*T.MathUtils.smoothstep(d,24,75),.19,.55)
      const span=4.6*(1+.4*nearTruck)
      const fovFor=(width,fraction)=>2*Math.atan(width/(2*d*Math.max(.2,aspect)*fraction))*180/Math.PI
      const minFov=6,maxFov=70+8*portrait
      camera.fov=Math.min(maxFov,Math.max(minFov,fovFor(span,wanted)))
      camera.fov=Math.max(camera.fov,fovFor(4.6,.55))
      target.copy(subject)
      target.z-=.25*T.MathUtils.smoothstep(subject.z,3,12)
      camera.lookAt(target)
      camera.updateProjectionMatrix()
      last.copy(subject)
      return
    }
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
        const pass=fall*T.MathUtils.smoothstep(s.p[0],10,24)*(1-T.MathUtils.smoothstep(s.p[0],34,51))
        off.x+=pass*(mobile?.75:3.85)
        const rise=pass*(mobile?.12:1.48)
        off.z-=rise
        target.z+=rise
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
    const viewState=opts.inspection
    car.update({distance:p[0],door:viewState?.door??0,jets})
    truck.root.visible=!!opts.truck
    truck.root.position.x=opts.crossing??28
    shadow.position.set(p[0],p[1],.009)
    const H=Math.max(0,p[2]-.55)
    shadow.scale.set(6+H*.46,3.1+.44*H,1)
    shadow.material.opacity=.89/(1+H*1.2)
    vapor.root.visible=!!opts.mist
    // Preserve the technical filaments in the cutaway. The painted shell uses
    // the ten post-lag outlet speeds for optical mist only.
    cores.root.visible=!!opts.mist&&view==='cutaway'&&!viewState
    if(cores.root.visible)cores.update(sample)
    for(const bank of banks){
      if(opts.mist&&view!=='cutaway'&&!viewState)bank.update(sample,false)
      else bank.clear()
    }
    if(dt>0&&opts.mist) vapor.update({p,q,jets,v,w},Math.min(1/30,dt))
    runway.update(sample.t)
    if(viewState){
      orbit.enabled=false
      world.environmentIntensity=.65
      stageCamera(camera,pose,viewState)
    }
    else look(pose.position,sample)
    indicators.update(sample,camera,!!opts.loads)
    renderer.render(world,camera)
    n=renderer.info.render.calls
  }
  function endShow(){
    world.environmentIntensity=.44
    if(trace && ink){
      ink.putImageData(stock,0,0)
      cockpit.needsUpdate=true
    }
    trace=null
    camera.near=.043
    camera.zoom=1
    if(mode==='orbit'){
      orbit.enabled=true
      camera.position.copy(last).add(V(5,-6,2))
      orbit.target.copy(last)
      orbit.update()
    }
    resize()
    clear()
  }
  function inspect(){
    // Query the actual visible scene graph for the offline regression checks.
    // Neither the control state nor a display toggle describes mesh visibility.
    const count=name=>{
      const group=car.root.getObjectByName(name)
      if(!group)return null
      for(let p=group;p;p=p.parent)if(!p.visible)return 0
      let meshes=0
      group.traverseVisible(o=>{if(o.isMesh||o.isLineSegments)meshes++})
      return meshes
    }
    return {
      trace, mistBanks:banks.map(b=>b.stats()),
      hardware:{ports:count('JetworkPorts'),inside:count('JetworkInternals')},
      view, camera:camera.position.toArray(), triangles:renderer.info.render.triangles,
      doors:panels.map(o=>({name:o.name,visible:o.visible,q:o.quaternion.toArray(),
         p:o.position.toArray(),world:o.getWorldPosition(V()).toArray()}))
    }
  }
  function clear(){ vapor.clear();for(const bank of banks)bank.clear() }
  // Keep the original mesh registration in recorded-flow views, independent
  // of the new display vehicle and its opening doors.
  async function replayHost(){
    return {renderer,flightWire,clear,camera,world}
  }
  async function flightWire(){
    const shell=await loadFlightShell(new URL('../../../exports/lift/site/assets/',"https://local.invalid/web/v3/crossing/scene.mjs").href)
    const wire=shell.body
    wire.position.z=-.55
    wire.traverse(o=>{
      if(!o.material)return
      o.material=o.material.clone()
      o.material.uniforms.density.value=o.isLineSegments ? .82 : .60
      o.renderOrder=3
    })
    return wire
  }
  return {showFlight,inspect,endShow,replayHost,flightWire,draw,cadence,gate,trail:(s,dt)=>vapor.update(s,dt),clear,skin,setCamera,resize,world,camera,pose,renderer,info:()=>({calls:n,triangles:renderer.info.render.triangles,shell:'Track D',forces:indicators.stats(),view,mode,...vapor.stats()})}
}
