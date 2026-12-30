// The cabin path uses Track D's reviewed ground-frame camera points.
// Vehicle-local +X forward, +Y driver side, +Z up. No extra flight samples.
import * as T from '@local/web/node_modules/three/build/three.module.js'
const V=([x,y,z])=>new T.Vector3(x,y,z-.55)
const views={
 Studio:[[4.85,5.08,2.24],[.16,0,.62],31],
 Hero:[[5.1,6.9,1.34],[.155,0,.62],24],
 Reveal:[[3.08,7.55,1.49],[.09,0,.869],25],
 Detail:[[-.175,.677,.947],[.45,.21,.657],66],
 Profile:[[0,9,1.15],[0,0,.76],23],
 Rear:[[-6.3,-2.21,1.47],[-.32,0,.78],34],
 Entry:[[-.69,2.09,1.45],[.18,0,.59],56],
 Salon:[[.217,-.565,.877],[-.315,.145,.665],75],
 Cockpit:[[-.222,.045,.92],[.52,.11,.606],84],
 Driver:[[-.198,.39,.915],[.68,.236,.636],78],
 Console:[[-.16,.157,.894],[.49,.08,.62],77],
 Passenger:[[.032,-.65,.926],[-.109,.27,.65],91],
 Roof:[[.095,.05,.634],[-.105,.025,1.17],94],
 Footwell:[[-.045,.383,.494],[.748,.406,.316],58],
 Front:[[5.52,-3.58,1.68],[.38,0,.68],33]
}
export {views}
const travel=[views.Entry,[[-.303,1.61,1.12],[.19,.21,.608],61],
 [[-.118,1.11,.873],[.268,.193,.635],69],
 [[-.103,.686,.803],[.36,.207,.676],79],views.Driver,views.Console,
 [[-.092,.094,.851],[.253,-.446,.621],79],
 [[.037,.081,.829],[-.23,-.423,.637],76],
 [[.075,.048,.852],[-.285,-.433,.688],73],
 [[-.043,.031,.884],[.187,-.49,.618],81],
 [[-.122,-.042,.872],[.501,-.058,.697],76],views.Driver]
const paths=[0,1].map(i=>new T.CatmullRomCurve3(travel.map(v=>V(v[i]))))

const unit=x=>Math.min(1,Math.max(0,x))
const smooth=x=>{x=unit(x);return x*x*(3-2*x)}
const mix=T.MathUtils.lerp
function circle(a,b,t){
  const r=mix(Math.hypot(a.x,a.y),Math.hypot(b.x,b.y),t)
  const theta=mix(Math.atan2(a.y,a.x),Math.atan2(b.y,b.x),t)
  return new T.Vector3(r*Math.cos(theta),r*Math.sin(theta),mix(a.z,b.z,t))
}
const arrival=[[6.9,3.1,1.81],[.10,0,.91],32]
const ended=[[5.9,4.05,1.74],[.18,-.08,.89],32]
const hardware=[[-4.65,5.55,2.85],[0,0,.56],33]

export function stageCamera(camera,pose,show){
  const framing=Math.min(1,camera.aspect/1.22)
  const cockpit=T.MathUtils.clamp(.51+camera.aspect*.48,.72,1)
  const place=(p,target,fov,zoom)=>{
    const world=v=>v.applyQuaternion(pose.quaternion).add(pose.position)
    camera.near=.024
    camera.zoom=zoom
    camera.fov=fov
    camera.position.copy(world(p))
    camera.lookAt(world(target))
    camera.updateProjectionMatrix()
  }
  const travelBetween=(from,to,t,zoom=framing)=>{
    const x=circle(V(from[0]),V(to[0]),t)
    const y=V(from[1]).lerp(V(to[1]),t)
    place(x,y,mix(from[2],to[2],t),zoom)
  }
  if(show.mode==='tour'){
    if(show.intro<1){
      const t=smooth(show.intro)
      travelBetween(ended,views.Entry,t,mix(framing,cockpit,smooth(t)))
    }else{
      const m=smooth(show.tour),n=m*(travel.length-1),k=Math.min(travel.length-2,Math.floor(n))
      place(paths[0].getPoint(m), paths[1].getPoint(m),mix(travel[k][2],travel[k+1][2],n-k),cockpit)
    }
  }else if(show.mode==='equipment'){
    travelBetween(ended,hardware,smooth(show.cut))
  }else travelBetween(arrival,ended,show.door)
}
