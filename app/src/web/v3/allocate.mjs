const PAIRS = [[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]];

function fixedTotalVertices(S, R, y, c, tf, ty) {
  const out = [];
  for (let k = 0; k < 6; k++) {
    const a = PAIRS[k][0], b = PAIRS[k][1];
    const free = [0,1,2,3].filter(i => i !== a && i !== b);
    const i = free[0], j = free[1];
    for (let mask = 0; mask < 4; mask++) {
      const f = [0,0,0,0];
      f[a] = mask & 1 ? c[a] : 0;
      f[b] = mask & 2 ? c[b] : 0;
      const rs = S - f[a] - f[b];
      const rt = R - y[a]*f[a] - y[b]*f[b];
      const det = y[j] - y[i];
      const consider = (v0, v1) => {
        if (v0 < -tf || v1 < -tf || v0 > c[i]+tf || v1 > c[j]+tf) return;
        f[i] = Math.min(c[i], Math.max(0, v0));
        f[j] = Math.min(c[j], Math.max(0, v1));
        const sf = f[0]+f[1]+f[2]+f[3];
        const sr = y[0]*f[0]+y[1]*f[1]+y[2]*f[2]+y[3]*f[3];
        if (Math.abs(sf-S) <= ts(S,y,c) && Math.abs(sr-R) <= ty) out.push(f.slice());
      };
      if (Math.abs(det) > 1e-12) {
        consider((rs*y[j]-rt)/det, (rt-rs*y[i])/det);
      } else if (Math.abs(y[i]*rs-rt) <= ty) {
        consider(0, rs); consider(rs, 0);
      }
    }
  }
  return out;
}
function ts(S,y,c) {
  let m = Math.abs(S);
  for (let i=0;i<4;i++) m += Math.abs(y[i])*c[i];
  return 1e-12*Math.max(1,m);
}
export function allocate(up, roll, pitch, bank, cap) {
  if (!Number.isFinite(up) || up < 0 || !Number.isFinite(roll) || !Number.isFinite(pitch))
    throw new RangeError('up must be finite and >=0; torques finite');
  if (!Array.isArray(bank) || bank.length !== 4 || !Array.isArray(cap) || cap.length !== 4)
    throw new TypeError('bank and cap must have length four');
  const x = new Array(4), y = new Array(4);
  let cmax = 0, rmin = 0, rmax = 0;
  for (let i=0;i<4;i++) {
    const a = bank[i] && bank[i].arm;
    if (!Array.isArray(a) || a.length !== 3 || !a.every(Number.isFinite))
      throw new TypeError('each arm must be three finite numbers');
    if (!Number.isFinite(cap[i]) || cap[i] <= 0) throw new RangeError('caps must be positive');
    x[i] = a[0]; y[i] = a[1];
    cmax = Math.max(cmax, cap[i]);
    if (y[i] > 0) rmax += y[i]*cap[i]; else rmin += y[i]*cap[i];
  }
  const R = Math.min(rmax, Math.max(rmin, roll));
  const tf = 1e-12*Math.max(1,cmax), ty = 1e-13*Math.max(1,Math.abs(R),rmax-rmin);
  let slo = Infinity, shi = -Infinity;
  for (let k=0;k<4;k++) {
    const free = k, fixed = [0,1,2,3].filter(i => i !== free);
    for (let mask=0;mask<8;mask++) {
      let b = 0;
      for (let q=0;q<3;q++) b += y[fixed[q]]*(mask & (1<<q) ? cap[fixed[q]] : 0);
      const f = [0,0,0,0];
      for (let q=0;q<3;q++) f[fixed[q]] = mask & (1<<q) ? cap[fixed[q]] : 0;
      if (Math.abs(y[free]) > 1e-12) {
        const v = (R-b)/y[free];
        if (v < -tf || v > cap[free]+tf) continue;
        f[free] = Math.min(cap[free],Math.max(0,v));
        const s = f[0]+f[1]+f[2]+f[3];
        slo = Math.min(slo,s); shi = Math.max(shi,s);
      } else if (Math.abs(R-b) <= ty) {
        for (const v of [0,cap[free]]) {
          f[free] = v;
          const s = f[0]+f[1]+f[2]+f[3];
          slo = Math.min(slo,s); shi = Math.max(shi,s);
        }
      }
    }
  }
  const S = Math.min(shi, Math.max(slo, up));
  const vs = fixedTotalVertices(S,R,y,cap,tf,ty);
  if (!vs.length) throw new Error('numerically infeasible allocation');
  let lo = vs[0], hi = vs[0], plo = Infinity, phi = -Infinity;
  const pitchOf = f => -x[0]*f[0]-x[1]*f[1]-x[2]*f[2]-x[3]*f[3];
  for (const f of vs) {
    const p = pitchOf(f);
    if (p < plo) { plo = p; lo = f; }
    if (p > phi) { phi = p; hi = f; }
  }
  const P = Math.min(phi,Math.max(plo,pitch));
  const t = phi-plo > 1e-10 ? (P-plo)/(phi-plo) : 0;
  const f = [0,1,2,3].map(i => Math.min(cap[i],Math.max(0,lo[i]+t*(hi[i]-lo[i]))));
  const sumF = f[0]+f[1]+f[2]+f[3];
  const sumY = y[0]*f[0]+y[1]*f[1]+y[2]*f[2]+y[3]*f[3];
  const sumP = pitchOf(f);
  return { f, delivered: [sumF,sumY,sumP], limited: Math.abs(R-roll)>1e-7 || Math.abs(S-up)>1e-7 || Math.abs(P-pitch)>1e-7 };
}
export function selfTest() {
  const b = [{arm:[.94,.415,0]},{arm:[.94,-.415,0]},{arm:[-.94,.415,0]},{arm:[-.94,-.415,0]}];
  const c = [1000,1000,1000,1000], near = (a,v,e=1e-5) => Math.abs(a-v)<e;
  const ok = (r,cs=c) => r.f.length===4 && r.f.every((v,i)=>v>=0&&v<=cs[i]) && r.delivered.length===3;
  const z = allocate(0,0,0,b,c);
  if (!ok(z) || z.f.some(v=>v!==0) || z.limited!==false || z.delivered.some(v=>v!==0)) throw new Error('zero case');
  const n = allocate(1e-6,1e-9,-1e-9,b,c);
  if (!ok(n) || !near(n.delivered[0],1e-6,1e-12) || !near(n.delivered[1],1e-9,1e-12) || !near(n.delivered[2],-1e-9,1e-12)) throw new Error('near zero');
  const s = allocate(400,0,0,b,c);
  if (!ok(s) || s.limited || !near(s.delivered[0],400) || !near(s.delivered[1],0) || !near(s.delivered[2],0)) throw new Error('symmetric');
  const i = allocate(400,10,20,b,c);
  if (!ok(i) || i.limited || !near(i.delivered[0],400,1e-4) || !near(i.delivered[1],10,1e-4) || !near(i.delivered[2],20,1e-4)) throw new Error('interior');
  const ab = [{arm:[.94*1.01,.415*.99,0]},{arm:[.94*.99,-.415*1.01,0]},{arm:[-.94*1.02,.415*1.01,0]},{arm:[-.94*.99,-.415*.98,0]}];
  const ac = [970,1020,985,1030], af = [200,250,180,220];
  const au = af.reduce((p,v)=>p+v,0), ar = af.reduce((p,v,k)=>p+ab[k].arm[1]*v,0), ap = af.reduce((p,v,k)=>p-ab[k].arm[0]*v,0);
  const a = allocate(au,ar,ap,ab,ac);
  if (!ok(a,ac) || a.limited || !near(a.delivered[0],au,1e-6) || !near(a.delivered[1],ar,1e-6) || !near(a.delivered[2],ap,1e-6)) throw new Error('asymmetric');
  const r = allocate(100,1e6,0,b,c), rmax = .415*2000;
  if (!ok(r) || !near(r.delivered[1],rmax,1e-5) || near(r.delivered[0],100,1) || r.limited!==true) throw new Error('roll must beat up');
  const full = allocate(4000,0,0,b,c);
  if (!ok(full) || full.limited!==false || full.f.some((v,k)=>v!==c[k]) || full.delivered[0]!==4000) throw new Error('cap');
  const badArgs = [[-1,0,0,b,c],[0,NaN,0,b,c],[0,0,Infinity,b,c],[0,0,0,null,c],[0,0,0,b.slice(0,3),c],[0,0,0,[{arm:[0,0]},...b.slice(1)],c],[0,0,0,b,[1,0,1,1]],[0,0,0,b,[1,NaN,1,1]],[0,0,0,b,c.slice(0,3)]];
  for (const args of badArgs) {
    let threw = false;
    try { allocate(...args); } catch (e) { threw = true; }
    if (!threw) throw new Error('invalid input accepted');
  }
  return true;
}
