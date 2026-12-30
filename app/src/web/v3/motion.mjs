// Pose and commands interpolate. Air, contact and domain use the earlier measured sample.
export function decodeMotion(meta, buffer) {
  const fail = m => { throw new Error('Invalid motion: ' + m); };
  const exact = (x, v) => typeof x === 'number' && Object.is(x, v);
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) fail('meta');
  if (!exact(meta.version, 2) || !exact(meta.first, 0) || !exact(meta.dt, .002) ||
      !Number.isInteger(meta.n) || meta.n < 2 || meta.n > 3601 ||
      !exact(meta.stride, 30) || typeof meta.bytes !== 'number' || meta.bytes !== meta.n * 240 ||
      typeof meta.last !== 'number' || !Number.isFinite(meta.last) ||
      Math.abs(meta.last - (meta.n - 1) * .002) > 1e-9) fail('schema');
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== meta.bytes) fail('buffer');
  const n = meta.n, dt = meta.dt, last = (n - 1) * dt, d = new DataView(buffer);
  const a = new Float64Array(n * 30);
  for (let i = 0; i < a.length; i++) {
    a[i] = d.getFloat64(i * 8, true);
    if (!Number.isFinite(a[i])) fail('finite');
  }
  for (let i = 0; i < n; i++) {
    const o = i * 30, q = [a[o+7], a[o+8], a[o+9], a[o+10]];
    if (Math.abs(a[o] - i * dt) > 1e-9) fail('time grid');
    if (Math.abs(Math.hypot(...q) - 1) > 1e-7) fail('quaternion norm');
    if (i && q[0]*a[o-23] + q[1]*a[o-22] + q[2]*a[o-21] + q[3]*a[o-20] <= .98) fail('hemisphere');
    for (let j = 14; j < 24; j++) if (a[o+j] < 0 || a[o+j] > 308.441) fail('jets');
    if (a[o+28] < 0) fail('support');
    const dom = a[o+29];
    if (!Number.isInteger(dom) || dom < 0 || dom > 2 || (i === 0 ? dom !== 0 :
        dom < a[o-1] || dom - a[o-1] > 1)) fail('domain');
  }
  const z = (n - 1) * 30, p = (n - 2) * 30;
  for (const j of [25, 26, 27, 28, 29]) if (a[z+j] !== a[p+j]) fail('terminal loads');
  const row = i => {
    const o = i * 30, s = o + 25;
    return { t: a[o], p: Array.from(a.slice(o+1, o+4)), v: Array.from(a.slice(o+4, o+7)),
      q: Array.from(a.slice(o+7, o+11)), w: Array.from(a.slice(o+11, o+14)),
      jets: Array.from(a.slice(o+14, o+24)), roll: a[o+24], airWorld: Array.from(a.slice(s, s+3)),
      supportN: a[o+28], domain: a[o+29], mass: 1800 };
  };
  const time = t => {
    if (typeof t !== 'number' || !Number.isFinite(t)) fail('time');
    return Math.max(0, Math.min(last, t)) / dt;
  };
  return { meta: Object.freeze({ ...meta }), sampleSeconds(t) {
    const r = time(t), k = Math.round(r);
    if (Math.abs(r - k) <= 1e-10) return row(Math.max(0, Math.min(n - 1, k)));
    const i = Math.min(n - 2, Math.floor(r)), u = r - i, x = row(i), y = row(i + 1);
    const mix = (p, q) => p.map((v, j) => v + (q[j] - v) * u);
    x.t = t < 0 ? 0 : t > last ? last : t;
    x.p = mix(x.p, y.p); x.v = mix(x.v, y.v); x.w = mix(x.w, y.w);
    x.jets = mix(x.jets, y.jets); x.roll += (y.roll - x.roll) * u;
    const q = mix(x.q, y.q), norm = Math.hypot(...q);
    x.q = q.map(v => v / norm); // loads, airWorld and domain remain held from x.
    return x;
  }, nearest(t) {
    const r = time(t), f = r - Math.floor(r);
    const k = f <= .5 + 1e-10 ? Math.floor(r) : Math.floor(r) + 1;
    return row(Math.max(0, Math.min(n - 1, k)));
  } };
}

export function selfTest() {
  const ok = (x, m) => { if (!x) throw new Error('selfTest: ' + m); };
  const bad = (m, b) => { let threw = false; try { decodeMotion(m, b); } catch { threw = true; } ok(threw, 'expected invalid'); };
  const make = n => {
    const meta = { version: 2, first: 0, last: (n-1)*.002, dt: .002, n, stride: 30, bytes: n*240, extra: true };
    const b = new ArrayBuffer(meta.bytes), a = new Float64Array(b);
    for (let i = 0; i < n; i++) {
      const o = i*30; a[o] = i*.002; a[o+1] = i; a[o+7] = 1; a[o+24] = i*400;
      for (let j = 14; j < 24; j++) a[o+j] = 10 + (i % 8);
      for (let j = 0; j < 3; j++) a[o+25+j] = i*10 + j;
      a[o+28] = i + 1; a[o+29] = i < 2 ? 0 : Math.min(2, i - 1);
    }
    const z = (n-1)*30, p = (n-2)*30;
    for (const j of [25, 26, 27, 28, 29]) a[z+j] = a[p+j];
    return { meta, b, a };
  };
  const { meta, b } = make(4), s = decodeMotion(meta, b);
  ok(s.sampleSeconds(.001).airWorld[0] === 0 && s.sampleSeconds(.001).supportN === 1 &&
     s.sampleSeconds(.003).supportN === 2 && s.sampleSeconds(.003).domain === 0, 'left hold');
  ok(s.sampleSeconds(meta.last).supportN === 3 && s.nearest(meta.last).supportN === 3, 'terminal');
  ok(s.sampleSeconds(-1).p[0] === 0 && s.sampleSeconds(99).p[0] === 3, 'clamp');
  const mid = s.sampleSeconds(.001); mid.p[0] = 77; mid.q[0] = 99; mid.jets[0] = -1;
  ok(s.sampleSeconds(.001).p[0] === .5 && s.sampleSeconds(.001).q[0] === 1, 'fresh arrays');
  ok(s.sampleSeconds(.001).jets[0] === 10.5 && s.sampleSeconds(.001).airWorld[1] === 1, 'jets only');
  ok(s.nearest(.001).p[0] === 0 && s.nearest(.003).p[0] === 1, 'earlier ties');
  ok(s.nearest(.001 + 2e-10*.002).p[0] === 1, 'tie tolerance');
  ok(s.sampleSeconds(.002).domain === 0 && s.sampleSeconds(.004).domain === 1, 'domain transition');
  for (let i = 0; i < meta.n; i++) ok(Math.abs(s.sampleSeconds(i*.002).t - i*.002) <= 1e-9, 'snapped time');
  s.sampleSeconds(.005); s.nearest(0); s.sampleSeconds(.001);
  ok(s.sampleSeconds(.001).p[0] === .5, 'order independence');
  bad({ ...meta, n: 1 }, b); bad({ ...meta, dt: .004 }, b);
  bad({ ...meta, last: meta.last + 1e-8 }, b); bad({ ...meta, stride: 29 }, b);
  bad(meta, new ArrayBuffer(b.byteLength + 8));
  const corrupt = f => { const c = b.slice(0); f(new Float64Array(c)); bad(meta, c); };
  corrupt(x => { x[14] = 308.4411; }); corrupt(x => { x[28] = -1; });
  corrupt(x => { x[24] = Infinity; }); corrupt(x => { x[7] = 1.1; });
  corrupt(x => { x[30+29] = 1; x[60+29] = 0; }); corrupt(x => { x[30+29] = 2; });
  corrupt(x => { x[29] = 1; }); corrupt(x => { x[90+7] = -1; });
  corrupt(x => { x[90+25]++; }); corrupt(x => { x[90+28]++; }); corrupt(x => { x[90+29] = 2; });
  const big = make(1002), sb = decodeMotion(big.meta, big.b), near = sb.sampleSeconds(2.002);
  ok(near.p[0] === 1001 && Math.abs(near.t - 2.002) < 1e-12, 'near exact row snap');
  corrupt(x=>{x[30]+=.00001;});
  for(const t of [NaN,Infinity,-Infinity,{},null,'0']){
    for(const f of [s.sampleSeconds,s.nearest]){
      let rejected=false; try {f(t)} catch {rejected=true}
      ok(rejected,'invalid playback time')
    }
  }
  return true;
}
