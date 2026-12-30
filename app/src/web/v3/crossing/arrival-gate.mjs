const MAX_N = 3.5 * 17658, COS_4DEG = Math.cos(4 * Math.PI / 180);
const vecOK = (a, n) => {
  if (!Array.isArray(a) || a.length !== n) return false;
  for (let k = 0; k < n; k++) if (!Number.isFinite(a[k])) return false;
  return true;
};

// Assumes caller-latched `landed` and 1 ms guided steps. Save as arrival-gate.mjs.
export function arrivalGate() {
  let i = 0, failed = null, everLaunched = false, landed = false, clear = false;
  let peak = 0, maxX = 0, impact = null, peakN = 0, stable = 0;
  const fail = (why, at) => { if (!failed) failed = why; if (Number.isFinite(at)) i = at; };
  const reset = () => {
    i = 0; failed = null; everLaunched = false; landed = false; clear = false;
    peak = 0; maxX = 0; impact = null; peakN = 0; stable = 0;
  };
  const observe = (o) => {
    if (failed) return;
    if (!o || typeof o !== 'object') return fail('input', i);
    const n = o.i, s = o.s;
    if (!Number.isInteger(n) || n !== i + 1 || n > 6400) return fail('step', n);
    if (!(o.clearance === Infinity || (Number.isFinite(o.clearance) && o.clearance > 0)))
      return fail('clearance', n);
    if (!s || !vecOK(s.p, 3) || !vecOK(s.v, 3) || !vecOK(s.q, 4) || !vecOK(s.w, 3) ||
        !vecOK(o.contact, 4) || !vecOK(o.jets, 10) || typeof o.launched !== 'boolean' ||
        typeof o.landed !== 'boolean' || !Number.isFinite(o.totalN) || o.totalN < 0)
      return fail('input', n);
    const q = s.q, qn = q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
    if (Math.abs(qn - 1) > 1e-5) return fail('quaternion', n);
    if (n === 1 && (o.launched || o.landed)) return fail('launch', n);
    let jetMax = 0, w2 = 0;
    for (let k = 0; k < 10; k++) {
      if (o.jets[k] < 0) return fail('jets', n);
      if (o.jets[k] > jetMax) jetMax = o.jets[k];
    }
    for (let k = 0; k < 3; k++) w2 += s.w[k] * s.w[k];
    i = n;
    if (o.clearance !== Infinity) clear = true;
    if (s.p[2] > peak) peak = s.p[2];
    if (s.p[0] > maxX) maxX = s.p[0];
    if (landed && !o.landed) return fail('lost-landed', n);
    if (!landed) {
      if (o.landed) {
        if (!everLaunched) return fail('touchdown-before-launch', n);
        landed = true;
        impact = Math.max(0, -s.v[2]);
        peakN = o.totalN;
      } else if (o.launched) everLaunched = true;
    }
    if (landed && o.totalN > peakN) peakN = o.totalN;
    let gaps = true;
    for (let k = 0; k < 4; k++) if (o.contact[k] < -0.03 || o.contact[k] > 0.006) gaps = false;
    const upZ = 1 - 2 * (q[1] * q[1] + q[2] * q[2]);
    // World velocity projected on R(q) * body-y; forward body-x rolling is unrestricted.
    const byX = 2 * (q[1] * q[2] - q[0] * q[3]);
    const byY = 1 - 2 * (q[1] * q[1] + q[3] * q[3]);
    const byZ = 2 * (q[2] * q[3] + q[0] * q[1]);
    const lateralV = s.v[0] * byX + s.v[1] * byY + s.v[2] * byZ;
    const calm = landed && gaps && Math.abs(s.v[2]) <= 0.12 && Math.abs(lateralV) <= 0.65 &&
      Math.sqrt(w2) <= 0.18 && upZ >= COS_4DEG && jetMax <= 1 && o.totalN > 0;
    stable = calm ? stable + 1 : 0;
  };
  const eligible = (reason) => !failed && i === 6400 && reason === 'End of run' && clear &&
    everLaunched && landed && peak > 4.5 && maxX > 33 && impact !== null && impact <= 1.25 &&
    peakN <= MAX_N && stable >= 220;
  const report = (reason) => {
    let why = failed || (i !== 6400 ? 'incomplete' : !clear ? 'clearance' :
      !everLaunched ? 'launch' : !landed ? 'landing' : peak <= 4.5 ? 'height' :
      maxX <= 33 ? 'distance' : impact === null || impact > 1.25 ? 'impact' :
      peakN > MAX_N ? 'normal-load' : stable < 220 ? 'stability' : null);
    if (why === null && i === 6400 && reason !== undefined && reason !== 'End of run') why = 'guard';
    return { i, stable, impact, peak, failed, landed, peakN, maxX, clear, why };
  };
  return { reset, observe, eligible, report };
}

export function selftest() {
  const ok = (c) => { if (!c) throw new Error('arrivalGate selftest failed'); };
  const mk = (n) => {
    const grounded = n <= 120, landed = n >= 1000;
    const z = grounded || landed ? 0.55 : (n === 500 ? 5 : 1);
    return { i: n, clearance: n < 400 ? Infinity : 0.2,
      s: { p: [n / 50, 0, z], v: [1, 0, n === 1000 ? -1 : 0], q: [1, 0, 0, 0], w: [0, 0, 0] },
      contact: grounded || landed ? [0, 0, 0, 0] : [0.1, 0.1, 0.1, 0.1],
      totalN: grounded || landed ? 17658 : 0, launched: n > 120, landed,
      jets: new Array(10).fill(0) };
  };
  const run = (mut, g = arrivalGate()) => {
    for (let n = 1; n <= 6400; n++) { const x = mk(n); if (mut) mut(x, n); g.observe(x); }
    return g;
  };
  let g = arrivalGate();
  g.observe({ i: 1, clearance: Infinity, s: { q: [1, 0, 0, 0], v: [12, 0, 0], p: [0, 0, .55], w: [0, 0, 0] },
    contact: [0, 0, 0, 0], totalN: 17658, launched: false, landed: false, jets: Array(10).fill(0) });
  ok(!g.report().failed);
  ok(run(null).eligible('End of run'));
  g = run(null);
  ok(!g.eligible('Control limit') && g.eligible('End of run'));
  ok(JSON.parse(JSON.stringify(g.report())).why === null);
  g.reset();
  ok(!g.eligible('End of run') && g.report().i === 0 && g.report().impact === null);
  ok(run(null, g).eligible('End of run'));
  g = arrivalGate(); g.observe(mk(1)); g.observe(mk(3)); g.observe(mk(2));
  ok(g.report().failed === 'step' && !g.eligible('End of run'));
  ok(!run((x, n) => { if (n === 1001) x.totalN = 70000; }).eligible('End of run'));
  ok(!run((x, n) => { if (n === 1000) x.s.v[2] = -1.26; }).eligible('End of run'));
  g = arrivalGate(); g.observe(mk(1)); g.observe({ ...mk(2), s: { ...mk(2).s, q: [2, 0, 0, 0] } });
  g.observe(mk(3)); ok(!!g.report().failed && !g.eligible('End of run'));
  ok(!run((x) => { x.clearance = Infinity; }).eligible('End of run'));
  g = arrivalGate(); g.observe({ ...mk(1), clearance: 0 });
  ok(!!g.report().failed);
  ok(!run((x) => { x.launched = false; }).eligible('End of run'));
  ok(!run((x, n) => { if (n === 1001) x.landed = false; }).eligible('End of run'));
  ok(!run((x, n) => { if (n === 6390) x.contact[0] = 0.01; }).eligible('End of run'));
  ok(!run((x, n) => { if (n === 6181) x.contact[0] = -0.04; }).eligible('End of run'));
  ok(!run((x, n) => { if (n >= 6300) x.jets[3] = 1.2; }).eligible('End of run'));
  g = arrivalGate(); g.observe(null); g.observe({}); g.observe({ ...mk(1), totalN: NaN });
  ok(!!g.report().failed && !g.eligible('End of run'));

  // Fast rolling along body x remains calm even with a nonzero yaw.
  const yaw = 0.6, qw = Math.cos(yaw / 2), qz = Math.sin(yaw / 2);
  const byX = -Math.sin(yaw), byY = Math.cos(yaw);
  ok(run((x, n) => {
    if (n >= 1000) {
      x.s.q = [qw, 0, 0, qz];
      x.s.v[0] = 13.9 * byY;
      x.s.v[1] = -13.9 * byX;
      x.s.v[2] = 0;
    }
  }).eligible('End of run'));

  // Lateral body-y sliding, including its world-frame vz component, is rejected.
  g = run((x, n) => {
    if (n >= 1000) {
      x.s.q = [qw, 0, 0, qz];
      x.s.v[0] = byX;
      x.s.v[1] = byY;
      x.s.v[2] = 0;
    }
  });
  ok(!g.eligible('End of run') && g.report().why === 'stability' && g.report().failed === null);

  g = run((x, n) => {
    if (n >= 1000) {
      x.s.v[0] = 0;
      x.s.v[1] = 0.648;
      x.s.v[2] = 0.10;
      // Each is under its separate limit. The projection on the tilted body y exceeds 0.65.
      x.s.q = [Math.cos(0.03), Math.sin(0.03), 0, 0];
    }
  });
  ok(!g.eligible('End of run'));

  g = arrivalGate();
  g.observe({ ...mk(1), launched: true });
  ok(!!g.report().failed && !g.eligible('End of run'));

  g = run(null);
  ok(g.report('Control limit').why === 'guard' && g.report().why === null &&
    g.report('End of run').why === null);
  g = run((x, n) => { if (n === 1001) x.totalN = 70000; });
  ok(g.report('Control limit').why === 'normal-load');
  return true;
}
