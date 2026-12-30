// A manual branch takes the recorded kinematics and actuator state, never
// the recorded loads, future commands or stored flow. Forces immediately
// come from the same reduced estimator as a fresh pilot run.
import {setup} from '@local/web/v3/plant.mjs'
import {unit,rot,contact,euler} from '@local/web/v3/body.mjs'

export function pilotAt(snapshot,predictor){
  const {frame:s,release,contact:touch,name}=snapshot
  if(!s||!/^liftV3[A-Za-z0-9]+$/.test(name)||s.mass!==1800||!Number.isFinite(s.t)||s.t<0||!Number.isFinite(s.roll))throw Error('Invalid sample')
  for(const [k,n] of Object.entries({p:3,v:3,q:4,w:3,jets:10})){
    if(!Array.isArray(s[k])||s[k].length!==n||!s[k].every(Number.isFinite))throw Error('Invalid '+k)
  }
  if(Math.abs(Math.hypot(...s.q)-1)>.0001 || s.jets.some(u=>u<0||u>308.441))throw Error('Sample outside limits')
  for(const x of [release,touch])if(x!==null&&(!Number.isFinite(x)||x<0))throw Error('Invalid event')
  if(touch!==null&&!(release!==null&&release<touch))throw Error('Contact chronology')
  const car=setup({mode:'manual',xSpeed:s.v[0]})
  const q=unit(s.q)
  const roll=-s.roll*Math.PI/180
  if(Math.abs(Math.sin((roll-euler(q)[0])*.5))>.00005)throw Error('Roll convention')
  car.s={t:s.t,p:s.p.slice(),q,w:s.w.slice(),v:s.v.slice()}
  car.jets=s.jets.map(v=>Math.min(308.44,v))
  car.roll=roll
  // Saved state timestamps have single-precision storage.
  car.launched=release!==null&&s.t+1e-6>=release
  car.rested=touch!==null&&s.t+1e-6>=touch
  car.liftTime=car.launched?release:null
  car.touchdown=car.rested?touch:null
  const air=predictor.estimate(car.s,car.jets,car.options)
  const c=contact(car.s,car.cfg)
  return {car,initial:{air,c,airWorld:rot(q,air.force),req:{limited:false}}}
}
export function selfTest(){
  const check=(x)=>{if(!x)throw Error('sample test')}
  const dyn={estimate:()=>({force:[1,0,1000]})}
  const s={t:4.1,q:[-1,0,0,0],w:[.1,.2,.3],p:[1,2,.8],v:[12,1,.25],mass:1800,roll:360,jets:Array(10).fill(10),airWorld:[-500,0,999]}
  const trace={frame:s,name:'liftV3X',release:.1,contact:5.5}
  const {car,initial}=pilotAt(trace,dyn)
  check(car.launched&&!car.rested&&car.liftTime===.1&&car.touchdown===null)
  check(car.s.t===s.t&&car.s.w[2]===.3&&Math.abs(car.roll+2*Math.PI)<1e-9)
  check(initial.airWorld[2]===1000)
  car.s.p[0]=4;car.jets[0]=0
  check(s.p[0]===1&&s.jets[0]===10)
  const late=pilotAt({...trace,contact:3},dyn)
  check(late.car.rested&&late.car.touchdown===3)
  for(const bad of [{q:[2,0,0,0]},{roll:180},{jets:[10]},{jets:Array(10).fill(315)},{t:NaN}]){
    let rejected=false
    try{pilotAt({...trace,frame:{...s,...bad}},dyn)}catch{rejected=true}
    check(rejected)
  }
  return true
}
