export function decode(meta, buffer) {
  const ints = v => Number.isSafeInteger(v);
  if (!meta || !ints(meta.w) || !ints(meta.h) || !ints(meta.n) ||
      meta.w < 1 || meta.w > 300 || meta.h < 1 || meta.h > 300 ||
      meta.n < 2 || meta.n > 600 || meta.channels !== 3 || meta.state !== 30 ||
      !(buffer instanceof ArrayBuffer) || buffer.byteLength > 48 * 1024 * 1024)
    throw new Error('bad metadata or buffer');
  const { w, h, n } = meta, stride = 31 + w * h * 3;
  if (buffer.byteLength !== n * stride * 4) throw new Error('bad size');
  const src = new Float32Array(buffer), ts = new Float64Array(n);
  if (new Uint8Array(new Uint32Array([1]).buffer)[0]!==1){
    const view=new DataView(buffer)
    for(let k=0;k<src.length;k++)src[k]=view.getFloat32(4*k,true)
  }
  for (let f = 0; f < n; f++) {
    const b = f * stride, t = src[b];
    if (!Number.isFinite(t) || (f && t <= ts[f - 1])) throw new Error('bad times');
    ts[f] = t;
    const s = b + 1;
    for (let j = 0; j < 30; j++) if (!Number.isFinite(src[s + j])) throw new Error('bad state');
    let q = 0;
    for (let j = 6; j < 10; j++) q += src[s + j] ** 2;
    if (Math.abs(Math.sqrt(q) - 1) > 1e-4) throw new Error('bad quaternion');
    for (let j = 10; j < 20; j++) if (src[s + j] < 0) throw new Error('bad jet');
    const g = s + 30;
    for (let j = 0; j < w * h * 3; j += 3) {
      const v = src[g + j], p = src[g + j + 1], c = src[g + j + 2];
      if (!Number.isFinite(v) || !Number.isFinite(p) || !Number.isFinite(c) ||
          v < 0 || c < -0.01 || c > 1.01) throw new Error('bad field');
    }
  }
  const blank = () => ({ time: 0, state: new Float32Array(30), field: new Float32Array(w * h * 3) });
  function sample(t, out) {
    if (!Number.isFinite(t)) throw new Error('bad t');
    if (!out||out.state?.length!==30||out.field?.length!==stride-31)throw new Error('bad output dimensions')
    let i, u;
    if (!(t > ts[0])) { i = 0; u = 0; }
    else if (t >= ts[n - 1]) { i = n - 2; u = 1; }
    else {
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
      i = lo; u = (t - ts[i]) / (ts[i + 1] - ts[i]);
    }
    const a = i * stride + 1, b = (i + 1) * stride + 1, s = out.state;
    for (let j = 0; j < 30; j++) if (j < 6 || j > 9) s[j] = src[a + j] + (src[b + j] - src[a + j]) * u;
    let x0 = src[a + 6], y0 = src[a + 7], z0 = src[a + 8], w0 = src[a + 9];
    let x1 = src[b + 6], y1 = src[b + 7], z1 = src[b + 8], w1 = src[b + 9];
    if (x0 * x1 + y0 * y1 + z0 * z1 + w0 * w1 < 0) { x1 = -x1; y1 = -y1; z1 = -z1; w1 = -w1; }
    const k = 1 - u;
    let qx = x0 * k + x1 * u, qy = y0 * k + y1 * u, qz = z0 * k + z1 * u, qw = w0 * k + w1 * u;
    const r = Math.hypot(qx, qy, qz, qw);
    s[6] = qx / r; s[7] = qy / r; s[8] = qz / r; s[9] = qw / r;
    const ga = a + 30, gb = b + 30, field = out.field;
    for (let j = 0; j < field.length; j++) field[j] = src[ga + j] + (src[gb + j] - src[ga + j]) * u;
    out.time = t < ts[0] ? ts[0] : t > ts[n - 1] ? ts[n - 1] : t;
    return out;
  }
  return { sample, blank, times: ts.slice() };
}

export function selfTest() {
  const ok = v => { if (!v) throw new Error('selfTest'); }, meta = { w: 1, h: 1, n: 3, channels: 3, state: 30 };
  const stride = 34, rec = 136, buf = new ArrayBuffer(meta.n * rec), dv = new DataView(buf), times = [1, 3, 8];
  for (let f = 0; f < 3; f++) {
    const b = f * rec; dv.setFloat32(b, times[f], true);
    for (let j = 0; j < 30; j++) dv.setFloat32(b + 4 + 4 * j, j === 6 ? 1 : 0, true);
    for (let j = 10; j < 20; j++) dv.setFloat32(b + 44 + 4 * (j - 10), j - 9, true);
    if (f === 1) for (let j = 6; j < 10; j++) dv.setFloat32(b + 28 + 4 * (j - 6), j === 6 || j === 9 ? -Math.SQRT1_2 : 0, true);
    dv.setFloat32(b + 124, 2 + f, true); dv.setFloat32(b + 128, f ? 20 : -10, true); dv.setFloat32(b + 132, 0.5, true);
  }
  const d = decode(meta, buf), out = d.blank(), ret = d.sample(2, out);
  ok(ret === out && Math.abs(out.field[1] - 5) < 1e-5 && out.state[9] > 0.3 && out.state[6] > 0.9);
  d.sample(-5, out); ok(out.time === 1 && out.field[1] === -10);
  d.sample(99, out); ok(out.time === 8);
  out.state[0] = out.field[1] = 999; dv.setFloat32(4, 77, true);
  ok(d.sample(1, out).state[0] === 0 && out.field[1] === -10);
  d.times[0] = 999; ok(d.sample(-1, out).time === 1);
  const bad = fn => { let yes = false; try { fn(); } catch (e) { yes = true; } return yes; };
  ok(bad(() => decode(meta, new ArrayBuffer(4))) && bad(() => d.sample(NaN, out)) &&
     bad(() => d.sample(Infinity, out)));
  ok(bad(() => decode({ ...meta, w: 1.5 }, buf)));
  const corrupt = (off, val) => { const c = buf.slice(0); new DataView(c).setFloat32(off, val, true); return bad(() => decode(meta, c)); };
  ok(corrupt(28 + 4, 2) && corrupt(124, -1) && corrupt(132, 2) &&
     corrupt(44, -1) && corrupt(136 + 128, NaN) && corrupt(80, -1));
  const half=buf.slice(0),v=new DataView(half)
  v.setFloat32(rec+28,0,true);v.setFloat32(rec+40,1,true)
  decode(meta,half).sample(2,out)
  ok(Math.abs(out.state[6]-Math.SQRT1_2)<1e-6&&Math.abs(out.state[9]-Math.SQRT1_2)<1e-6)
  const c = buf.slice(0); new DataView(c).setFloat32(rec, 1, true);
  ok(bad(() => decode(meta, c)));
  return true;
}
