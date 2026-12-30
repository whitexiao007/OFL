// Cluster the opaque shell for the interactive fast setting. Use the original geometry for stills.
import * as T from '@local/web/node_modules/three/build/three.module.js';

export function simplify(g, cellSize) {
  if (!g || !g.isBufferGeometry || !(cellSize > 0) || !Number.isFinite(cellSize)) return null;
  const pos = g.attributes.position, nA = g.attributes.normal, iA = g.index;
  if (!pos || (g.groups && g.groups.length > 1)) return null;
  if (pos.itemSize !== 3 || pos.isInterleavedBufferAttribute || !Number.isInteger(pos.count) ||
      pos.array.length !== pos.count * 3) return null;
  if (nA && (nA.itemSize !== 3 || nA.isInterleavedBufferAttribute || nA.count !== pos.count ||
      !Number.isInteger(nA.count) || nA.array.length !== pos.count * 3)) return null;
  if (iA && (iA.itemSize !== 1 || iA.isInterleavedBufferAttribute || !Number.isInteger(iA.count) ||
      iA.count < 0)) return null;
  const idx = iA ? iA.array : null;
  const total = iA ? iA.count : pos.count;
  if (g.drawRange && (g.drawRange.start !== 0 || g.drawRange.count < total)) return null;
  if (!Number.isInteger(total) || total % 3 !== 0) return null;
  const P = pos.array, N = nA ? nA.array : null, nv = pos.count, origTri = total / 3;
  for (let i = 0; i < P.length; i++) if (!Number.isFinite(P[i])) return null;
  if (N) for (let i = 0; i < N.length; i++) if (!Number.isFinite(N[i])) return null;
  if (origTri < 4) return null;
  const bb = new T.Box3().setFromBufferAttribute(pos);
  const minA2 = Math.pow(cellSize * 1e-4, 4);
  const map = new Map(), B = [], candidates = [], seen = new Set();
  for (let t = 0; t < origTri; t++) {
    const base = t * 3, v = [0, 1, 2].map(k => idx ? idx[base + k] : base + k);
    if (v.some(x => !Number.isInteger(x) || x < 0 || x >= nv)) return null;
    const p = v.map(i => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]);
    const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2];
    const vx = p[2][0] - p[0][0], vy = p[2][1] - p[0][1], vz = p[2][2] - p[0][2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const a2 = cx * cx + cy * cy + cz * cz;
    if (a2 < minA2) continue;
    const fl = Math.sqrt(a2), fn = [cx / fl, cy / fl, cz / fl], ids = [];
    for (let k = 0; k < 3; k++) {
      const i = v[k];
      const key = `${Math.floor(p[k][0] / cellSize)},${Math.floor(p[k][1] / cellSize)},${Math.floor(p[k][2] / cellSize)}`;
      let b = map.get(key);
      if (b === undefined) {
        b = B.length; map.set(key, b);
        B.push({ px: 0, py: 0, pz: 0, nx: 0, ny: 0, nz: 0, fx: 0, fy: 0, fz: 0, c: 0 });
      }
      const bk = B[b];
      bk.px += p[k][0]; bk.py += p[k][1]; bk.pz += p[k][2];
      bk.fx += fn[0]; bk.fy += fn[1]; bk.fz += fn[2];
      if (N) { bk.nx += N[3 * i]; bk.ny += N[3 * i + 1]; bk.nz += N[3 * i + 2]; }
      bk.c++; ids.push(b);
    }
    const [a, b, c] = ids;
    if (a !== b && b !== c && a !== c) candidates.push({ ids, fn });
  }
  // Store the actual float32 coordinates that will be written to the output.
  const cent = B.map(b => {
    let nx = b.nx, ny = b.ny, nz = b.nz, l = Math.hypot(nx, ny, nz);
    if (l <= 1e-12) { nx = b.fx; ny = b.fy; nz = b.fz; l = Math.hypot(nx, ny, nz); }
    const nn = l > 1e-12 ? [nx / l, ny / l, nz / l] : [0, 1, 0];
    return [Math.fround(b.px / b.c), Math.fround(b.py / b.c), Math.fround(b.pz / b.c), nn[0], nn[1], nn[2]];
  });
  const clean = [];
  for (const cand of candidates) {
    let [a, b, c] = cand.ids;
    const A = cent[a], D = cent[b], C = cent[c];
    const ux = D[0] - A[0], uy = D[1] - A[1], uz = D[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const a2 = x * x + y * y + z * z;
    if (a2 < minA2) continue;
    const dot = (x * cand.fn[0] + y * cand.fn[1] + z * cand.fn[2]) / Math.sqrt(a2);
    if (!Number.isFinite(dot) || Math.abs(dot) <= 1e-3) continue; // almost perpendicular to the source face
    if (dot < 0) [b, c] = [c, b];
    const key = a < b && a < c ? `${a},${b},${c}` : b < c ? `${b},${c},${a}` : `${c},${a},${b}`;
    if (!seen.has(key)) { seen.add(key); clean.push(a, b, c); }
  }
  const outTri = clean.length / 3;
  if (outTri < 2 || (origTri >= 64 && outTri < origTri * 0.005) || outTri > 0.8 * origTri) return null;
  const remap = new Int32Array(B.length).fill(-1), oP = [], oN = [], oI = [];
  for (const t of clean) {
    let r = remap[t];
    if (r < 0) { r = remap[t] = oP.length / 3; oP.push(cent[t][0], cent[t][1], cent[t][2]); oN.push(cent[t][3], cent[t][4], cent[t][5]); }
    oI.push(r);
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(oP, 3));
  out.setAttribute('normal', new T.Float32BufferAttribute(oN, 3));
  out.setIndex(oI);
  out.computeBoundingBox();
  const ob = out.boundingBox;
  for (const k of [0, 1, 2]) {
    if (ob.min.getComponent(k) < bb.min.getComponent(k) - 1e-5 || ob.max.getComponent(k) > bb.max.getComponent(k) + 1e-5) return null;
    const oe = bb.max.getComponent(k) - bb.min.getComponent(k);
    if (oe > 1e-9 && ob.max.getComponent(k) - ob.min.getComponent(k) < 0.75 * oe) return null;
  }
  return out;
}

export function selfTest() {
  const ok = (c, m) => { if (!c) throw new Error('selfTest: ' + m); return true; };
  const finite = g => [g.attributes.position, g.attributes.normal].every(a => a && a.array.every(Number.isFinite));
  const checkOut = (src, out) => {
    ok(out && out.isBufferGeometry && out.index, 'indexed output');
    ok(Object.keys(out.attributes).sort().join() === 'normal,position', 'attributes');
    ok(out.groups.length <= 1 && finite(out), 'groups/finiteness');
    const oTri = src.index ? src.index.count / 3 : src.attributes.position.count / 3;
    ok(out.index.count / 3 > 0 && out.index.count / 3 <= 0.8 * oTri, 'ratio');
  };
  const box = new T.BoxGeometry(1, 1, 1, 8, 8, 8);
  box.clearGroups(); // BoxGeometry ships with 6 material groups; output must still simplify.
  const bp = box.attributes.position.array.slice(), bi = box.index.array.slice();
  checkOut(box, simplify(box, 0.3));
  ok(bp.every((x, i) => x === box.attributes.position.array[i]) && bi.every((x, i) => x === box.index.array[i]), 'immutable');
  const sphNI = new T.SphereGeometry(0.5, 24, 16).toNonIndexed();
  checkOut(sphNI, simplify(sphNI, 0.16));
  const bad = new T.BoxGeometry(1, 1, 1, 4, 4, 4); bad.clearGroups();
  bad.attributes.position.setXYZ(0, NaN, 0, 0);
  ok(simplify(bad, 0.2) === null, 'NaN rejected');
  const badIdx = box.clone(); badIdx.index.itemSize = 2;
  ok(simplify(badIdx, 0.3) === null, 'malformed index itemSize rejected');
  const fracIdx = box.clone(); fracIdx.index.count = 1.5;
  ok(simplify(fracIdx, 0.3) === null, 'fractional index count rejected');
  for (const cs of [0, -1, NaN, Infinity]) ok(simplify(box, cs) === null, 'bad cellSize');
  ok(simplify(box, 0.0001) === null, 'failure path: no reduction');
  const mg = box.clone(); mg.addGroup(0, 12, 0); mg.addGroup(12, 12, 1);
  ok(simplify(mg, 0.3) === null, 'multigroup rejected');
  const plane = new T.PlaneGeometry(2, 2, 16, 16), po = simplify(plane, 0.35); checkOut(plane, po);
  const pp = po.attributes.position.array, pi = po.index.array;
  for (let i = 0; i < pi.length; i += 3) {
    const a = 3 * pi[i], b = 3 * pi[i + 1], c = 3 * pi[i + 2];
    const z = (pp[b] - pp[a]) * (pp[c + 1] - pp[a + 1]) - (pp[b + 1] - pp[a + 1]) * (pp[c] - pp[a]);
    ok(z > 0, 'plane winding +Z');
  }
  return true;
}
