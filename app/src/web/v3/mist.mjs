// Optical illustration only. Speeds drive the emitters. Drag, lifetimes, scattering and spread are visual parameters.
import * as T from '@local/web/node_modules/three/build/three.module.js';
import {PORTS} from '@local/web/v3/hardware.mjs';

const VS=`
attribute float aSize,aAlpha,aSeed,aHit;uniform float uScale;
varying float vA,vS,vH,vD;
void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vD=max(.5,-mv.z);vA=aAlpha;vS=aSeed;vH=aHit;
gl_PointSize=clamp(aSize*uScale/vD,2.,190.);gl_Position=projectionMatrix*mv;}`;
const FS=`
precision highp float;varying float vA,vS,vH,vD;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7))+vS*17.13)*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.)),f.x),f.y);}
void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;
float f=.58*n(q*3.1+vS)+.30*n(q*7.7-vS*2.)+.12*n(q*16.3+vS*5.);
float edge=1.-smoothstep(.12,1.,r+(f-.5)*.62),billow=smoothstep(.12,.85,f);
float lit=.48+.38*max(0.,dot(normalize(vec3(q*.7,1.)),normalize(vec3(-.4,.6,.9))));
vec3 col=mix(vec3(.20,.43,.78),vec3(.88,.96,1.),clamp(lit*.65+billow*.55+vH*.1,0.,1.));
float fog=exp(-max(vD-18.,0.)*.012),a=vA*edge*(.52+.65*billow)*fog;if(a<.002)discard;
gl_FragColor=vec4(col,a);}`;

export function createMist(scene,count=6200){
 if(!Number.isFinite(count)||count<1)throw new TypeError('invalid count');
 const cap=Math.min(20000,Math.floor(count)),seed0=0x6d2b79f5;let rng=seed0;
 const rnd=()=>{rng|=0;rng=rng+0x6D2B79F5|0;let t=Math.imul(rng^rng>>>15,1|rng);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
 const pos=new Float32Array(cap*3),vel=new Float32Array(cap*3),age=new Float32Array(cap),life=new Float32Array(cap),
 size=new Float32Array(cap),alpha=new Float32Array(cap),baseA=new Float32Array(cap),sd=new Float32Array(cap),hit=new Float32Array(cap),acc=new Float64Array(10);
 let alive=0,clock=0,repl=0,vAx=0,vAy=0,vAz=0,hCur=0;
 const geo=new T.BufferGeometry(),pa=new T.BufferAttribute(pos,3),sa=new T.BufferAttribute(size,1),aa=new T.BufferAttribute(alpha,1),da=new T.BufferAttribute(sd,1),ha=new T.BufferAttribute(hit,1);
 for(const [k,a] of [['position',pa],['aSize',sa],['aAlpha',aa],['aSeed',da],['aHit',ha]]){a.setUsage(T.DynamicDrawUsage);geo.setAttribute(k,a);}
 geo.setDrawRange(0,0);
 const mat=new T.ShaderMaterial({vertexShader:VS,fragmentShader:FS,uniforms:{uScale:{value:720}},transparent:true,depthTest:true,depthWrite:false,blending:T.NormalBlending});
 const root=new T.Points(geo,mat);root.frustumCulled=false;root.renderOrder=5;if(scene)scene.add(root);
 const rot=(v,q)=>{const w=q[0],x=q[1],y=q[2],z=q[3],vx=v[0],vy=v[1],vz=v[2],tx=2*(y*vz-z*vy),ty=2*(z*vx-x*vz),tz=2*(x*vy-y*vx);
  return[vx+w*tx+y*tz-z*ty,vy+w*ty+z*tx-x*tz,vz+w*tz+x*ty-y*tx];};
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 function valid(a,n){if(!Array.isArray(a)||a.length!==n||!a.every(Number.isFinite))throw new TypeError('malformed pose');}
 function spawn(sp,P,N,b1,b2,radius){
  let i;if(alive<cap)i=alive++;else i=repl++%cap;
  const a=rnd()*6.2831853,rad=Math.sqrt(rnd())*.85*radius;
  const px=Math.cos(a)*rad,py=Math.sin(a)*rad,j=i*3;
  pos[j]=P[0]+N[0]*.012+b1[0]*px+b2[0]*py;pos[j+1]=P[1]+N[1]*.012+b1[1]*px+b2[1]*py;pos[j+2]=Math.max(0,P[2]+N[2]*.012+b1[2]*px+b2[2]*py);
  const cone=(.055+rnd()*.11)*sp,j1=(rnd()-.5)*cone,j2=(rnd()-.5)*cone;
  vel[j]=N[0]*sp+b1[0]*j1+b2[0]*j2+vAx;vel[j+1]=N[1]*sp+b1[1]*j1+b2[1]*j2+vAy;vel[j+2]=N[2]*sp+b1[2]*j1+b2[2]*j2+vAz;
  age[i]=-rnd()*hCur;life[i]=.88+rnd()*.34;size[i]=.16+rnd()*.28;sd[i]=rnd()*100;hit[i]=0;
  baseA[i]=(.12+rnd()*.14)*(.55+.45*Math.min(sp/140,1));alpha[i]=0;
 }
 function update(pose,dt){
  if(!pose||typeof pose!=='object')throw new TypeError('malformed pose');
  valid(pose.p,3);valid(pose.v,3);valid(pose.w,3);valid(pose.q,4);
  if(!Array.isArray(pose.jets)||pose.jets.length!==10||!pose.jets.every(x=>Number.isFinite(x)&&x>=0)||!Number.isFinite(dt)||dt<0||dt>0.5)throw new TypeError('malformed input');
  const q=pose.q.slice(),ql=Math.hypot(q[0],q[1],q[2],q[3]);if(ql<1e-9)throw new TypeError('zero quaternion');for(let i=0;i<4;i++)q[i]/=ql;
  if(dt===0){sync();return;}
  const steps=Math.max(1,Math.ceil(dt/.0333)),h=dt/steps;hCur=h;
  for(let s=0;s<steps;s++){
   clock+=h;const wW=rot(pose.w,q);
   for(let k=0;k<10;k++){
    const jet=Math.min(pose.jets[k],309),rate=jet>.5?(4+jet*.38)*Math.pow(cap/6200,.35):0;acc[k]+=rate*h;
    const N0=rot(PORTS[k].n,q),nl=Math.hypot(N0[0],N0[1],N0[2])||1,N=N0.map(x=>x/nl),r=rot(PORTS[k].p,q);
    const P=[pose.p[0]+r[0],pose.p[1]+r[1],pose.p[2]+r[2]],ref=Math.abs(N[2])>.9?[1,0,0]:[0,0,1],tangent=cross(N,ref),bl=Math.hypot(...tangent);const b1=tangent.map(x=>x/bl);const b2=cross(N,b1);
    const svx=pose.v[0],svy=pose.v[1],svz=pose.v[2];
    vAx=svx+wW[1]*r[2]-wW[2]*r[1];vAy=svy+wW[2]*r[0]-wW[0]*r[2];vAz=svz+wW[0]*r[1]-wW[1]*r[0];
    while(acc[k]>=1){acc[k]-=1;spawn(jet,P,N,b1,b2,PORTS[k].r);}vAx=svx;vAy=svy;vAz=svz;
   }
   for(let i=0;i<alive;i++){
    age[i]+=h;const elapsed=Math.min(h,age[i]);if(age[i]>=life[i]){kill(i--);continue;}const j=i*3,x=pos[j],y=pos[j+1],oz=pos[j+2],k=hit[i]?4.2:32,E=Math.exp(-k*elapsed),f=(1-E)/k;
    const tx=Math.sin(y*1.7+clock*2.1+sd[i])*1.4,ty=Math.cos(x*1.4-clock*1.7+sd[i])*1.4;
    pos[j]+=vel[j]*f;pos[j+1]+=vel[j+1]*f;pos[j+2]+=vel[j+2]*f;
    vel[j]=vel[j]*E+tx*h;vel[j+1]=vel[j+1]*E+ty*h;vel[j+2]=vel[j+2]*E+(hit[i]?.28:.03)*(1-E)/k;
    size[i]+=(hit[i]?.48:.62)*h;
    if(pos[j+2]<0||(oz>=0&&pos[j+2]<=0)){if(!hit[i]){const a=rnd()*6.283,sp=4+rnd()*7+Math.hypot(vel[j],vel[j+1])*.2;
     vel[j]=vel[j]*.2+Math.cos(a)*sp;vel[j+1]=vel[j+1]*.2+Math.sin(a)*sp;vel[j+2]=.7+rnd()*2.7;life[i]=Math.max(life[i],age[i]+1.8);hit[i]=1;}pos[j+2]=0;}
   }
  }sync();
 }
 function kill(i){const l=--alive;if(i!==l){const a=i*3,b=l*3;for(let k=0;k<3;k++){pos[a+k]=pos[b+k];vel[a+k]=vel[b+k];}age[i]=age[l];life[i]=life[l];size[i]=size[l];baseA[i]=baseA[l];sd[i]=sd[l];hit[i]=hit[l];}}
 function sync(){for(let i=0;i<alive;i++){const t=age[i]/life[i],inn=Math.min(1,age[i]/.018+.35),u=1-Math.max(0,(t-.55)/.45);alpha[i]=baseA[i]*Math.min(1,inn*inn*(3-2*inn))*Math.max(0,u*u*(3-2*u));}
  geo.setDrawRange(0,alive);for(const a of [pa,sa,aa,da,ha])a.needsUpdate=true;}
 function stats(){let mn=Infinity,mx=-Infinity,imp=0;for(let i=0;i<alive;i++){mn=Math.min(mn,pos[i*3+2]);mx=Math.max(mx,pos[i*3+2]);if(hit[i])imp++;}return{alive,impacted:imp,minZ:alive?mn:0,maxZ:alive?mx:0};}
 function clear(){alive=0;clock=0;repl=0;rng=seed0;acc.fill(0);alpha.fill(0);geo.setDrawRange(0,0);sync();}
 function dispose(){root.parent?.remove(root);geo.dispose();mat.dispose();}
 clear();return{root,update,clear,dispose,stats};
}

export function selfTest(){
 const scene=new T.Scene(),pose=(z,j,q=[1,0,0,0])=>({p:[0,0,z],v:[0,0,0],q,w:[0,0,0],jets:j}),zeros=Array(10).fill(0),m=createMist(scene,137),all=Array(10).fill(309);
 for(let i=0;i<120;i++)m.update(pose(5,all),1/60);if(m.stats().alive>137||m.stats().alive===0)throw Error('cap');
 m.clear();const side=zeros.slice();for(let k=4;k<10;k++)side[k]=170;for(let i=0;i<60;i++)m.update(pose(24,side),1/60);if(m.stats().minZ<=0)throw Error('airborne');
 m.clear();const bot=zeros.slice();for(let k=0;k<4;k++)bot[k]=280;for(let i=0;i<90;i++)m.update(pose(.8,bot),.0333);let s=m.stats();if(s.impacted<1||s.minZ<-1e-5)throw Error('floor');
 m.clear();for(let i=0;i<40;i++)m.update(pose(3,bot, [0,1,0,0]),1/60);s=m.stats();if(s.maxZ<4||s.impacted)throw Error('inverted');
 m.update(pose(5,zeros),1/60);const a0=m.stats().alive;m.update(pose(5,zeros),1/60);if(m.stats().alive<a0*.8)throw Error('persistence');
 for(let i=0;i<450;i++)m.update(pose(5,zeros),.0333);if(m.stats().alive>=a0*.2)throw Error('decay');
 const run=()=>{m.clear();const j=Array(10).fill(120);for(let i=0;i<70;i++)m.update(pose(2.5,j),.017);return JSON.stringify([m.stats(),Array.from(m.root.geometry.attributes.position.array.slice(0,60))]);};
 if(run()!==run())throw Error('repeat');let bad=0;for(const p of [null,{...pose(2,zeros),q:[0,0,0,0]},{...pose(2,zeros),jets:[1,2]}]){try{m.update(p,.016);}catch{bad++;}}
 try{m.update(pose(2,zeros),NaN);}catch{bad++;}if(bad!==4)throw Error('validation');m.dispose();return{ok:true};
}
