/* twinload.mjs — digital-twin prescribed-outlet load estimator. Pure ES module: no imports/DOM/network/timers.
   Body frame: x forward, y left, z up. SI. Pressure-matched reference: p=P0 held, static T falls with speed. */
export const R = 287.0520496514152;
export const CP = 1005;
export const T0 = 288.15;
export const P0 = 101325;
export const CAP = 308.44;

const fin = (x) => typeof x === "number" && Number.isFinite(x);
const vec = (a, n, w) => {
  if (!Array.isArray(a) || a.length !== n) throw new TypeError(w);
  for (const x of a) if (!fin(x)) throw new TypeError(w);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** ideal(speed) -> [staticK, densityKgM3, normalMomentumPa]; T=T0-v^2/(2CP), rho=P0/(R*T), momentum=rho*v^2. */
export function ideal(speed) {
  if (!fin(speed) || speed < 0 || speed > CAP) throw new RangeError("speed: finite in [0,CAP]");
  const T = T0 - (speed * speed) / (2 * CP), rho = P0 / (R * T);
  return [T, rho, rho * speed * speed];
}

/** speedFor(pressurePa): nonnegative monotone inverse of ideal()[2] on [0,CAP], capped at CAP. */
export function speedFor(pressure) {
  if (!fin(pressure) || pressure < 0) throw new RangeError("pressure: finite >= 0");
  if (pressure >= ideal(CAP)[2]) return CAP;
  const u = (pressure * R * T0) / (P0 + (pressure * R) / (2 * CP));
  return Math.min(CAP, Math.sqrt(Math.max(0, u)));
}

/** evaluate(ports,speeds) -> {force,torque,kgS,jetW,perPort}; reaction -rho*A*v^2*axis, torque=arm x reaction. */
export function evaluate(ports, speeds) {
  if (!Array.isArray(ports) || ports.length === 0) throw new TypeError("ports: nonempty array");
  if (!Array.isArray(speeds) || speeds.length !== ports.length) throw new TypeError("speeds: match ports length");
  const force = [0, 0, 0], torque = [0, 0, 0], perPort = [];
  let kgS = 0, jetW = 0;
  for (let i = 0; i < ports.length; i++) {
    const p = ports[i], v = speeds[i];
    if (!p || typeof p !== "object") throw new TypeError("port: {area,arm,axis} object");
    if (!fin(p.area) || p.area <= 0) throw new RangeError("area: positive finite");
    vec(p.arm, 3, "arm: finite length-3");
    vec(p.axis, 3, "axis: finite length-3");
    if (Math.abs(Math.hypot(p.axis[0], p.axis[1], p.axis[2]) - 1) > 1e-6) throw new RangeError("axis: unit vector");
    const rho = ideal(v)[1]; // also validates v in [0,CAP]
    const q = rho * p.area * v * v;
    const f = [-q * p.axis[0], -q * p.axis[1], -q * p.axis[2]];
    const tq = cross(p.arm, f);
    for (let k = 0; k < 3; k++) { force[k] += f[k]; torque[k] += tq[k]; }
    kgS += rho * p.area * v;
    jetW += 0.5 * rho * p.area * v * v * v;
    perPort.push(q);
  }
  return { force, torque, kgS, jetW, perPort };
}

const SCHEMA = ["alpha", "beta", "bias", "hidden", "kind", "mu", "sigma", "version", "ym", "ys"];
const numArr = (a, w) => {
  if (!Array.isArray(a)) throw new TypeError(w);
  for (const x of a) if (!fin(x)) throw new TypeError(w);
};

/** compile(model) -> (rawX[])=>estimate[K]; z=(x-mu)/sigma; feats [1,z,(quad z_i*z_j i<=j)|(elm 24 tanh(z@H+b))]; out=f@beta*ys+ym. */
export function compile(model) {
  if (!model || typeof model !== "object" || Array.isArray(model)) throw new TypeError("model: plain object");
  const keys = Object.keys(model).sort();
  if (keys.length !== SCHEMA.length || keys.some((k, i) => k !== SCHEMA[i])) throw new TypeError("model: exact schema keys");
  const { kind, mu, sigma, ym, ys, beta, hidden, bias } = model;
  if (kind !== "ridge" && kind !== "quad" && kind !== "elm") throw new TypeError("kind: ridge|quad|elm");
  if (model.version !== 1) throw new TypeError("version: must be 1");
  if (!fin(model.alpha) || model.alpha <= 0) throw new RangeError("alpha: positive");
  numArr(mu, "mu: 1d finite"), numArr(sigma, "sigma: 1d finite"), numArr(ym, "ym: 1d finite"), numArr(ys, "ys: 1d finite");
  const D = mu.length;
  if (mu.length < 1 || sigma.length !== mu.length || ym.length < 1 || ys.length !== ym.length) throw new TypeError("means/scales: aligned 1d arrays");
  if (sigma.some((s) => s <= 0) || ys.some((s) => s <= 0)) throw new RangeError("scales: strictly positive");
  const K = ym.length, H = 24, elm = kind === "elm";
  const F = 1 + D + (kind === "quad" ? (D * (D + 1)) / 2 : elm ? H : 0);
  if (elm) {
    if (!Array.isArray(hidden) || hidden.length !== D) throw new TypeError("hidden: D x 24");
    for (const row of hidden) { numArr(row, "hidden row: finite"); if (row.length !== H) throw new TypeError("hidden: rows of 24"); }
    numArr(bias, "bias: finite"); if (bias.length !== H) throw new TypeError("bias: length 24");
  } else if (!(Array.isArray(hidden) && hidden.length === 0 && Array.isArray(bias) && bias.length === 0)) {
    throw new TypeError("hidden/bias: empty arrays unless elm");
  }
  if (!Array.isArray(beta) || beta.length !== F) throw new TypeError("beta: F x K");
  for (const row of beta) { numArr(row, "beta row: finite"); if (row.length !== K) throw new TypeError("beta: rows of K"); }
  const quad = [];
  if (kind === "quad") for (let i = 0; i < D; i++) for (let j = i; j < D; j++) quad.push(i, j);
  return (x) => {
    vec(x, D, "raw x: finite numbers, length D");
    const z = new Array(D), f = new Array(F);
    f[0] = 1;
    for (let d = 0; d < D; d++) { z[d] = (x[d] - mu[d]) / sigma[d]; f[1 + d] = z[d]; }
    let o = 1 + D;
    if (kind === "quad") for (let t = 0; t < quad.length; t += 2) f[o++] = z[quad[t]] * z[quad[t + 1]];
    else if (elm) for (let h = 0; h < H; h++) {
      let s = bias[h];
      for (let d = 0; d < D; d++) s += z[d] * hidden[d][h];
      f[o++] = Math.tanh(s);
    }
    const out = new Array(K);
    for (let k = 0; k < K; k++) {
      let s = 0;
      for (let i = 0; i < F; i++) s += f[i] * beta[i][k];
      out[k] = s * ys[k] + ym[k];
    }
    return out;
  };
}

/** selfTest() -> results object; throws on first failure. */
export function selfTest() {
  const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t * Math.max(1, Math.abs(a), Math.abs(b));
  const thr = (fn) => { try { fn(); return false; } catch { return true; } };
  const [Tc, rc, mc] = ideal(100);
  const siOK = near(Tc, T0 - 1e4 / (2 * CP)) && near(rc, P0 / (R * Tc)) && near(mc, rc * 1e4);
  let invOK = true;
  for (const v of [0, 1, 50, CAP]) invOK = invOK && near(speedFor(ideal(v)[2]), v, 1e-10);
  const capOK = speedFor(1e12) === CAP && speedFor(0) === 0;
  const A = 2, v = 10, rho = ideal(v)[1], q = rho * A * v * v;
  const r1 = evaluate([{ area: A, arm: [0, 0, 1], axis: [1, 0, 0] }], [v]);
  const signOK = near(r1.force[0], -q) && r1.force[1] === 0 && r1.force[2] === 0 && near(r1.torque[1], -q) &&
    r1.torque[0] === 0 && r1.torque[2] === 0 && near(r1.perPort[0], q) && near(r1.kgS, rho * A * v) && near(r1.jetW, 0.5 * q * v);
  const r2 = evaluate([{ area: A, arm: [0, 0, 1], axis: [1, 0, 0] }, { area: A, arm: [0, 0, -1], axis: [-1, 0, 0] }], [v, v]);
  const coupleOK = r2.force.every((x) => x === 0) && near(r2.torque[1], -2 * q) && r2.torque[0] === 0 && r2.torque[2] === 0;
  const r3 = evaluate([{ area: A, arm: [0, 0, 0], axis: [0, 1, 0] }], [v]);
  const centreOK = r3.torque.every((x) => x === 0) && near(r3.force[1], -q);
  const P = { kind: "quad", mu: [0], sigma: [1], ym: [0], ys: [1], beta: [[5], [0], [2]], hidden: [], bias: [], alpha: 1, version: 1 };
  const polyOK = near(compile(P)([3])[0], 23) && near(compile(P)([-1])[0], 7) && near(compile(P)([0])[0], 5);
  const ridgeOK = near(compile({ ...P, kind: "ridge", beta: [[7], [-3]] })([4])[0], -5);
  const E = { ...P, kind: "elm", ym: [1], ys: [2], beta: [[5], [0], ...Array.from({ length: 24 }, (_, i) => [i === 0 ? 3 : 0])],
    hidden: [Array.from({ length: 24 }, (_, i) => (i === 0 ? 1 : 0))], bias: Array.from({ length: 24 }, (_, i) => (i === 0 ? 0.5 : 0)) };
  const elmOK = near(compile(E)([2])[0], 1 + 2 * (5 + 3 * Math.tanh(2.5)));
  const bad = (m) => thr(() => compile(m));
  const rejectOK = bad({ ...P, beta: P.beta.slice(0, 2) }) && bad({ ...P, ys: [0] }) && bad({ ...P, sigma: [0] }) &&
    bad({ ...P, alpha: 0 }) && bad({ ...P, version: 2 }) && bad({ ...P, kind: "mlp" }) && bad({ ...P, extra: 1 }) &&
    bad({ ...P, hidden: [[1]] }) && bad({ ...P, kind: "elm", hidden: [[1]], bias: [] });
  const port = { area: A, arm: [0, 0, 0], axis: [1, 0, 0] };
  const invalidOK = thr(() => ideal(NaN)) && thr(() => ideal(-1)) && thr(() => ideal(CAP + 1e-9)) && thr(() => speedFor(-1)) &&
    thr(() => speedFor(NaN)) && thr(() => evaluate([], [])) && thr(() => evaluate([port], [])) && thr(() => evaluate([{ ...port, area: 0 }], [v])) &&
    thr(() => evaluate([{ ...port, arm: [0, 0] }], [v])) && thr(() => evaluate([{ ...port, axis: [1, 1, 0] }], [v])) &&
    thr(() => evaluate([port], [NaN])) && thr(() => evaluate([port], [CAP * 1.01])) && thr(() => compile(P)(["x"])) && thr(() => compile(P)([NaN]));
  const r0 = evaluate([{ area: 1, arm: [1, 2, 3], axis: [0, 0, 1] }], [0]);
  const edgeOK = r0.perPort[0] === 0 && r0.kgS === 0 && r0.jetW === 0 && r0.force.every((x) => x === 0) && r0.torque.every((x) => x === 0);
  if (!(siOK && invOK && capOK && signOK && coupleOK && centreOK && polyOK && ridgeOK && elmOK && rejectOK && invalidOK && edgeOK)) throw new Error("selfTest failed");
  return { siOK, invOK, capOK, signOK, coupleOK, centreOK, polyOK, ridgeOK, elmOK, rejectOK, invalidOK, edgeOK };
}
