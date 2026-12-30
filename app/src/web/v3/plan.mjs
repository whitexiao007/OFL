// Guidance only. The integrated state is never overwritten with these set points.
const g = 9.81, M = 1800, I = 767.775, TAU = 2 * Math.PI;
const ORIGINAL = [1.209165062190334, 0.6468980303756715, 0.7163996000833476,
  0.6468980303756715, 1.1892970558105895];
// Twelve-point Gauss-Legendre quadrature; nodes are mathematical, not simulated.
const X = [], W = [];
for (let i = 0; i < 6; i++) {
  let z = Math.cos(Math.PI * (i + 0.75) / 12), pp = 0;
  for (let k = 0; k < 20; k++) {
    let p1 = 1, p2 = 0;
    for (let n = 1; n <= 12; n++) {
      const p3 = p2; p2 = p1;
      p1 = ((2 * n - 1) * z * p2 - (n - 1) * p3) / n;
    }
    pp = 12 * (z * p1 - p2) / (z * z - 1);
    const dz = p1 / pp; z -= dz;
    if (Math.abs(dz) < 1e-15) break;
  }
  let p1 = 1, p2 = 0;
  for (let n = 1; n <= 12; n++) {
    const p3 = p2; p2 = p1;
    p1 = ((2 * n - 1) * z * p2 - (n - 1) * p3) / n;
  }
  pp = 12 * (z * p1 - p2) / (z * z - 1);
  const w = 2 / ((1 - z * z) * pp * pp), a = (z + 1) / 2;
  X.unshift(a, (1 - z) / 2); W.unshift(w / 2, w / 2);
}

// Phase lengths come from independent shooting on an idealized roll. No pose actuators.
export function guidance({durations=ORIGINAL,full=26700,single=13350,moment=5470}={}) {
const D=durations
if (!Array.isArray(D)||D.length!==5||!D.every(h=>Number.isFinite(h)&&h>0)||
    ![full,single,moment].every(x=>Number.isFinite(x)&&x>0))throw Error('invalid schedule')
const F = [full, single, 0, single, full]
const AR = [0,-moment/I,0,moment/I,0]
const END = [], START = [];
let sum = 0;
for (const d of D) { START.push(sum); sum += d; END.push(sum); }
const TOTAL = sum, LAND_T = 4.72, DESCENT = 0.84, SHUT_T = 5.56;

function phaseState(p, tau, b) {
  const w0 = b.w, r0 = b.r, a = AR[p], f = F[p] / M;
  const acc = s => f * Math.cos(r0 + w0 * s + 0.5 * a * s * s) - g;
  let dv = 0, dh = 0;
  for (let j = 0; j < 12; j++) {
    const s = tau * X[j];
    dv += W[j] * tau * acc(s);
    dh += W[j] * tau * (tau - s) * acc(s);
  }
  const r = r0 + w0 * tau + 0.5 * a * tau * tau, w = w0 + a * tau;
  return { h: b.h + b.v * tau + dh, v: b.v + dv, r, w,
    az: f * Math.cos(r) - g, ar: a };
}

const B = [{ h: 0, v: 0, r: 0, w: 0 }];
for (let p = 0; p < 5; p++) B.push(phaseState(p, D[p], B[p]));

const result = (h, v, r, w, az, ar, phase, level, collective) => ({
  h, v, r, w, az, ar, phase, level, collective, diff: I * ar
});

function at(t) {
  if (!Number.isFinite(t)) throw new TypeError('t must be a finite real number');
  if (t < 0) return result(0, 0, 0, 0, 0, 0, -1, false, 0);
  if (t < TOTAL) {
    let p = 0; while (p < 4 && t >= END[p]) p++;
    const s = phaseState(p, t - START[p], B[p]);
    return result(s.h, s.v, s.r, s.w, s.az, s.ar, p, p === 0 || p === 4, F[p]);
  }
  if (t < LAND_T) return result(0.22, 0, -TAU, 0, 0, 0, 5, true, M * g);
  if (t < SHUT_T) {
    const q = (t - LAND_T) / DESCENT, u = q * q, q3 = u * q;
    const f1 = 30 * u - 60 * q3 + 30 * u * u;
    const f2 = 60 * q - 180 * u + 120 * q3;
    const h = 0.22 * (1 - 10 * q3 + 15 * u * u - 6 * q3 * u);
    const v = -0.22 * f1 / DESCENT;
    const az = -0.22 * f2 / (DESCENT * DESCENT);
    return result(h, v, -TAU, 0, az, 0, 6, true, M * (g + az));
  }
  return result(0, 0, -TAU, 0, 0, 0, 7, false, 0);
}

return {at,starts:START,ends:END}
}
const {at:plan,starts:START,ends:END}=guidance()
const TOTAL=END.at(-1), LAND_T=4.72, SHUT_T=5.56
export {plan}
export function selfTest() {
  const fail = m => { throw new Error('selfTest: ' + m); };
  const near = (a, b, e, m) => { if (Math.abs(a - b) > e) fail(m); };
  const cuts = [...END, LAND_T, SHUT_T];
  for (const c of cuts) {
    const a = plan(c - 1e-8), b = plan(c + 1e-8);
    for (const k of ['h', 'v', 'r', 'w']) near(a[k], b[k], 1e-5, 'continuity ' + k);
  }
  if (!(plan(0.3).az > 0 && plan(1.5).diff < 0 && plan(3).diff > 0)) fail('signs');
  for (const p of [0, 4, 5, 6]) if (!plan(p === 5 ? 4.5 : p === 6 ? 4.8 : START[p] + 0.1).level) fail('level');
  if (plan(1.5).level||plan(2.9).level||plan(2).level || plan(4.72).level === false) fail('level flags');
  let apex = -Infinity;
  for (let i = 0; i <= 2000; i++) apex = Math.max(apex, plan(TOTAL * i / 2000).h);
  if (!(apex > 7.2 && apex < 8.0)) fail('apex ' + apex);
  const td = LAND_T + 0.31, e = 1e-5, d = plan(td);
  near((plan(td + e).h - plan(td - e).h) / (2 * e), d.v, 1e-6, 'descent v');
  near((plan(td + e).v - plan(td - e).v) / (2 * e), d.az, 1e-5, 'descent az');
  const hold = plan(4.6), rec = plan(4.719999);
  if (hold.phase !== 5 || hold.h !== 0.22 || rec.h !== 0.22) fail('reference recovery');
  const snap = JSON.stringify(plan(2)), saved = plan(2);
  saved.h += 1;
  plan(100);
  if (snap !== JSON.stringify(plan(2))) fail('reference mutation');
  for (const x of [NaN, Infinity, -Infinity, undefined, '1']) {
    let threw = false; try { plan(x); } catch (_) { threw = true; }
    if (!threw) fail('nonfinite rejection');
  }
  const ground = plan(-1); if (ground.phase !== -1 || ground.h !== 0 || ground.r !== 0) fail('ground');
  return 'ok';
}
