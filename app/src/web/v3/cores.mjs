import * as T from '@local/web/node_modules/three/build/three.module.js';
import {PORTS} from '@local/web/v3/hardware.mjs';

const N=10,R=6,U=32,S=3,V=N*R*(U+1)*S;
// Thin illustrative filaments. Actual local speed controls length. No CFD vectors here.
function c(v,i,k){return v[i]!==undefined?v[i]:v[k];}
function rot(q,x,y,z,o){
  const w=q[0],qx=q[1],qy=q[2],qz=q[3];
  const tx=2*(qy*z-qz*y),ty=2*(qz*x-qx*z),tz=2*(qx*y-qy*x);
  o[0]=x+w*tx+qy*tz-qz*ty;o[1]=y+w*ty+qz*tx-qx*tz;o[2]=z+w*tz+qx*ty-qy*tx;
}
export function createCores(scene){
  const root=new T.Group(),pos=new Float32Array(V*3),al=new Float32Array(V),uu=new Float32Array(V);
  const idx=[];let v=0;
  for(let n=0;n<N;n++)for(let r=0;r<R;r++){
    const base=v;
    for(let i=0;i<=U;i++)for(let s=0;s<S;s++,v++)uu[v]=i/U;
    for(let i=0;i<U;i++)for(let s=0;s<S;s++){
      const a=base+i*S+s,b=base+i*S+(s+1)%S,d=a+S,e=b+S;
      idx.push(a,d,b,b,d,e);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('aU',new T.BufferAttribute(uu,1));
  g.setAttribute('aAlpha',new T.BufferAttribute(al,1).setUsage(T.DynamicDrawUsage));
  g.setIndex(idx);
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
    vertexShader:`attribute float aU;attribute float aAlpha;varying float u;varying float a;void main(){u=aU;a=aAlpha;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying float u;varying float a;void main(){float f=pow(max(0.,1.-u),1.35);vec3 c=mix(vec3(.32,.74,1.),vec3(.92,.97,1.),.35+.65*f);gl_FragColor=vec4(c,a*f);}`});
  const mesh=new T.Mesh(g,m);mesh.frustumCulled=false;root.add(mesh);scene.add(root);
  const path=new Float32Array((U+1)*3),q0=[0,0,0],q1=[0,0,0],E=[0,0,0],D=[0,0,0];
  const w1=[0,0,0],w2=[0,0,0],tang=[0,0,0],norm=[0,0,0],bin=[0,0,0];
  let disposed=false;
  function update(s){
    if(disposed)return;
    const t=c(s,'t',0)||0,p=s.p,v=s.v||[0,0,0],jets=s.jets||[];
    for(let n=0;n<N;n++){
      const pt=PORTS[n],px=c(pt.p,0,'x'),py=c(pt.p,1,'y'),pz=c(pt.p,2,'z');
      rot(s.q,px,py,pz,q0);E[0]=c(p,0,'x')+q0[0];E[1]=c(p,1,'y')+q0[1];E[2]=c(p,2,'z')+q0[2];
      rot(s.q,c(pt.n,0,'x'),c(pt.n,1,'y'),c(pt.n,2,'z'),q0);
      let nl=Math.hypot(q0[0],q0[1],q0[2])||1;D[0]=q0[0]/nl;D[1]=q0[1]/nl;D[2]=q0[2]/nl;
      const jet=jets[n]||0,active=jet>1,strength=active?Math.min(1,(jet-1)/14):0,L=active?1.2*jet/58:0;
      let a=D[0],b=D[1],zref=Math.abs(D[2])<.9?1:0;
      if(zref){w1[0]=D[1];w1[1]=-D[0];w1[2]=0;}else{w1[0]=0;w1[1]=D[2];w1[2]=-D[1];}
      nl=Math.hypot(w1[0],w1[1],w1[2])||1;w1[0]/=nl;w1[1]/=nl;w1[2]/=nl;
      w2[0]=D[1]*w1[2]-D[2]*w1[1];w2[1]=D[2]*w1[0]-D[0]*w1[2];w2[2]=D[0]*w1[1]-D[1]*w1[0];
      let hit=1e9;
      if(D[2]<-.001&&E[2]>.015)hit=(E[2]-.015)/(-D[2]);
      const baseAng=Math.atan2(D[1]+.00001,D[0]+.00001);
      const normalPart=Math.pow(Math.abs(D[2]),4);
      const driftC=.35/(30+.2*jet);
      for(let r=0;r<R;r++){
        const ph=n*2.17+r*1.93,fanA=(1-normalPart)*(baseAng+(r-(R-1)/2)*.19)+normalPart*(n*.49+r*2*Math.PI/R)+.15*Math.sin(t*.7+ph),fx=Math.cos(fanA),fy=Math.sin(fanA);
        const spread=.025+.012*r,rr=.55+.45*((n*7+r*3)%11)/10;
        for(let i=0;i<=U;i++){
          const u=i/U,x=u*L,env=Math.pow(u,.72)*Math.min(1,Math.max(0,(hit-x)/.45)),o3=i*3;
          if(x<=hit){
            const amp=L*.045*env, w=.75*x+L*.0;
            path[o3]=E[0]+D[0]*x+(w1[0]*Math.sin(5.2*x-t*9+ph)+w2[0]*Math.sin(8.7*x+t*6.3+ph*1.7))*amp+(w1[0]*Math.cos(ph)+w2[0]*Math.sin(ph))*spread*env;
            path[o3+1]=E[1]+D[1]*x+(w1[1]*Math.sin(5.2*x-t*9+ph)+w2[1]*Math.sin(8.7*x+t*6.3+ph*1.7))*amp+(w1[1]*Math.cos(ph)+w2[1]*Math.sin(ph))*spread*env;
            path[o3+2]=E[2]+D[2]*x+(w1[2]*Math.sin(5.2*x-t*9+ph)+w2[2]*Math.sin(8.7*x+t*6.3+ph*1.7))*amp+(w1[2]*Math.cos(ph)+w2[2]*Math.sin(ph))*spread*env;
          }else{
            const h=[E[0]+D[0]*hit,E[1]+D[1]*hit,.015],d=x-hit;
            const swirl=Math.sin(2.35*d-t*4.1+ph)*.041*Math.min(d,2);
            path[o3]=h[0]+fx*d+(r-2.5)*.018*Math.min(d,2)+fy*swirl;
            path[o3+1]=h[1]+fy*d+(r-2.5)*.018*Math.min(d,2)-fx*swirl;
            path[o3+2]=.015+(.027*Math.min(1,d)) * (1+.72*Math.sin(2.35*d-t*5+ph))*(.4+.6*strength);
          }
          const term=Math.max(0,x-.65*L);
          path[o3]-=c(v,0,'x')*driftC*term;path[o3+1]-=c(v,1,'y')*driftC*term;path[o3+2]-=c(v,2,'z')*driftC*term*.25;
          if(path[o3+2]<.015)path[o3+2]=.015;
        }
        const alpha=active?strength*rr*.52:0;
        for(let i=0;i<=U;i++){
          const i0=Math.max(0,i-1)*3,i1=Math.min(U,i+1)*3;
          tang[0]=path[i1]-path[i0];tang[1]=path[i1+1]-path[i0+1];tang[2]=path[i1+2]-path[i0+2];
          nl=Math.hypot(tang[0],tang[1],tang[2])||1;tang[0]/=nl;tang[1]/=nl;tang[2]/=nl;
          
          if(Math.abs(tang[2])<.9){norm[0]=-tang[1];norm[1]=tang[0];norm[2]=0;}else{norm[0]=0;norm[1]=tang[2];norm[2]=-tang[1];}
          nl=Math.hypot(norm[0],norm[1],norm[2])||1;norm[0]/=nl;norm[1]/=nl;norm[2]/=nl;
          bin[0]=tang[1]*norm[2]-tang[2]*norm[1];bin[1]=tang[2]*norm[0]-tang[0]*norm[2];bin[2]=tang[0]*norm[1]-tang[1]*norm[0];
          const u=i/U,rad=Math.min(.016,(pt.r||.1)*.12)*(.45+1.4*u)*(.35+.65*strength),p3=(i*S)*3,o3=i*3;
          for(let s=0;s<S;s++){
            const k=(vIndex(n,r,i,s))*3,cs=Math.cos(s*6.283185/S),sn=Math.sin(s*6.283185/S);
            let zz=path[o3+2]+(norm[2]*cs+bin[2]*sn)*rad;if(zz<.015)zz=.015;
            pos[k]=path[o3]+(norm[0]*cs+bin[0]*sn)*rad;pos[k+1]=path[o3+1]+(norm[1]*cs+bin[1]*sn)*rad;pos[k+2]=zz;al[vIndex(n,r,i,s)]=alpha*(1-.79*Math.min(1,Math.max(0,(u*L-hit)/1.2)));
          }
        }
      }
    }
    g.attributes.position.needsUpdate=true;g.attributes.aAlpha.needsUpdate=true;
  }
  function vIndex(n,r,i,s){return (((n*R+r)*(U+1))+i)*S+s;}
  function dispose(){if(disposed)return;disposed=true;scene.remove(root);g.dispose();m.dispose();}
  return {root,update,dispose};
}
export function selfTest(){
  const scene=new T.Scene(),cores=createCores(scene),geo=cores.root.children[0].geometry;
  const pos=geo.attributes.position.array,al=geo.attributes.aAlpha.array;
  const read=(o,i)=>Array.isArray(o)?o[i]:o[['x','y','z'][i]];
  const assert=(ok,msg)=>{if(!ok)throw new Error('selfTest: '+msg);};
  const valid=()=>{
    for(let i=0;i<pos.length;i+=3){
      assert(Number.isFinite(pos[i])&&Number.isFinite(pos[i+1])&&Number.isFinite(pos[i+2]),'non-finite position');
      assert(pos[i+2]>=.015-1e-5,'position below floor');
    }
  };
  try{
    assert(PORTS[0].p[0]===.94&&PORTS[0].r===.133,'unexpected PORTS[0]');
    cores.update({t:-3.5,p:{x:-1.2,y:-2.3,z:.5},v:[-2,3,-1],q:[0,1,0,0],jets:Array(10).fill(20)});
    valid();
    let maxZ=-Infinity,maxA=0;
    for(let i=2;i<pos.length;i+=3)maxZ=Math.max(maxZ,pos[i]);
    for(const a of al)maxA=Math.max(maxA,a);
    assert(maxZ>.5+.455+.15,'inverted q did not produce upward plume');
    assert(maxA>0,'active upward plume has zero alpha');

    cores.update({t:1.25,p:[.2,-.3,.55],v:[0,0,0],q:[0,0,0,1],jets:Array(10).fill(40)});
    valid();maxA=0;let minZ=Infinity;
    for(const a of al)maxA=Math.max(maxA,a);
    for(let i=2;i<pos.length;i+=3)minZ=Math.min(minZ,pos[i]);
    assert(maxA>.1&&minZ<.06,'floor fan did not reach floor with alpha');

    cores.update({t:2,p:[0,0,.5],v:[0,0,0],q:[0,0,0,1],jets:[]});
    assert(al.every(a=>a===0),'idle emitted alpha');
    cores.update({t:2,p:[0,0,.5],v:[0,0,0],q:[0,0,0,1],jets:Array(10).fill(-40)});
    assert(al.every(a=>a===0),'negative jet emitted alpha');

    cores.update({t:-9,p:{x:-3,y:-4,z:.8},v:[4,-5,2],q:[0,1,0,0],jets:Array(10).fill(35)});
    valid();assert(al.some(a=>a>0),'adverse-sign state suppressed active jet');

    const other=createCores(scene);
    try{
      other.update({t:1,p:[0,0,.5],q:[0,0,0,1],jets:Array(10).fill(30)});
      const before=other.root.children[0].geometry.attributes.position.array.slice();
      other.dispose();other.dispose();
      assert(!scene.children.includes(other.root),'disposed root still in scene');
      other.update({t:99,p:[9,9,9],q:[0,1,0,0],jets:Array(10).fill(99)});
      assert(before.every((x,i)=>x===other.root.children[0].geometry.attributes.position.array[i]),'update after dispose mutated geometry');
    }finally{other.dispose();}
    return true;
  }finally{cores.dispose();}
}
