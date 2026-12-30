// Numerical animation study only. The air source is hypothetical and external.
// SI body +x forward, +y left, +z up. Contact and aero loads stay separate.
import {step, contact, initial, euler, quat, inv, mul, rot, cross} from '@local/web/v3/body.mjs'
import {ideal, speedFor, CAP, evaluate, compile} from '@local/web/v3/air.mjs'
import {allocate} from '@local/web/v3/allocate.mjs'
import {plan,guidance} from '@local/web/v3/plan.mjs'

const TAU = Math.PI*2, G = 9.81
const clip = (v,a,b)=>Math.max(a,Math.min(b,v))
const combine = (a,b,k=1)=>a.map((x,j)=>x+k*b[j])
const smooth = a => {a=clip(a,0,1);return a*a*(3-2*a)}
const windowAt = (t,a,b,d=.035)=>smooth((t-a)/d)*smooth((b-t)/d)
const zero = ()=>[0,0,0]
const inertia = [767.775,3000,3200]
const defaultOptions = {
  mass:1800, xSpeed:12.35418, ySpeed:0, windX:0, windY:0,
  feedback:true, side:true, rear:true, correction:true, steering:1, trim:1,
  throttle:1, maxSpeed:CAP, response:.022, startRoll:0, startYaw:0,
  startSpin:0, rearSpeed:58, leftGain:1, drive:true, ground:null,
  yawGain:1, inertialScale:1, mode:'maneuver'
}
export function setup(o={}){
  const a={...defaultOptions,...o}
  for(const k in defaultOptions) {
    if(typeof defaultOptions[k]==='number'&&!Number.isFinite(a[k])) throw Error('nonfinite '+k)
  }
  if(!(a.mass>0 && a.maxSpeed>0 && a.maxSpeed<=CAP && a.response>0 && a.inertialScale>0))
    throw Error('unphysical test configuration')
  const s=initial()
  s.v=[a.xSpeed,a.ySpeed,0]
  s.q=quat(a.startRoll,0,a.startYaw)
  s.w[0]=a.startSpin
  if(a.schedule) a.getRef=guidance(a.schedule).at
  return {s, options:a, cfg:{mass:a.mass,inertia:inertia.map(i=>i*a.inertialScale)},
    roll:a.startRoll, jets:Array(10).fill(0), launched:false, rested:false, touchdown:null, liftTime:null}
}

// These are illustrative lateral commands suggested by the changes of visible
// side in the reference, never a measurement of thrust. Positive asks for +y.
export function lateral(t){
  return 560*(windowAt(t,1.53,1.76)-windowAt(t,1.77,1.97)+.55*windowAt(t,2.00,2.14)
       -.70*windowAt(t,2.69,2.86)+.40*windowAt(t,2.88,2.96,.023)
       -.90*windowAt(t,2.98,3.09,.022)+windowAt(t,3.09,3.29,.024)-.92*windowAt(t,3.29,3.40,.022))
}

function desiredTorque(car,ref){
  const {s,options:a,cfg}=car
  if(!a.feedback)return [ref.diff,0,0]
  const qe=mul([s.q[0],-s.q[1],-s.q[2],-s.q[3]],quat(ref.r,0,0))
  const err=qe.slice(1).map(j=>2*j*Math.sign(qe[0]||1))
  const rate=combine(rot(qe,[ref.w,0,0]),s.w,-1)
  const i=cfg.inertia
  const gy=cross(s.w,i.map((x,k)=>x*s.w[k]))
  return [
    ref.diff+i[0]*(42*clip(ref.r-car.roll,-1,1)+12*rate[0])+gy[0],
    i[1]*(38*err[1]+11*rate[1])+gy[1],
    i[2]*(32*err[2]+10*rate[2])*a.yawGain+gy[2]
  ]
}

function tireFriction(s,c,keys) {
  const force=zero(),torque=zero()
  let j=0
  for (const x of [1.36,-1.36]) for(const y of [.82,-.82]) {
    const n=c.normals[j++]
    if(n===0)continue
    const r=[x,y,-.55],v=combine(inv(s.q,s.v),cross(s.w,r))
    const slip=v[1]-(x>0?.18*(keys.turn||0)*v[0]:0)
    const lateral=-.57*n*Math.tanh(slip/1.4)
    const drag=-(.013+.32*(keys.brake||0))*n*Math.tanh(v[0])
    const fw=rot(s.q,[drag,lateral,0])
    // The road is horizontal. Resolve the tangential pair into body coordinates.
    fw[2]=0
    const f=inv(s.q,fw),m=cross(r,f)
    for(let i=0;i<3;i++){force[i]+=f[i];torque[i]+=m[i]}
  }
  return {force,torque}
}

export function predictor(bundle) {
  if(bundle.selected!=='ridge'||bundle.model.kind!=='ridge'||bundle.ports.length!==10)throw Error('unreviewed load fit')
  const correction=compile(bundle.model),ports=bundle.ports,bank=ports.slice(0,4)
  const command=(i,n)=>speedFor(Math.max(0,n)/ports[i].area)
  function estimate(s,jets,a){
    const u=inv(s.q,combine(s.v,[a.windX,a.windY,0],-1))
    const l=.5*(jets[0]+jets[2]),r=.5*(jets[1]+jets[3])
    const data=[l,r,ideal(l)[2],ideal(r)[2],...u,s.w[0]]
    // Keep the regression in the vicinity of the original velocity/rate range.
    const outside=Math.abs(u[0]-12.35)>3||Math.hypot(u[1],u[2])>10||Math.abs(s.w[0])>6.3
    const weight=a.correction&&!outside?smooth((l+r)/145):0
    const fallback=[-.32*u[0]*Math.abs(u[0]),-1.6*u[1]*Math.abs(u[1]),-2.7*u[2]*Math.abs(u[2]),-8*s.w[0],0,0]
    const cov=weight?correction(data):fallback
    const residual=cov.map((v,j)=>weight*v+(1-weight)*fallback[j])
    const o=evaluate(ports,jets)
    const force=combine(o.force,residual.slice(0,3)),torque=combine(o.torque,residual.slice(3))
    // Optional measured wall correction is a difference in *car* air load.
    // Never add the force exerted on the floor to the vehicle.
    const wall=a.ground?a.ground(s,jets,o):{delta:0,floor:null}
    force[2]+=wall.delta
    return {...o,force,torque,residual,wall,outside,weight}
  }

  function target(car,ref,prior,keys) {
    const {s,options:a}=car
    const t=s.t, manual=a.mode==='manual'
    const stopped=car.rested || ref.phase===7
    const requested=desiredTorque(car,ref)
    const pilot=manual?0:a.steering*lateral(t)
    const sideForce=a.side?clip(pilot+(stopped||manual?0:requested[2]/1.84)+(keys.strafe||0)*1120,-1210,1210):0
    const side=[command(4,-sideForce),command(5,sideForce)]
    const push=a.rear?clip((stopped||manual?0:a.rearSpeed)+100*(keys.forward||0),0,170):0
    const rear=[push,push,push,push]
    const steering=[...side,...rear]
    const aux=evaluate(ports.slice(4),steering)
    let up=ref.collective
    if(a.feedback&&ref.level)up+=1800*(16*(ref.h-(s.p[2]-.55))+7.2*(ref.v-s.v[2]))
    up=Math.max(0,up*a.throttle)
    if(manual)up=0
    if(stopped)up=0
    const roll=(manual||stopped?0:requested[0]-aux.torque[0])+(keys.roll||0)*4600
    const pitch=(manual||stopped?0:requested[1]-aux.torque[1]-a.trim*prior.residual[4])+(keys.pitch||0)*5200
    if(!manual&&!stopped){
      if(ref.level)up=clip(up-prior.residual[2],0,34500)
      if(!ref.level)up=Math.max(up/.965,Math.abs(roll)/.403)
      if(ref.phase===2&&Math.abs(pitch)>0) up=Math.max(up,Math.min(1400,Math.abs(pitch)/.92))
    }
    if(keys.lift)up+=Math.max(0,keys.lift)*(manual||stopped?28800:4400)
    if(keys.brake)up*=1-.65*keys.brake
    const limits=bank.map(p=>p.area*ideal(a.maxSpeed)[2])
    const answer=allocate(Math.max(0,up),roll,pitch,bank,limits)
    const values=answer.f.map((n,i)=>command(i,n)).concat(steering)
    return {values:values.map((v,i)=>clip(v*((i===0||i===2)?a.leftGain:1),0,a.maxSpeed)),limited:answer.limited,requested}
  }

  // In the private offline solver bridge only, replace the entire estimated
  // resultant by the most recent integrated world-space wrench. At the
  // beginning of a step it is rotated once into the body frame, then held
  // constant there through the RK stages. The controller still uses the prior.
  function advance(car,dt,keys={},measured=null,ledger=null){
    const {s,options:a,cfg}=car
    const ref=(a.getRef||plan)(s.t+dt*.5)
    const c=contact(s,cfg)
    const prior=estimate(s,car.jets,a)
    const req=target(car,ref,prior,keys)
    const gain=-Math.expm1(-dt/a.response)
    const jets=car.jets.map((v,j)=>v+gain*(req.values[j]-v))
    const mid=jets.map((v,j)=>.5*(v+car.jets[j]))
    const air=estimate(s,mid,a)
    if(measured!==null){
      air.force=inv(s.q,measured.force)
      air.torque=inv(s.q,measured.torque)
      air.source='integrated'
    }
    const tire=a.drive?tireFriction(s,c,keys):{force:zero(),torque:zero()}
    const loads={force:combine(air.force,tire.force),torque:combine(air.torque,tire.torque)}
    const next=step(s,dt,loads,cfg,ledger)
    const dr=euler(next.q)[0]-euler(s.q)[0]
    const roll=car.roll+dr-TAU*Math.round(dr/TAU)
    const lift=car.liftTime??(Math.min(...c.gap)>.005?s.t:null)
    const landed=car.touchdown??(lift!=null&&s.t>lift+.1&&c.normals.some(n=>n>0)?s.t:null)
    const airWorld=rot(s.q,air.force)
    const newCar={s:next,options:a,cfg,roll,jets,launched:lift!=null,rested:landed!=null,touchdown:landed,liftTime:lift}
    return {car:newCar,air,mid,airWorld,req,tire,ref,c}
  }
  return {advance,estimate,target}
}
