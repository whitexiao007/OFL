import {guideDisplay} from '@local/web/v3/guide_display.mjs'
import {airMeter,airText} from '@local/web/v3/air_used.mjs'
import {pilotAt} from '@local/web/v3/branch.mjs'
import {setup,predictor} from '@local/web/v3/plant.mjs'
import {arrivalGate} from '@local/web/v3/crossing/arrival-gate.mjs'
import {presentation} from '@local/web/v3/crossing/presentation.mjs'
import {build} from '@local/web/v3/crossing/scene.mjs'
import {rot} from '@local/web/v3/body.mjs'
import {ticker,atControlEdge} from '@local/web/v3/ticker.mjs'

const $=id=>document.getElementById(id), on=(id,fn)=>$(id).addEventListener('click',fn)
const debug=new URL(location.href).searchParams.get('check')==='1'
const modes=['track','follow','curb','side','front','high','orbit']
const DT=.001, controls=new Map(), flags={mist:true,truck:true,loads:false,cutaway:false}
const input={KeyW:['forward',1],KeyS:['brake',1],KeyA:['turn',-1],KeyD:['turn',1],Space:['lift',1],
  KeyQ:['roll',1],KeyE:['roll',-1],ArrowUp:['pitch',-1],ArrowDown:['pitch',1],
  ArrowLeft:['turn',-1],ArrowRight:['turn',1]}
const el=(type)=>{
  const q=document.createElement(type)
  return q
}
const setText=(id,str)=>{const node=$(id);if(node.textContent!==str)node.textContent=str}
let renderer,dynamics,guide,car,lastStep=null,playing=false,end=false,branch='guided',camera=0
const landing=arrivalGate()
const show=presentation({
  again:()=>{restart();play(true)},
  render:()=>{dirty=true;if(debug&&renderer)draw()},
  // Switch display surfaces only. The pilot's preferred cutaway is restored on reset.
  skin:(metal)=>renderer.skin(metal?'cutaway':'shell'),
  leave:()=>{renderer.skin(flags.cutaway?'cutaway':'shell');renderer.endShow();dirty=true}
})
const clock=ticker({maxBatch:125,maxDebt:850})
const used=airMeter()
let tickId,step=0,skipped=0,reason='',readout=[],frames=0,dirty=true
let resumePoint=null
let clearance=Infinity,bank=0
const loading=globalThis.flightBoot
let field=null,opening=null,epoch=0,busy=false
const recording=()=>branch==='tunnel'
function waitForFields(next){
  busy=next
  $('play').disabled=next
  $('case-choice').disabled=next
  for(const b of $('branches').querySelectorAll('button'))b.disabled=next
}
const bars=[]
for(const [title,n] of [['Lift',4],['Side',2],['Rear',4]]){
  const b=el('label'),s=el('span');s.textContent=title;b.append(s)
  for(let i=0;i<n;i++){const f=el('i'),d=el('b');f.append(d);b.append(f);bars.push(d)}
  $('jets').append(b)
}
function keys(){
  const out={}
  for(const [name,value] of controls.values())out[name]=Math.max(-1,Math.min(1,(out[name]||0)+value))
  if(out.turn){out.strafe=-out.turn;out.turn=-out.turn}
  return out
}
function clearKeys(){
  controls.clear()
  for(const b of document.querySelectorAll('.held'))b.classList.remove('held')
}
function play(running){
  if(!renderer||busy)return
  if(running&&end)restart()
  playing=running
  if(!debug) {
    if(running){
      clock.resume(performance.now())
      if(tickId==null)tickId=setTimeout(tick,8)
    }else{
      clock.pause();clearTimeout(tickId);tickId=undefined
    }
  }
  $('play').querySelector('span').textContent=playing?'Pause':recording()?(end?'Replay':field?.isMotion()?'Play flight':'Play field'):end?'Try again':step>0?'Resume':branch==='manual'?'Take control':'Run the roll'
  $('icon').setAttribute('d',playing?'M5 4h5v16H5zM14 4h5v16h-5z':'M6 3v18l15-9z')
  if(!playing)clearKeys()
  dirty=true
}
function restart(){
  if(!renderer||busy)return
  show.reset();landing.reset()
  clock.reset()
  if(recording()){field.start();step=0;end=false;reason='';skipped=0;play(false);return}
  guide.reset(branch==='guided')
  used.reset(branch==='manual'?resumePoint:null)
  if(branch==='manual'&&resumePoint){
    const result=pilotAt(resumePoint,dynamics)
    car=result.car;lastStep=result.initial
  }else{
    car=setup(branch==='manual'?{mode:'manual',xSpeed:8}:{})
    lastStep=null
  }
  end=false;reason=''
  step=0;skipped=0;frames=0;clearance=Infinity;readout=[];bank=0
  renderer.clear()
  play(false)
}
async function change(mode,snapshot=null){
  if(!renderer||busy)return
  show.reset();landing.reset()
  const token=++epoch, view=loading.begin(mode)
  play(false);clock.reset()
  if(mode==='tunnel'&&!field){
    waitForFields(true)
    try {
      loading.stage(10,'Opening the replay')
      await new Promise(done=>requestAnimationFrame(done))
      opening??=import('@local/web/v3/field.mjs').then(async mod=>mod.fieldView(await renderer.replayHost(),()=>{dirty=true}))
      field=await opening
      if(token!==epoch)return
    } catch(err) {
      opening=null
      loading.failed('Recording unavailable. Return to the previous view.',view)
      reason='Recording unavailable · check local data'
      dirty=true;console.warn(err)
      return
    } finally {waitForFields(false)}
  }
  resumePoint=mode==='manual'?snapshot:null
  flags.crossing=resumePoint?.truckX??28
  loading.stage(mode==='tunnel'?92:55,mode==='tunnel'?'Drawing the field':'Preparing the car')
  branch=mode
  if(branch==='guided')document.querySelector('.heading').append($('flag'))
  else $('lab').insertBefore($('flag'),$('keyhelp'))
  if(recording())guide.hide()
  $('lab').classList.toggle('tunnel',recording())
  $('study').hidden=$('field-slider').hidden=!recording()
  $('fieldMethod').hidden=!recording()
  for(const b of $('branches').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.mode===branch))
  if(recording()){
    renderer.setCamera('track');renderer.clear()
    end=false;step=0;skipped=0;reason='';clearance=Infinity
    $('slice-menu').open=false;field.resetView();field.sync();play(false);draw();loading.done(view);return
  }
  renderer.setCamera(modes[camera])
  setText('rateTitle','Speed');setText('rateUnit','m/s');setText('turnTitle','Roll');setText('turnUnit','°')
  setText('headline',resumePoint?'Pilot from '+resumePoint.frame.t.toFixed(2)+' s':mode==='manual'?'Pilot the car':'The crossing')
  setText('source',resumePoint?'Live · reduced model':mode==='manual'?'Manual · 6 DOF':'Live model · 6 DOF')
  setText('condition','Hypothetical external air supply')
  flags.truck=mode==='guided'
  restart();draw();loading.done(view)
}
function aim(index){
  camera=index
  const title=modes[index]
  $('camera').querySelector('span').textContent=title[0].toUpperCase()+title.slice(1)
  renderer?.setCamera(title)
  $('camera').setAttribute('aria-pressed',String(index!==0))
  dirty=true
}
function finish(why){
  end=true;reason=why;play(false)
  if(branch==='guided'&&landing.eligible(why)){
    renderer.clear()
    renderer.showFlight(readout,used.kg)
    show.start(landing.report().impact,Math.hypot(...car.s.v))
  }
}
function advance(n){
  if(recording()){
    step+=n
    if(field.advance(n*DT)){end=true;play(false)}
    return
  }
  const held=keys()
  for(let j=0;j<n&&!end;j++){
    const previous=car.s
    lastStep=guide.advance(car,DT,held)
    used.advance(lastStep,DT)
    car=lastStep.car
    step++
    const {p,w,q}=car.s
    const h=p[2]-.55
    if(step%20===0)readout.push(h)
    const separation=Math.abs(p[0]-(flags.crossing??28))
    if(flags.truck&&separation<4.05&&Math.abs(p[1])<7.94){
      // Conservative visual clearance proxy using the maximum dimensions.
      const basis=[[1,0,0],[0,1,0],[0,0,1]].map(a=>Math.abs(rot(q,a)[2]))
      const floor=p[2]-basis[0]*2.24-basis[1]*1.04-basis[2]*.6-4
      clearance=Math.min(clearance,floor)
      if(floor<0)finish('Clearance limit · restart')
    }
    if(Math.min(...lastStep.c.gap)<-.08||h<-.25||h>20||Math.hypot(...w)>16)finish('Outside contact model · restart')
    if(Math.abs(p[1])>20||p[0]>275||p[0]<-160)finish('End of test area')
    if(branch==='guided')landing.observe({i:step,clearance,s:previous,
      contact:lastStep.c.gap,totalN:lastStep.c.force[2],
      launched:car.launched,landed:car.rested,jets:car.jets})
    if(!end&&step>=(branch==='manual'?20000:6400))finish('End of run')
  }
}
function sample(){
  if(recording())return field.sample()
  const s=car.s
  return {...s,roll:-car.roll*180/Math.PI,jets:car.jets,mass:car.cfg.mass,
    supportN:lastStep?.c.force[2]??car.cfg.mass*9.81,airWorld:lastStep?.airWorld||[0,0,0]}
}
function plot(){
  const c=$('strip'),g=c.getContext('2d')
  g.clearRect(0,0,c.width,c.height)
  g.lineWidth=1;g.strokeStyle='#b1cbe35a';g.beginPath();g.moveTo(0,66);g.lineTo(290,66);g.stroke()
  g.strokeStyle='#70ede1';g.lineWidth=2.4;g.beginPath()
  const len=branch==='manual'?1000:320
  readout.forEach((h,i)=>g.lineTo(i*290/len,66-Math.max(0,h)*6.2))
  g.stroke()
}
// Same display scales as the outlet hardware. The actual speed comes from the integrated state.
const displayCeiling=i=>i<4?308.44:i<6?260:170
function gauges(s){
  for(let i=0;i<10;i++){
    bars[i].style.height=Math.min(100,100*s.jets[i]/displayCeiling(i))+'%'
    bars[i].parentNode.setAttribute('aria-valuenow',s.jets[i].toFixed(1))
  }
}
let lastPanelMs=-Infinity
function draw(dt=0){
  const live=!debug&&playing&&!recording()
  const submit=renderer.gate.before(live)
  if(submit)renderer.cadence(live,!show.active&&!debug&&!recording()&&modes[camera]!=='orbit')
  if(show.active){
    if(submit){
      renderer.draw(sample(),0,{mist:false,loads:false,truck:true,crossing:flags.crossing,inspection:show.state()})
      renderer.gate.after(false)
      dirty=false;frames++
    }
    return
  }
  if(recording()){
    const {s,kg}=field.ui()
    setText('airKg',airText(kg))
    gauges(s)
    setText('phase',end?'END':playing?'REPLAY':'PAUSED')
    setText('flag',reason || (skipped>.18?'Slow display · time scaled':''))
    frames++;dirty=false
    return
  }
  // Avoid queuing more composites of the old 3D view while it is waiting on
  // a GPU fence. A slow device still gets fresh instruments every 320 ms.
  // The simulation clock, input and forecasting run independently of this.
  const now=performance.now()
  if(!submit && now-lastPanelMs<320)return
  lastPanelMs=now
  const s=sample(),h=s.p[2]-.55
  if(submit){
    renderer.draw(s,dt,flags)
    renderer.gate.after(live)
  }
  const gpu=renderer.gate.stats()
  $('stage').dataset.issued=gpu.accepted
  $('stage').dataset.skipped=gpu.skipped
  setText('seconds',s.t.toFixed(2))
  setText('rise',(Math.abs(h)<.005?0:h).toFixed(2))
  setText('speed',Math.hypot(...s.v).toFixed(1))
  setText('turn',String(Math.round(s.roll)))
  setText('fz',(s.airWorld[2]/1000).toFixed(1))
  setText('airKg',airText(used.kg))
  gauges(s)
  $('fill').style.width=Math.min(100,step*DT*100/(branch==='manual'?20:6.4))+'%'
  setText('phase',end?'FINISHED':!playing?(step?'PAUSED':'READY'):h<.02?(car.launched?'ROLLOUT':'RUNWAY'):Math.abs(s.w[0])>1?'ROLL':s.v[2]>0?'RISING':'DESCENT')
  setText('flag',reason || (lastStep?.air.outside?'Beyond fit · analytic fallback':skipped>.18?'Slow display · time scaled':lastStep?.req.limited?'Outlet limit reached':''))
  setText('legend',(flags.cutaway?'Illustrative hardware':flags.mist?'Optical mist':'Exterior view')+' · reduced model'+(flags.loads?' · air / weight / support':''))
  guide.update(car)
  plot();frames++;dirty=false
}
// Accrue physics time on a low-cost timer as well as on display callbacks.
// Single clock and fixed substeps avoid crediting the same elapsed time twice.
function pump(edge=false){
  if(debug||!playing)return
  const now=performance.now()
  const count=edge?atControlEdge(clock,now):clock.take(now)
  if(!count)return
  skipped=clock.info().dropped/1000
  if(recording())advance(count)
  else for(let n=count;n>0&&!end;n-=16){
    const sub=Math.min(n,16)
    advance(sub)
    if(flags.mist)renderer.trail(sample(),sub*DT)
  }
  dirty=true
}
function closeInput(){
  const ms=performance.now()
  pump(true)
  // Read-only timing receipt. No state can be set by editing these values.
  $('stage').dataset.inputEdge=JSON.stringify([ms,step,clock.info().dropped])
}
function tick(){
  tickId=undefined
  pump()
  if(playing)tickId=setTimeout(tick,8)
}
function loop(){
  pump()
  if(show.active)show.frame(performance.now())
  if(dirty||(!show.active&&!recording()&&modes[camera]==='orbit'))draw(0)
  if(!debug)requestAnimationFrame(loop)
}
function buttons(){
  on('play',()=>play(!playing))
  on('restart',()=>{restart();draw()})
  for(const k of ['pressure','speed','zoom','outline','rate'])on('field-'+k,()=>{
    if(!recording()||busy)return
    field.change(k);field.sync();draw()
  })
  for(const k of ['release','turn','land','force'])on('motion-'+k,()=>{
    if(!recording()||!field.isMotion()||busy)return
    if(k!=='force'){
      play(false); end=false; reason=''; step=0; clock.reset(); skipped=0
    }
    field.event(k);field.sync();if(k!=='force')play(false);draw()
  })
  $('field-slider').oninput=e=>{
    if(!recording()||busy)return
    play(false);end=false;reason='';step=0;clock.reset();skipped=0
    field.seek(Number(e.target.value));play(false);draw()
  }
  $('case-choice').onchange=async e=>{
    if(!recording()||busy)return
    const view=loading.begin('tunnel')
    play(false);waitForFields(true)
    $('slice-menu').open=false
    try {await field.select(e.target.value);clock.reset();reason='';end=false;step=0;skipped=0}
    catch(err) {loading.failed('Recording unavailable. Try another selection.',view);reason='Recording unavailable';$('case-choice').value=field.ready().case;console.warn(err)}
    finally {waitForFields(false);field.sync();play(false);draw();loading.done(view)}
  }
  on('try-state',()=>{
    if(!recording()||busy)return
    play(false)
    const point=field.branchPoint()
    try{pilotAt(point,dynamics)}catch{
      reason='Sample unavailable for live control'
      draw()
      return
    }
    camera=0
    aim(0)
    change('manual',point)
  })
  on('camera',()=>aim((camera+1)%modes.length))
  on('about',()=>{play(false);$('details').showModal()})
  on('dismiss',()=>$('details').close())
  for(const b of $('branches').querySelectorAll('button'))b.onclick=()=>change(b.dataset.mode)
  for(const key of ['cutaway','mist','loads'])on(key,async()=>{
    const next=!flags[key]
    if(key==='cutaway'){
      $(key).disabled=true
      try{await renderer.skin(next?'cutaway':'shell')}
      catch(e){reason='Cutaway unavailable';console.warn(e);dirty=true;return}
      finally{$(key).disabled=false}
    }
    if(key==='mist')renderer.clear()
    flags[key]=next;$(key).setAttribute('aria-pressed',String(next));dirty=true;if(!playing)draw()
  })
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||$('details').open)return
    if(busy)return
    if(show.active){
      if(e.repeat)return
      if(e.code==='KeyR'||e.code==='Escape')restart()
      else if(e.code==='KeyP')show.toggle()
      else if(e.code==='KeyC')$('visit').click()
      return
    }
    if(recording()){
      if(e.target.matches('input,select')&&!['KeyP','KeyR'].includes(e.code))return
      if(e.code==='KeyP'&&!e.repeat)play(!playing)
      if(e.code==='KeyR'&&!e.repeat){restart();draw()}
      return
    }
    if(e.code in input){
      e.preventDefault();closeInput()
      if(show.active)return
      if(!playing&&!e.repeat)play(true)
      controls.set(e.code,input[e.code])
    }else if(!e.repeat){
      if(e.code==='KeyP')play(!playing)
      if(e.code==='KeyV')aim(modes[camera]==='curb'?0:modes.indexOf('curb'))
      if(e.code==='KeyR')restart()
      if(e.code==='KeyC')aim((camera+1)%modes.length)
    }
  })
  window.addEventListener('keyup',e=>{if(controls.has(e.code))closeInput();controls.delete(e.code)})
  for(const b of $('buttons').querySelectorAll('button')){
    b.onpointerdown=e=>{
      e.preventDefault()
      closeInput()
      if(show.active)return
      b.setPointerCapture(e.pointerId)
      if(!playing)play(true)
      b.classList.add('held')
      controls.set(e.pointerId,[b.dataset.axis,Number(b.dataset.value||1)])
    }
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{if(controls.has(e.pointerId))closeInput();controls.delete(e.pointerId);b.classList.remove('held')}
  }
  window.addEventListener('blur',()=>{clearKeys();play(false)})
  window.addEventListener('resize',()=>{renderer.resize();dirty=true})
  document.addEventListener('visibilitychange',()=>{if(document.hidden)play(false)})
}
async function start(){
  loading.stage(72,'Preparing the flight guide')
  const [data,catalog]=await Promise.all([
    fetch('./loads.json').then(r=>r.json()),fetch('./ports.json').then(r=>r.json())])
  if(catalog.ports.length!==10)throw Error('outlet count')
  catalog.ports.forEach((port,i)=>{
    if(port.index!==i)throw Error('outlet order')
    const gauge=bars[i].parentNode
    gauge.title=port.group+' · '+port.label
    gauge.setAttribute('role','meter')
    gauge.setAttribute('aria-label',port.group+' '+port.label+' outlet speed in m/s')
    gauge.setAttribute('aria-valuemin',0)
    gauge.setAttribute('aria-valuemax',displayCeiling(i))
  })
  dynamics=predictor(data)
  guide=guideDisplay(data,dynamics,()=>{
    if(debug&&renderer)draw()
    else if(!playing&&guide&&car)guide.update(car)
  })
  document.querySelector('.heading').append($('flag'))
  await loading.buildPart(0)
  const [,scene]=await Promise.all([guide.setEnabled(true),build($('stage'))])
  loading.assembled(4)
  loading.stage(93,'Connecting the controls')
  renderer=scene
  restart()
  await loading.present(96,'Drawing the first view','All four steps complete')
  draw()
  // A submitted first view may still be waiting for shader compilation.
  // Start the simulation only once visitors have a frame to act on.
  if(!debug){
    const mark=performance.now()
    renderer.gate.after(true)
    while(!renderer.gate.before(true) && performance.now()-mark<12000)
      await new Promise(done=>requestAnimationFrame(done))
    renderer.gate.reset()
    $('stage').dataset.issued='0'
    $('stage').dataset.skipped='0'
    $('stage').dataset.firstFrameMs=(performance.now()-mark).toFixed(2)
  }
  buttons()
  loading.done()
  $('play').disabled=false
  if(debug){
    // Only exposed for deterministic local acceptance tests. Advance by whole
    // simulated milliseconds; never allow pose or load overrides from the page.
    window.checkLab={
      inspection:()=>({progress:landing.report(reason),view:show.state(),model:renderer.inspect()}),
      advanceView(ms){if(!Number.isInteger(ms)||ms<0||ms>30000)throw Error('invalid presentation time');show.advance(ms/1000)},
      guide:()=>guide.state(),
      state:()=>({s:sample(),branch,playing,field:recording()?field.ready():null,reason,clearance:Number.isFinite(clearance)?clearance:null,frames,...renderer.info()}),
      step(count){
        if(!Number.isInteger(count)||count<0||count>21000)throw Error('invalid steps')
        for(let n=count;n>0&&!end;n-=16){
          const sub=Math.min(n,16)
          advance(sub)
          if(n>16){if(!recording()&&flags.mist)renderer.trail(sample(),sub*DT)}
          else {draw(sub*DT);return}
        }
        draw()
      }, draw, restart, aim
    }
  }else requestAnimationFrame(loop)
}
start().catch(err=>{
  console.error(err)
  loading.failed('Unable to open this scene. Use a WebGL 2 browser and try again.')
})

function fetch(req){const s=typeof req==='string'?req:req.url;return globalThis.readEmbedded(s.startsWith('./')?'https://local.invalid/web/v3/'+s.slice(2):s)}
