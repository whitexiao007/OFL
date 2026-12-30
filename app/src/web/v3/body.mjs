const DEF = { mass: 1800, inertia: [767.775, 3000, 3200], g: 9.81, k: 625000, c: 21000,
  contact: true, halfTrack: .82, halfBase: 1.36, cg: .55 };
function num(v) { if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('finite number required'); return v; }
function vec(a, n) {
  if (!Array.isArray(a) || a.length !== n) throw new Error('bad vector dimension');
  for (let i = 0; i < n; i++) num(a[i]);
  return a;
}
function cfgOf(o) {
  if (o === undefined) o = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('bad cfg');
  const c = Object.assign({}, DEF, o);
  num(c.mass); if (c.mass <= 0) throw new Error('mass must be positive');
  vec(c.inertia, 3); for (const x of c.inertia) if (x <= 0) throw new Error('inertia must be positive');
  for (const k of ['g', 'k', 'c', 'halfTrack', 'halfBase', 'cg']) num(c[k]);
  if (typeof c.contact !== 'boolean') throw new Error('contact must be boolean');
  c.inertia = c.inertia.slice();
  return c;
}
function stateCheck(s) {
  if (!s || typeof s !== 'object') throw new Error('bad state');
  vec(s.p, 3); vec(s.v, 3); vec(s.q, 4); vec(s.w, 3); num(s.t);
  unit(s.q);
}
export function cross(a, b) {
  vec(a, 3); vec(b, 3);
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function mul(q, r) {
  vec(q, 4); vec(r, 4);
  const [a, b, c, d] = q, [e, f, g, h] = r;
  return [a * e - b * f - c * g - d * h, a * f + b * e + c * h - d * g,
    a * g - b * h + c * e + d * f, a * h + b * g - c * f + d * e];
}
export function unit(q) {
  vec(q, 4); let n = 0; for (const x of q) n += x * x;
  n = Math.sqrt(n); if (!(n > 0)) throw new Error('zero quaternion');
  return q.map(x => x / n);
}
export function rot(q, v) {
  vec(q, 4); vec(v, 3);
  const [w, x, y, z] = q, [a, b, c] = v;
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
}
export function inv(q, v) { vec(q, 4); return rot([q[0], -q[1], -q[2], -q[3]], v); }
export function quat(roll, pitch, yaw) {
  num(roll); num(pitch); num(yaw);
  const cr = Math.cos(roll / 2), sr = Math.sin(roll / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2);
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2);
  return unit([cr * cp * cy + sr * sp * sy, sr * cp * cy - cr * sp * sy,
    cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy]);
}
export function euler(q) {
  q = unit(q); const [w, x, y, z] = q;
  const s = Math.max(-1, Math.min(1, 2 * (w * y - z * x)));
  return [Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)), Math.asin(s),
    Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))];
}
export function initial() {
  return { p: [0, 0, .55], v: [0, 0, 0], q: [1, 0, 0, 0], w: [0, 0, 0], t: 0 };
}
function contactCore(s, c) {
  const force = [0, 0, 0], torque = [0, 0, 0], normals = [0, 0, 0, 0], gap = [0, 0, 0, 0];
  let lossW = 0;
  if (!c.contact) return { force, torque, normals, gap, lossW };
  const q = unit(s.q), u = inv(q, [0, 0, 1]), ww = rot(q, s.w);
  const arms = [[c.halfBase, c.halfTrack, -c.cg], [c.halfBase, -c.halfTrack, -c.cg],
    [-c.halfBase, c.halfTrack, -c.cg], [-c.halfBase, -c.halfTrack, -c.cg]];
  for (let i = 0; i < 4; i++) {
    const rw = rot(q, arms[i]);
    const z = s.p[2] + rw[2]; gap[i] = z;
    if (z <= 1e-10) {
      const vz = s.v[2] + ww[0] * rw[1] - ww[1] * rw[0];
      const raw = c.mass * c.g / 4 - c.k * z - c.c * vz;
      const n = Math.max(0, raw);
      normals[i] = n; force[2] += n;
      const t = cross(arms[i], u); torque[0] += n * t[0]; torque[1] += n * t[1]; torque[2] += n * t[2];
      if (raw > 0) lossW += c.c * vz * vz;
    }
  }
  return { force, torque, normals, gap, lossW };
}
export function contact(s, cfg) {
  stateCheck(s); return contactCore(s, cfgOf(cfg));
}
function pack(s, y) {
  return { p: y.slice(0, 3), v: y.slice(3, 6), q: unit(y.slice(6, 10)), w: y.slice(10, 13), t: s.t };
}
function deriv(y, c, lf, lt, acc = null, weight = 0) {
  const q = unit(y.slice(6, 10)), w = [y[10], y[11], y[12]];
  const s = { p: y.slice(0, 3), v: y.slice(3, 6), q, w, t: 0 }, g = contactCore(s, c);
  const f = rot(q, lf), I = c.inertia;
  const iw = [I[0] * w[0], I[1] * w[1], I[2] * w[2]], gy = cross(w, iw);
  const dq = mul(q, [0, w[0], w[1], w[2]]);
  if (acc !== null) {
    const a = weight / 6, torqueW = [g.torque[0] + lt[0], g.torque[1] + lt[1], g.torque[2] + lt[2]];
    const angularW = rot(q, torqueW);
    const normalWork = g.force[2] * y[5] + g.torque[0] * w[0] + g.torque[1] * w[1] + g.torque[2] * w[2];
    const externalWork = f[0] * y[3] + f[1] * y[4] + f[2] * y[5] + lt[0] * w[0] + lt[1] * w[1] + lt[2] * w[2];
    for (let i = 0; i < 3; i++) {
      acc.normal[i] += a * g.force[i];
      acc.torque[i] += a * g.torque[i];
      acc.angularWorld[i] += a * angularW[i];
      acc.externalWorld[i] += a * f[i];
    }
    acc.normalWorkW += a * normalWork;
    acc.externalWorkW += a * externalWork;
  }
  return [y[3], y[4], y[5], (f[0] + g.force[0]) / c.mass, (f[1] + g.force[1]) / c.mass,
    (f[2] + g.force[2]) / c.mass - c.g, .5 * dq[0], .5 * dq[1], .5 * dq[2], .5 * dq[3],
    (lt[0] + g.torque[0] - gy[0]) / I[0], (lt[1] + g.torque[1] - gy[1]) / I[1],
    (lt[2] + g.torque[2] - gy[2]) / I[2]];
}
export function step(s, dt, loads, cfg = {}, ledger = null) {
  stateCheck(s); num(dt);
  if (dt <= 0 || dt > .01) throw new Error('dt outside (0,.01]');
  if (!loads || typeof loads !== 'object') throw new Error('bad loads');
  vec(loads.force, 3); vec(loads.torque, 3);
  if (ledger !== null && (typeof ledger !== 'object' || Array.isArray(ledger))) throw new Error('bad ledger');
  const c = cfgOf(cfg), y0 = [...s.p, ...s.v, ...unit(s.q), ...s.w];
  const h = dt / 2, add = (a, b, k) => a.map((v, i) => v + b[i] * k);
  const acc = ledger === null ? null : {
    normal: [0, 0, 0], torque: [0, 0, 0], angularWorld: [0, 0, 0],
    externalWorld: [0, 0, 0], normalWorkW: 0, externalWorkW: 0
  };
  const k1 = deriv(y0, c, loads.force, loads.torque, acc, 1);
  const k2 = deriv(add(y0, k1, h), c, loads.force, loads.torque, acc, 2);
  const k3 = deriv(add(y0, k2, h), c, loads.force, loads.torque, acc, 2);
  const k4 = deriv(add(y0, k3, dt), c, loads.force, loads.torque, acc, 1);
  const y = y0.map((v, i) => v + dt * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) / 6);
  for (const v of y) num(v);
  const out = pack(s, y); out.t = s.t + dt;
  if (ledger !== null) Object.assign(ledger, acc);
  return out;
}
export function reactionTest() {
  const assert = (ok, msg) => { if (!ok) throw new Error('reactionTest: ' + msg); };
  const close = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  const closeVec = (a, b, tol = 1e-6) => a.every((v, i) => close(v, b[i], tol));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const rejects = fn => { let threw = false; try { fn(); } catch (e) { threw = true; } assert(threw, 'invalid input not rejected'); };
  const zeroLoads = { force: [0, 0, 0], torque: [0, 0, 0] };
  const expectedLedger = (s0, dt, loads, cfg) => {
    const c = cfgOf(cfg), y0 = [...s0.p, ...s0.v, ...unit(s0.q), ...s0.w], h = dt / 2;
    const add = (a, b, k) => a.map((v, i) => v + b[i] * k);
    const k1 = deriv(y0, c, loads.force, loads.torque);
    const y2 = add(y0, k1, h), k2 = deriv(y2, c, loads.force, loads.torque);
    const y3 = add(y0, k2, h), k3 = deriv(y3, c, loads.force, loads.torque);
    const y4 = add(y0, k3, dt), k4 = deriv(y4, c, loads.force, loads.torque);
    const stages = [[y0, k1, 1], [y2, k2, 2], [y3, k3, 2], [y4, k4, 1]];
    const e = { normal: [0, 0, 0], torque: [0, 0, 0], angularWorld: [0, 0, 0],
      externalWorld: [0, 0, 0], normalWorkW: 0, externalWorkW: 0 };
    for (const [y, , weight] of stages) {
      const q = unit(y.slice(6, 10)), w = y.slice(10, 13), a = weight / 6;
      const st = { p: y.slice(0, 3), v: y.slice(3, 6), q, w, t: 0 };
      const g = contact(st, c), fw = rot(q, loads.force), tw = rot(q, loads.torque);
      const tq = rot(q, [g.torque[0] + loads.torque[0], g.torque[1] + loads.torque[1], g.torque[2] + loads.torque[2]]);
      const omegaW = rot(q, w);
      for (let i = 0; i < 3; i++) {
        e.normal[i] += a * g.force[i];
        e.torque[i] += a * g.torque[i];
        e.angularWorld[i] += a * tq[i];
        e.externalWorld[i] += a * fw[i];
      }
      e.normalWorkW += a * (g.force[2] * st.v[2] + dot(rot(q, g.torque), omegaW));
      e.externalWorkW += a * (dot(fw, st.v) + dot(tw, omegaW));
    }
    return e;
  };
  const checkAgainstExpected = (name, got, exp) => {
    for (const key of ['normal', 'torque', 'angularWorld', 'externalWorld']) {
      assert(closeVec(got[key], exp[key], 1e-5), name + ' ' + key);
    }
    assert(close(got.normalWorkW, exp.normalWorkW, 1e-4), name + ' normalWorkW');
    assert(close(got.externalWorkW, exp.externalWorkW, 1e-4), name + ' externalWorkW');
  };

  const eq = initial(), eqLedger = {};
  const eqOut = step(eq, .01, zeroLoads, {}, eqLedger);
  const mg = DEF.mass * DEF.g;
  checkAgainstExpected('equilibrium', eqLedger, expectedLedger(eq, .01, zeroLoads, {}));
  assert(closeVec(eqLedger.normal, [0, 0, mg], 1e-8), 'equilibrium normal magnitude');
  assert(closeVec(eqLedger.torque, [0, 0, 0], 1e-10), 'equilibrium torque');
  assert(closeVec(eqLedger.angularWorld, [0, 0, 0], 1e-10), 'equilibrium angularWorld');
  assert(close(eqLedger.normalWorkW, 0, 1e-10) && close(eqLedger.externalWorkW, 0, 1e-10), 'equilibrium power');
  const impulseResidual = L => {
    const f = [L.normal[0] + L.externalWorld[0], L.normal[1] + L.externalWorld[1], L.normal[2] + L.externalWorld[2] - mg];
    return DEF.mass * (eqOut.v[2] - eq.v[2]) - .01 * f[2];
  };
  assert(Math.abs(impulseResidual(eqLedger)) < 1e-6, 'equilibrium translation impulse');
  const wrongSign = { ...eqLedger, normal: eqLedger.normal.map(v => -v) };
  assert(Math.abs(impulseResidual(wrongSign)) > 100, 'wrong normal sign would be detected');

  const pitched = { p: [.12, -.08, .48], v: [.4, -.25, .18], q: quat(.12, .31, -.2), w: [.7, -.5, .9], t: 2 };
  const pitchedLoads = { force: [1200, -800, 2500], torque: [90, -140, 60] }, pitchedLedger = {};
  const pitchedOut = step(pitched, .005, pitchedLoads, {}, pitchedLedger);
  checkAgainstExpected('pitched', pitchedLedger, expectedLedger(pitched, .005, pitchedLoads, {}));
  const accZ = DEF.mass * (pitchedOut.v[2] - pitched.v[2]);
  assert(close(accZ, .005 * (pitchedLedger.normal[2] + pitchedLedger.externalWorld[2] - mg), 1e-5), 'pitched vertical impulse');
  assert(Math.hypot(...pitchedLedger.torque) > 1, 'pitched contact torque present');

  const freeCfg = { contact: false }, freeLedger = {};
  const freeOut = step(pitched, .004, pitchedLoads, freeCfg, freeLedger);
  checkAgainstExpected('free flight', freeLedger, expectedLedger(pitched, .004, pitchedLoads, freeCfg));
  assert(closeVec(freeLedger.normal, [0, 0, 0], 0) && closeVec(freeLedger.torque, [0, 0, 0], 0) && freeLedger.normalWorkW === 0, 'free flight zero contact');
  assert(close(freeOut.v[2] - pitched.v[2], .004 * (-DEF.g + freeLedger.externalWorld[2] / DEF.mass), 1e-6), 'free flight external impulse');

  const noLedgerA = step(pitched, .005, pitchedLoads, {}), noLedgerB = step(pitched, .005, pitchedLoads, {}, null);
  assert(closeVec(noLedgerA.v, noLedgerB.v, 0) && closeVec(noLedgerA.p, noLedgerB.p, 0), 'null ledger behavior');
  rejects(() => step(eq, 0, zeroLoads));
  rejects(() => step(eq, .011, zeroLoads));
  rejects(() => step(eq, NaN, zeroLoads));
  rejects(() => step(eq, .001, { force: [0, 0], torque: [0, 0, 0] }));
  rejects(() => step(eq, .001, zeroLoads, { mass: 0 }));
  rejects(() => step(eq, .001, zeroLoads, {}, 42));
  rejects(() => step(eq, .001, zeroLoads, {}, []));
  rejects(() => step({ ...eq, q: [0, 0, 0, 0] }, .001, zeroLoads));
  function normalWorkForSideSpeed(vy) {
    const s = initial();
    s.p[2] = 0.4; // below the 0.55 m free length: springs are compressed
    s.v[1] = vy;
    s.v[2] = 4;   // same vertical speed in both runs
    const ledger = {};
    step(s, 1 / 120, zeroLoads, {}, ledger);
    if (typeof ledger.normalWorkW !== 'number' || !Number.isFinite(ledger.normalWorkW)) {
      throw new Error('ledger.normalWorkW was not populated with a finite number');
    }
    return ledger.normalWorkW;
  }
  
  // Equal and opposite lateral speeds must not affect vertical contact power.
  const positiveSide = normalWorkForSideSpeed(6);
  const negativeSide = normalWorkForSideSpeed(-6);
  const scale = Math.max(1, Math.abs(positiveSide), Math.abs(negativeSide));
  
  if (Math.abs(positiveSide) < 1) {
    throw new Error('test did not exercise nonzero normal contact power');
  }
  if (Math.abs(positiveSide - negativeSide) > 1e-9 * scale) {
    throw new Error(
      `normalWorkW depends on lateral velocity: ${positiveSide} vs ${negativeSide}`
    );
  }
  return true;
}
function near(a, b, tol, msg) { if (Math.abs(a - b) > tol) throw new Error(msg + ': ' + a + ' vs ' + b); }
function throws(f) { let ok = false; try { f(); } catch (_) { ok = true; } if (!ok) throw new Error('expected throw'); }
export function selfTest() {
  const zero = { force: [0, 0, 0], torque: [0, 0, 0] }, free = { contact: false };
  let s = initial(); s.p[2] = 10; s.v = [1, -2, 3]; s.q = quat(.2, -.3, .4);
  let b = s, t0 = s.t, h = .01;
  for (let i = 0; i < 100; i++) b = step(b, h, zero, free);
  near(b.p[0], s.p[0] + s.v[0], 1e-11, 'ballistic x');
  near(b.p[1], s.p[1] + s.v[1], 1e-11, 'ballistic y');
  near(b.p[2], s.p[2] + s.v[2] - .5 * DEF.g, 1e-11, 'ballistic z');
  near(b.v[2], s.v[2] - DEF.g, 1e-11, 'ballistic vz'); near(b.t - t0, 1, 1e-12, 'time');
  const rest = initial(), eq = contact(rest), airS = initial(); airS.p[2] = 2;
  const air = contact(airS);
  for (const n of eq.normals) near(n, DEF.mass * DEF.g / 4, 1e-9, 'equilibrium normal');
  near(eq.force[2], DEF.mass * DEF.g, 1e-9, 'equilibrium force'); near(eq.torque[0], 0, 1e-9, 'eq tau');
  near(air.force[2], 0, 0, 'airborne'); near(air.normals[0], 0, 0, 'airborne normal');
  const edge = initial(), edgeOn = contact(edge);
  edge.p[2] = .55 + 2e-10; const edgeOff = contact(edge);
  if (!(edgeOn.normals[0] > 0) || edgeOff.normals[0] !== 0) throw new Error('gap threshold edge');
  const asym = initial(); asym.p[2] = .556; asym.q = quat(-.005, .005, 0);
  const ac = contact(asym);
  if (!(ac.normals[0] > 0 && ac.normals[1] === 0 && ac.normals[2] === 0 && ac.normals[3] === 0 &&
    ac.force[2] > 0 && ac.torque[0] > 0 && ac.torque[1] < 0)) throw new Error('one-wheel signs');
  const ys = initial(); ys.q = quat(.31, -.27, .83); ys.q = ys.q.map(x => 2.5 * x);
  ys.w = [.43, -.62, .51]; ys.v = [.1, -.2, .3];
  const yc = contact(ys), qy = unit(ys.q), ww = rot(qy, ys.w);
  const rw = rot(qy, [DEF.halfBase, DEF.halfTrack, -DEF.cg]);
  const vz = ys.v[2] + ww[0] * rw[1] - ww[1] * rw[0];
  const expected = Math.max(0, DEF.mass * DEF.g / 4 - DEF.k * (ys.p[2] + rw[2]) - DEF.c * vz);
  near(yc.normals[0], expected, 1e-9, 'yawed world angular rate');
  const sep = initial(); sep.v[2] = 10; const sc = contact(sep);
  if (sc.force[2] !== 0 || sc.lossW !== 0) throw new Error('zero-clamped damper loss');
  s = initial(); s.p[2] = 10; s.q = quat(.4, -.2, .7); s.w = [.7, 1.1, 1.9];
  const I = DEF.inertia, bodyL = w => [I[0] * w[0], I[1] * w[1], I[2] * w[2]];
  const l0 = rot(s.q, bodyL(s.w)), e0 = s.w.reduce((a, x, i) => a + .5 * x * bodyL(s.w)[i], 0);
  const l0n = Math.hypot(...l0); let md = 0, ed = 0, cur = s;
  for (let i = 0; i < 2000; i++) {
    cur = step(cur, .005, zero, free); const lw = rot(cur.q, bodyL(cur.w));
    md = Math.max(md, Math.hypot(lw[0] - l0[0], lw[1] - l0[1], lw[2] - l0[2]) / l0n);
    ed = Math.max(ed, Math.abs(cur.w.reduce((a, x, j) => a + .5 * x * bodyL(cur.w)[j], 0) - e0) / e0);
  }
  if (md > 1e-8 || ed > 1e-10) throw new Error('angular momentum/energy drift');
  const tau = { force: [0, 0, 0], torque: [0, 0, 12] }; let cs = initial();
  for (let i = 0; i < 100; i++) cs = step(cs, .01, tau, free);
  near(cs.w[2], 12 / I[2], 1e-12, 'principal torque'); near(cs.w[0], 0, 1e-14, 'principal wx');
  const snap = JSON.stringify([rest, zero]); step(rest, .01, zero); contact(rest);
  if (JSON.stringify([rest, zero]) !== snap) throw new Error('mutation');
  throws(() => step(rest, 0, zero)); throws(() => step(rest, -.1, zero));
  throws(() => step(rest, .0101, zero)); throws(() => step(rest, NaN, zero));
  const bad = initial(); bad.q = [0, 0, 0, 0]; throws(() => step(bad, .01, zero));
  bad.q = [1, 0, 0, 0]; bad.v[1] = NaN; throws(() => step(bad, .01, zero)); throws(() => contact(bad));
  throws(() => step(rest, .01, { force: [0, 0], torque: [0, 0, 0] }));
  throws(() => step(rest, .01, zero, { mass: 0 })); throws(() => step(rest, .01, zero, { inertia: [1, 0, 1] }));
  return { ok: true, checks: 12, ballisticEndZ: b.p[2], momentumRelDrift: md, energyRelDrift: ed,
    equilibriumNormal: eq.normals[0], oneWheelForceZ: ac.force[2], asymTorqueBody: ac.torque };
}
// Handoff: planar ground z=0; contact normalizes poses, uses world-arm speeds, and omits damper loss when normal force clamps to zero.
