// Track D detailed gold internal air system & 4+4+2 nozzle hardware for The Crossing.
// Self-contained ES module: imports only 'three', 'three/addons/...', and './reservoir-data.mjs'.
// Main scene CG frame: metres, +X forward, +Y left, +Z up, wheel datum z = -0.55 m.
// Zero duplicate hardware, zero invented external plumes.

import * as T from '@local/web/node_modules/three/build/three.module.js';
import { mergeGeometries } from '@local/web/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from '@local/web/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RESERVOIR_ITEMS } from '@local/web/v3/crossing/car/reservoir-data.mjs';

export const CG_Z_OFFSET = 0.55;

// Ten canonical ports in exact controller order (4 down, 2 side, 4 aft).
export const PORT_SPECS = [
  { id: 'liftFL', index: 0, side: 'left',  group: 'bottom', p: [ 0.94,  0.415, 0.095], pCG: [ 0.94,  0.415, -0.455], n: [ 0,  0, -1], r: 0.133, length: 0.215, openDir: [ 0.22,  0.975, 0], maxSpeed: 308.44, tint: [1.0, 0.62, 0.20] },
  { id: 'liftFR', index: 1, side: 'right', group: 'bottom', p: [ 0.94, -0.415, 0.095], pCG: [ 0.94, -0.415, -0.455], n: [ 0,  0, -1], r: 0.133, length: 0.215, openDir: [ 0.22, -0.975, 0], maxSpeed: 308.44, tint: [1.0, 0.62, 0.20] },
  { id: 'liftRL', index: 2, side: 'left',  group: 'bottom', p: [-0.94,  0.415, 0.095], pCG: [-0.94,  0.415, -0.455], n: [ 0,  0, -1], r: 0.133, length: 0.215, openDir: [-0.22,  0.975, 0], maxSpeed: 308.44, tint: [1.0, 0.62, 0.20] },
  { id: 'liftRR', index: 3, side: 'right', group: 'bottom', p: [-0.94, -0.415, 0.095], pCG: [-0.94, -0.415, -0.455], n: [ 0,  0, -1], r: 0.133, length: 0.215, openDir: [-0.22, -0.975, 0], maxSpeed: 308.44, tint: [1.0, 0.62, 0.20] },
  { id: 'sideL',  index: 4, side: 'left',  group: 'flank',  p: [ 1.84,  0.864, 0.250], pCG: [ 1.84,  0.864, -0.300], n: [ 0,  1,  0], r: 0.076, length: 0.135, openDir: [ 0.82,  0,  0.57], maxSpeed: 260.0,  tint: [0.25, 0.80, 1.0] },
  { id: 'sideR',  index: 5, side: 'right', group: 'flank',  p: [ 1.84, -0.864, 0.250], pCG: [ 1.84, -0.864, -0.300], n: [ 0, -1,  0], r: 0.076, length: 0.135, openDir: [ 0.82,  0,  0.57], maxSpeed: 260.0,  tint: [0.25, 0.80, 1.0] },
  { id: 'rearLO', index: 6, side: 'left',  group: 'aft',    p: [-2.143,  0.484, 0.445], pCG: [-2.143,  0.484, -0.105], n: [-1,  0,  0], r: 0.115, length: 0.215, openDir: [ 0,  0.88,  0.47], maxSpeed: 170.0,  tint: [1.0, 0.36, 0.14] },
  { id: 'rearLI', index: 7, side: 'left',  group: 'aft',    p: [-2.143,  0.170, 0.445], pCG: [-2.143,  0.170, -0.105], n: [-1,  0,  0], r: 0.115, length: 0.215, openDir: [ 0,  0.88,  0.47], maxSpeed: 170.0,  tint: [1.0, 0.36, 0.14] },
  { id: 'rearRI', index: 8, side: 'right', group: 'aft',    p: [-2.143, -0.170, 0.445], pCG: [-2.143, -0.170, -0.105], n: [-1,  0,  0], r: 0.115, length: 0.215, openDir: [ 0, -0.88,  0.47], maxSpeed: 170.0,  tint: [1.0, 0.36, 0.14] },
  { id: 'rearRO', index: 9, side: 'right', group: 'aft',    p: [-2.143, -0.484, 0.445], pCG: [-2.143, -0.484, -0.105], n: [-1,  0,  0], r: 0.115, length: 0.215, openDir: [ 0, -0.88,  0.47], maxSpeed: 170.0,  tint: [1.0, 0.36, 0.14] },
];

// Tuned Track D B-lighting warm gold / machined steel / dark housing palette.
// Opaque materials keep zero emissive > 0.01 so compact.mjs fast tier can accelerate them cleanly.
const PALETTE = {
  goldPipe:      [0xd09a34, 0.88, 0.26],
  goldMachined:  [0xe8c26e, 0.92, 0.16],
  bronzeWarm:    [0xb06622, 0.86, 0.30],
  innerLiner:    [0x7f8896, 0.88, 0.28],
  silverValve:   [0xb6c0cc, 0.88, 0.24],
  steelMachined: [0xa4aebc, 0.86, 0.25],
  braidedSteel:  [0xd2dae4, 0.86, 0.34],
  sleeveDark:    [0x2e3948, 0.68, 0.38],
  valveDark:     [0x2e3948, 0.62, 0.42],
  solenoidBody:  [0x222a36, 0.56, 0.45],
  cavityDark:    [0x090b10, 0.22, 0.82],
};

function createWeaveTextures(size = 128) {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const pitch = 16;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a = (x + y) % pitch;
      const b = (x - y + size * 8) % pitch;
      const ta = Math.floor((x + y) / pitch);
      const tb = Math.floor((x - y + size * 8) / pitch);
      const overA = ((ta + tb) & 1) === 0;
      const primary = overA ? a / pitch : b / pitch;
      const cross = overA ? b / pitch : a / pitch;
      const band = Math.sin(primary * Math.PI);
      const crown = 0.48 + 0.52 * Math.sin(cross * Math.PI);
      const filaments = 0.78 + 0.22 * Math.abs(Math.sin(primary * Math.PI * 4.0));
      const seam = (primary < 0.08 || primary > 0.92) ? 0.22 : (cross < 0.07 || cross > 0.93 ? 0.42 : 1.0);
      const h = Math.max(0.12, Math.min(1.0, band * crown * filaments * seam));
      const cVal = Math.round(52 + 186 * h);
      const rVal = Math.round(215 - 140 * h);
      const idx = 4 * (y * size + x);
      albedo[idx] = cVal;
      albedo[idx + 1] = Math.min(255, Math.round(cVal * 1.02));
      albedo[idx + 2] = Math.min(255, Math.round(cVal * 1.05));
      albedo[idx + 3] = 255;
      rough[idx] = rVal; rough[idx + 1] = rVal; rough[idx + 2] = rVal; rough[idx + 3] = 255;
    }
  }
  const makeTex = (bytes, isColor) => {
    const tex = new T.DataTexture(bytes, size, size, T.RGBAFormat);
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
    if (isColor) tex.colorSpace = T.SRGBColorSpace;
    tex.magFilter = T.LinearFilter;
    tex.minFilter = T.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  };
  return { map: makeTex(albedo, true), roughnessMap: makeTex(rough, false) };
}

function normalizeGeo(geo, keepUv = false) {
  if (!keepUv && geo.attributes.uv) geo.deleteAttribute('uv');
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.index) {
    const count = geo.attributes.position.count;
    const arr = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
    for (let i = 0; i < count; i++) arr[i] = i;
    geo.setIndex(new T.BufferAttribute(arr, 1));
  }
  return geo;
}

function makeBasis(yDir, xHint) {
  const y = yDir.clone().normalize();
  let x = xHint ? xHint.clone() : new T.Vector3(1, 0, 0);
  x.addScaledVector(y, -x.dot(y));
  if (x.lengthSq() < 1e-8) {
    x = Math.abs(y.x) < 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0);
    x.addScaledVector(y, -x.dot(y));
  }
  x.normalize();
  const z = new T.Vector3().crossVectors(x, y).normalize();
  return new T.Matrix4().makeBasis(x, y, z);
}

function nozzleInnerRadius(u, R) {
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const smooth = (t) => { const c = clamp01(t); return c * c * (3 - 2 * c); };
  const rExit = 0.855 * R, rThroat = 0.305 * R, rPlenum = 0.715 * R;
  if (u <= 0.48) {
    const t = u / 0.48;
    const w = 0.52 * Math.pow(1 - t, 1.38) + 0.48 * smooth(1 - t);
    return rThroat + (rExit - rThroat) * w;
  }
  if (u <= 0.77) return rThroat + (rPlenum - rThroat) * smooth((u - 0.48) / 0.29);
  const t = (u - 0.77) / 0.23;
  if (t <= 0.68) return rPlenum;
  return rPlenum * (1 - 0.42 * smooth((t - 0.68) / 0.32));
}

function sampleNozzleLayers(R, L, samples = 12) {
  const innerA = [], innerB = [], midA = [], midB = [], outerA = [], outerB = [];
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const y = u * L;
    const rIn = nozzleInnerRadius(u, R);
    const lipTaper = Math.min(1, u / 0.16);
    const lipSmooth = lipTaper * lipTaper * (3 - 2 * lipTaper);
    const tIn = (0.036 + 0.016 * lipSmooth) * R;
    const duWaist = (u - 0.48) / 0.17;
    const waistBoost = Math.exp(-duWaist * duWaist);
    const shoulderBoost = u > 0.84 ? 0.034 * ((u - 0.84) / 0.16) : 0;
    const tMid = (0.044 + 0.030 * lipSmooth + 0.058 * waistBoost * lipSmooth + shoulderBoost) * R;
    const rMidIn = rIn + tIn;
    const rMidOut = rMidIn + tMid;
    const duSleeve = (u - 0.48) / 0.24;
    let rOut = rMidOut + (0.056 + 0.034 * Math.exp(-duSleeve * duSleeve)) * R;
    if (u <= 0.06) rOut = Math.max(rMidOut + 0.048 * R, R * (1.0 - 0.004 * (u / 0.06)));
    else if (u < 0.22) rOut = Math.max(rOut, R * (0.996 - 0.065 * ((u - 0.06) / 0.16)));
    else if (u > 0.72 && u <= 0.90) rOut = Math.max(rOut, 0.965 * R);
    else if (u > 0.90) {
      const topT = (u - 0.90) / 0.10;
      rOut = Math.max(rMidOut + 0.052 * R, R * (1.068 - 0.09 * topT * topT));
    }
    rOut = Math.max(rOut, rMidOut + 0.045 * R);
    innerA.push([rIn, y]); innerB.push([rMidIn, y]);
    midA.push([rMidIn, y]); midB.push([rMidOut, y]);
    outerA.push([rMidOut, y]); outerB.push([rOut, y]);
  }
  return { innerA, innerB, midA, midB, outerA, outerB };
}

function createCollector() {
  const buckets = new Map();
  const yAxis = new T.Vector3(0, 1, 0);
  const zAxis = new T.Vector3(0, 0, 1);

  const push = (matKey, geo, keepUv = false) => {
    normalizeGeo(geo, keepUv);
    if (!buckets.has(matKey)) buckets.set(matKey, []);
    buckets.get(matKey).push(geo);
  };
  const addRaw = (matKey, geo, matrix, keepUv = false) => {
    if (matrix) geo.applyMatrix4(matrix);
    push(matKey, geo, keepUv);
  };
  const addCylinder = (matKey, p0, p1, r0, r1 = r0, segs = 14, openEnded = false) => {
    const a = p0.isVector3 ? p0 : new T.Vector3(...p0);
    const b = p1.isVector3 ? p1 : new T.Vector3(...p1);
    const delta = b.clone().sub(a);
    const len = delta.length();
    if (len < 1e-7) return;
    const geo = new T.CylinderGeometry(r1, r0, len, segs, 1, openEnded);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(yAxis, delta.normalize()));
    geo.translate((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
    push(matKey, geo);
  };
  const addRing = (matKey, center, axis, radius, tube, radialSegs = 6, tubularSegs = 18) => {
    const c = center.isVector3 ? center : new T.Vector3(...center);
    const n = (axis.isVector3 ? axis.clone() : new T.Vector3(...axis)).normalize();
    const geo = new T.TorusGeometry(radius, tube, radialSegs, tubularSegs);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(zAxis, n));
    geo.translate(c.x, c.y, c.z);
    push(matKey, geo);
  };
  const addBox = (matKey, center, size, radius = 0, matrix = null) => {
    const geo = radius > 0
      ? new RoundedBoxGeometry(size[0], size[1], size[2], 1, Math.min(radius, Math.min(...size) * 0.45))
      : new T.BoxGeometry(size[0], size[1], size[2]);
    if (matrix) geo.applyMatrix4(matrix);
    if (center) {
      const c = center.isVector3 ? center : new T.Vector3(...center);
      geo.translate(c.x, c.y, c.z);
    }
    push(matKey, geo);
  };
  const addSphere = (matKey, center, rx, ry = rx, rz = rx, wSeg = 24, hSeg = 16) => {
    const c = center.isVector3 ? center : new T.Vector3(...center);
    const geo = new T.SphereGeometry(1, wSeg, hSeg);
    geo.scale(rx, ry, rz);
    geo.translate(c.x, c.y, c.z);
    push(matKey, geo);
  };
  const addTube = (matKey, pts, radius, tubularSegs = 22, radialSegs = 10, keepUv = false) => {
    const vecs = pts.map((p) => (p.isVector3 ? p.clone() : new T.Vector3(...p)));
    const curve = new T.CatmullRomCurve3(vecs, false, 'catmullrom', 0.45);
    const geo = new T.TubeGeometry(curve, tubularSegs, radius, radialSegs, false);
    push(matKey, geo, keepUv);
    return curve;
  };
  const addHexNut = (matKey, center, axis, radius, len, collarMat = 'goldMachined') => {
    const c = center.isVector3 ? center : new T.Vector3(...center);
    const n = (axis.isVector3 ? axis.clone() : new T.Vector3(...axis)).normalize();
    const a = c.clone().addScaledVector(n, -len * 0.5);
    const b = c.clone().addScaledVector(n, len * 0.5);
    const hex = new T.CylinderGeometry(radius, radius, len, 6, 1, false).toNonIndexed();
    hex.computeVertexNormals();
    hex.applyQuaternion(new T.Quaternion().setFromUnitVectors(yAxis, n));
    hex.translate(c.x, c.y, c.z);
    push(matKey, hex);
    addCylinder('valveDark', a.clone().addScaledVector(n, -len * 0.14), a, radius * 0.80, radius * 0.84, 12);
    addCylinder('valveDark', b, b.clone().addScaledVector(n, len * 0.14), radius * 0.84, radius * 0.80, 12);
    if (collarMat) {
      addRing(collarMat, a, n, radius * 0.84, Math.max(0.0018, len * 0.11), 6, 14);
      addRing(collarMat, b, n, radius * 0.84, Math.max(0.0018, len * 0.11), 6, 14);
    }
  };
  const addSteppedSocket = (origin, axis, rInner, rOuter, len) => {
    const o = origin.isVector3 ? origin.clone() : new T.Vector3(...origin);
    const n = (axis.isVector3 ? axis.clone() : new T.Vector3(...axis)).normalize();
    const p1 = o.clone().addScaledVector(n, len * 0.34);
    const p2 = o.clone().addScaledVector(n, len * 0.68);
    const p3 = o.clone().addScaledVector(n, len);
    const rMid = rInner + (rOuter - rInner) * 0.54;
    addCylinder('valveDark', o, p1, rOuter, rOuter * 0.96, 14);
    addRing('goldMachined', p1, n, rOuter * 0.93, Math.max(0.0022, (rOuter - rMid) * 0.28), 6, 14);
    addCylinder('bronzeWarm', p1, p2, rMid, rMid * 0.95, 14);
    addRing('goldMachined', p2, n, rMid * 0.92, Math.max(0.002, (rMid - rInner) * 0.28), 6, 14);
    addHexNut('steelMachined', p2.clone().lerp(p3, 0.52), n, rInner * 1.28, len * 0.36, 'goldMachined');
  };
  const addBoltedFlange = (center, axis, rPipe, rFlange, thickness = 0.022, bolts = 6) => {
    const c = center.isVector3 ? center : new T.Vector3(...center);
    const n = (axis.isVector3 ? axis.clone() : new T.Vector3(...axis)).normalize();
    const basis = makeBasis(n);
    const u = new T.Vector3().setFromMatrixColumn(basis, 0);
    const v = new T.Vector3().setFromMatrixColumn(basis, 2);
    const half = thickness * 0.5, gHalf = thickness * 0.12;
    addCylinder('goldMachined', c.clone().addScaledVector(n, -half), c.clone().addScaledVector(n, -gHalf), rFlange, rFlange, 16);
    addCylinder('valveDark', c.clone().addScaledVector(n, -gHalf), c.clone().addScaledVector(n, gHalf), rFlange * 1.015, rFlange * 1.015, 16);
    addCylinder('goldMachined', c.clone().addScaledVector(n, gHalf), c.clone().addScaledVector(n, half), rFlange, rFlange, 16);
    addCylinder('bronzeWarm', c.clone().addScaledVector(n, -half - thickness * 0.35), c.clone().addScaledVector(n, -half), rPipe * 1.15, rFlange * 0.72, 14);
    addCylinder('bronzeWarm', c.clone().addScaledVector(n, half), c.clone().addScaledVector(n, half + thickness * 0.35), rFlange * 0.72, rPipe * 1.15, 14);
    const boltR = (rPipe + rFlange) * 0.53;
    const headR = Math.max(0.0038, Math.min(0.0072, (rFlange - rPipe) * 0.26));
    const headLen = thickness * 0.38;
    for (let i = 0; i < bolts; i++) {
      const ang = (i / bolts) * Math.PI * 2;
      const radial = u.clone().multiplyScalar(Math.cos(ang)).addScaledVector(v, Math.sin(ang));
      const base = c.clone().addScaledVector(radial, boltR);
      addCylinder('steelMachined', base.clone().addScaledVector(n, -half - headLen), base.clone().addScaledVector(n, half + headLen), headR * 0.65, headR * 0.65, 6);
    }
  };
  const addPipeClamp = (center, tangent, rPipe, anchorPt) => {
    const c = center.isVector3 ? center : new T.Vector3(...center);
    const t = (tangent.isVector3 ? tangent.clone() : new T.Vector3(...tangent)).normalize();
    const anchor = anchorPt.isVector3 ? anchorPt.clone() : new T.Vector3(...anchorPt);
    const toAnchor = anchor.clone().sub(c);
    const radial = toAnchor.clone().addScaledVector(t, -toAnchor.dot(t));
    if (radial.lengthSq() < 1e-6) radial.set(0, 0, -1);
    radial.normalize();
    const bandR = rPipe * 1.18, bandW = Math.max(0.012, rPipe * 0.58);
    addCylinder('valveDark', c.clone().addScaledVector(t, -bandW * 0.55), c.clone().addScaledVector(t, bandW * 0.55), rPipe * 1.11, rPipe * 1.11, 14);
    addCylinder('steelMachined', c.clone().addScaledVector(t, -bandW * 0.42), c.clone().addScaledVector(t, bandW * 0.42), bandR, bandR, 14);
    const strutStart = c.clone().addScaledVector(radial, bandR * 0.92);
    if (strutStart.distanceTo(anchor) > 0.006) {
      addCylinder('valveDark', strutStart, anchor, Math.max(0.006, rPipe * 0.28), Math.max(0.008, rPipe * 0.34), 8);
    }
  };
  const addServiceFitting = (origin, normal, scale = 1) => {
    const o = origin.isVector3 ? origin.clone() : new T.Vector3(...origin);
    const n = (normal.isVector3 ? normal.clone() : new T.Vector3(...normal)).normalize();
    const p1 = o.clone().addScaledVector(n, 0.011 * scale);
    const p2 = o.clone().addScaledVector(n, 0.023 * scale);
    const p3 = o.clone().addScaledVector(n, 0.032 * scale);
    addCylinder('goldMachined', o, p1, 0.012 * scale, 0.010 * scale, 12);
    addHexNut('steelMachined', p1.clone().lerp(p2, 0.5), n, 0.011 * scale, 0.012 * scale, null);
    addCylinder('valveDark', p2, p3, 0.0075 * scale, 0.006 * scale, 10);
  };
  const addBraidedHose = (points, radius, segs = 20) => {
    const vecs = points.map((p) => (p.isVector3 ? p.clone() : new T.Vector3(...p)));
    const curve = new T.CatmullRomCurve3(vecs, false, 'catmullrom', 0.45);
    const hoseLen = curve.getLength();
    const circ = 2 * Math.PI * radius;
    const geo = new T.TubeGeometry(curve, segs, radius, 12, false);
    const uv = geo.attributes.uv;
    const vTiles = Math.max(1.2, circ / 0.068);
    const uTiles = Math.max(1.2, (hoseLen / circ) * vTiles);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uTiles, uv.getY(i) * vTiles);
    push('braidedSteel', geo, true);
    const pStart = curve.getPoint(0), tStart = curve.getTangent(0);
    const pEnd = curve.getPoint(1), tEnd = curve.getTangent(1);
    for (const [pt, dir] of [[pStart, tStart], [pEnd, tEnd.clone().negate()]]) {
      const f0 = pt.clone().addScaledVector(dir, -radius * 0.18);
      const f1 = pt.clone().addScaledVector(dir, radius * 1.32);
      const f2 = pt.clone().addScaledVector(dir, radius * 2.48);
      addCylinder('silverValve', f0, f1, radius * 1.28, radius * 1.22, 12);
      addRing('goldMachined', f0, dir, radius * 1.24, radius * 0.11, 6, 12);
      addHexNut('silverValve', f1.clone().lerp(f2, 0.50), dir, radius * 1.66, radius * 1.10, 'goldMachined');
    }
    return curve;
  };
  const addClosedWall = (matBody, innerPts, outerPts, localToWorld, segs = 20) => {
    const loop = [];
    for (let i = 0; i < outerPts.length; i++) loop.push(new T.Vector2(outerPts[i][0], outerPts[i][1]));
    for (let i = innerPts.length - 1; i >= 0; i--) loop.push(new T.Vector2(innerPts[i][0], innerPts[i][1]));
    loop.push(new T.Vector2(outerPts[0][0], outerPts[0][1]));
    const lathe = new T.LatheGeometry(loop, segs, 0, Math.PI * 2);
    lathe.applyMatrix4(localToWorld);
    push(matBody, lathe);
  };
  const buildMeshes = (materials, groupName) => {
    const group = new T.Group();
    group.name = groupName;
    for (const [matKey, geos] of buckets) {
      if (!geos.length) continue;
      const hasUv = geos.every((g) => !!g.attributes.uv);
      if (!hasUv) for (const g of geos) if (g.attributes.uv) g.deleteAttribute('uv');
      for (const g of geos) {
        if (g.index && !(g.index.array instanceof Uint32Array)) {
          g.setIndex(new T.BufferAttribute(Uint32Array.from(g.index.array), 1));
        }
      }
      const merged = mergeGeometries(geos, false);
      if (!merged) throw new Error(`Failed to merge geometry bucket: ${groupName}/${matKey}`);
      const m = new T.Mesh(merged, materials[matKey]);
      m.name = `${groupName}.${matKey}`;
      group.add(m);
      for (const g of geos) g.dispose();
    }
    buckets.clear();
    return group;
  };

  return {
    addRaw, addCylinder, addRing, addBox, addSphere, addTube,
    addHexNut, addSteppedSocket, addBoltedFlange, addPipeClamp,
    addServiceFitting, addBraidedHose, addClosedWall, buildMeshes,
  };
}

function addReservoirAndCharge(col) {
  const yAxis = new T.Vector3(0, 1, 0);
  const zAxis = new T.Vector3(0, 0, 1);
  const mapTint = (tint) => {
    if (tint === 'brass') return 'goldPipe';
    if (tint === 'pale') return 'goldMachined';
    if (tint === 'copper') return 'bronzeWarm';
    if (tint === 'steel') return 'steelMachined';
    if (tint === 'dark') return 'cavityDark';
    return 'valveDark';
  };
  for (const item of RESERVOIR_ITEMS) {
    const [kind, tint, , a, b, c, d] = item;
    const matKey = mapTint(tint);
    const detail = (r) => (r > 0.075 ? 16 : r > 0.023 ? 10 : 6);
    if (kind === 'rod' || kind === 'bell') {
      const A = new T.Vector3(...a), B = new T.Vector3(...b);
      const delta = B.clone().sub(A);
      if (delta.lengthSq() < 1e-12) continue;
      const geo = new T.CylinderGeometry(d ?? c, c, delta.length(), detail(d ?? c), 1, kind === 'bell');
      geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(yAxis, delta.normalize()));
      geo.translate((A.x + B.x) * 0.5, (A.y + B.y) * 0.5, (A.z + B.z) * 0.5);
      col.addRaw(matKey, geo);
    } else if (kind === 'box') {
      col.addBox(matKey, a, b, c || 0);
    } else if (kind === 'ball') {
      col.addSphere(matKey, a, b[0], b[1], b[2], b[0] > 0.1 ? 26 : 8, b[0] > 0.1 ? 16 : 6);
    } else if (kind === 'tube') {
      const closed = new T.Vector3(...a[0]).distanceTo(new T.Vector3(...a[a.length - 1])) < 0.0001;
      const pts = (closed ? a.slice(0, -1) : a).map((pt) => new T.Vector3(...pt));
      const curve = new T.CatmullRomCurve3(pts, closed);
      col.addRaw(matKey, new T.TubeGeometry(curve, closed ? 36 : Math.min(36, a.length * 2), b, detail(b), closed));
    } else if (kind === 'ring') {
      const geo = new T.TorusGeometry(c, d, d > 0.016 ? 7 : 5, c > 0.2 ? 32 : detail(c));
      geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(zAxis, new T.Vector3(...b).normalize()));
      geo.translate(...a);
      col.addRaw(matKey, geo);
    }
  }
}

// Split each jet cleanly between:
// - portsCol: the 10 external/recessed machined nozzle bells (always visible in both exterior and cutaway)
// - intCol: the upstream silver control valves, brackets, actuators, and connectors (visible in cutaway)
function addJetAssemblySplit(portsCol, intCol, spec) {
  const { p, n, r: R, length: L, openDir, side } = spec;
  const sideHint = side === 'left' ? 1 : -1;
  const exitPos = new T.Vector3(...p);
  const outNormal = new T.Vector3(...n).normalize();
  const inAxis = outNormal.clone().negate();
  const rotMat = makeBasis(inAxis, new T.Vector3(...openDir).negate());
  const localToWorld = new T.Matrix4().makeTranslation(exitPos.x, exitPos.y, exitPos.z).multiply(rotMat);
  const toWorld = (x, y, z) => new T.Vector3(x, y, z).applyMatrix4(localToWorld);
  const dirWorld = (x, y, z) => new T.Vector3(x, y, z).transformDirection(localToWorld).normalize();

  const { innerA, innerB, outerA, outerB } = sampleNozzleLayers(R, L, 12);
  // Intact 360° bell nozzle: inner brushed contour + dark structural outer sleeve + machined gold lip & collars
  portsCol.addClosedWall('innerLiner', innerA, innerB, localToWorld, 20);
  portsCol.addClosedWall('sleeveDark', outerA, outerB, localToWorld, 20);
  const addArcRing = (targetCol, matKey, yPos, rMaj, rTube) => {
    const geo = new T.TorusGeometry(rMaj, rTube, 6, 20);
    geo.applyMatrix4(new T.Matrix4().makeBasis(new T.Vector3(0, 0, 1), new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0)));
    geo.translate(0, yPos, 0);
    targetCol.addRaw(matKey, geo, localToWorld);
  };
  addArcRing(portsCol, 'goldMachined', 0.002 * R, R * 0.935, Math.max(0.0028, 0.044 * R));
  addArcRing(portsCol, 'innerLiner', 0.045 * L, R * 0.992, Math.max(0.0020, 0.020 * R));
  addArcRing(intCol, 'bronzeWarm', 0.80 * L, 0.975 * R, Math.max(0.0028, 0.030 * R));
  addArcRing(intCol, 'goldMachined', 0.92 * L, 1.075 * R, Math.max(0.0032, 0.034 * R));

  // Recessed interior dark throat backing disc so closed nozzles read with crisp depth
  const backGeo = new T.CircleGeometry(nozzleInnerRadius(0.50, R) * 1.05, 18);
  backGeo.rotateX(Math.PI / 2);
  backGeo.translate(0, L * 0.50, 0);
  portsCol.addRaw('cavityDark', backGeo, localToWorld);

  // Upstream silver cylindrical control valve, actuator yoke, paired brackets, and feed nut (cutaway internals)
  const vs = Math.min(1.12, Math.max(0.75, 1.0)) * (R / 0.115);
  const rValve = 0.034 * vs;
  const rDomeTopIn = nozzleInnerRadius(1.0, R);
  intCol.addClosedWall(
    'goldPipe',
    [[rValve * 0.88, L - 0.02 * L], [rValve * 0.88, L + 0.048 * L]],
    [[Math.max(rDomeTopIn + 0.18 * R, 0.95 * R), L - 0.02 * L], [0.92 * R, L + 0.048 * L]],
    localToWorld,
    18,
  );
  const yValveBase = L + 0.02 * L;
  const yValveTop = L + 0.094 * vs + 0.02 * L;
  const vLow = toWorld(0, yValveBase + 0.016 * vs, 0);
  const vTop = toWorld(0, yValveTop, 0);
  intCol.addCylinder('silverValve', vLow, vTop, rValve, rValve * 0.96, 16);
  intCol.addRing('valveDark', toWorld(0, yValveBase + 0.028 * vs, 0), inAxis, rValve * 1.03, 0.0038 * vs, 6, 16);
  intCol.addRing('goldMachined', toWorld(0, yValveBase + 0.052 * vs, 0), inAxis, rValve * 1.06, 0.0034 * vs, 6, 16);
  intCol.addCylinder('silverValve', vTop, toWorld(0, yValveTop + 0.022 * vs, 0), rValve * 0.72, rValve * 0.65, 14);

  const yBlock = yValveBase + 0.032 * vs;
  const blockSize = [rValve * 2.45, 0.034 * vs, rValve * 3.05];
  intCol.addBox('valveDark', null, blockSize, 0.004 * vs, localToWorld.clone().multiply(new T.Matrix4().makeTranslation(0, yBlock, 0)));
  intCol.addBox('steelMachined', null, [0.006 * vs, blockSize[1] * 0.78, blockSize[2] * 0.74], 0.0018 * vs, localToWorld.clone().multiply(new T.Matrix4().makeTranslation(-blockSize[0] * 0.48, yBlock, 0)));

  const bracketZ = R * 0.86;
  for (const s of [-1, 1]) {
    intCol.addBox('steelMachined', null, [0.040 * vs, 0.014 * vs, 0.042 * vs], 0.0024 * vs, localToWorld.clone().multiply(new T.Matrix4().makeTranslation(0.004 * vs, L + 0.058 * L, s * bracketZ)));
    intCol.addBox('steelMachined', null, [0.032 * vs, 0.042 * vs, 0.014 * vs], 0.0024 * vs, localToWorld.clone().multiply(new T.Matrix4().makeTranslation(0.004 * vs, yBlock + 0.004 * vs, s * (blockSize[2] * 0.54))));
    const bridgeZ = (bracketZ + blockSize[2] * 0.54) * 0.5;
    const bridgeLen = Math.abs(bracketZ - blockSize[2] * 0.54) + 0.020 * vs;
    intCol.addBox('steelMachined', null, [0.028 * vs, 0.016 * vs, bridgeLen], 0.0024 * vs, localToWorld.clone().multiply(new T.Matrix4().makeTranslation(0.004 * vs, L + 0.078 * L, s * bridgeZ)));
  }

  const solDir = dirWorld(0.62, 0.78, 0);
  const solBase = toWorld(blockSize[0] * 0.42, yBlock + 0.006 * vs, 0);
  const solMid = solBase.clone().addScaledVector(solDir, 0.026 * vs);
  const solTop = solBase.clone().addScaledVector(solDir, 0.064 * vs);
  intCol.addCylinder('goldMachined', solBase, solMid, 0.018 * vs, 0.016 * vs, 12);
  intCol.addCylinder('solenoidBody', solMid, solTop, 0.020 * vs, 0.019 * vs, 14);
  intCol.addHexNut('steelMachined', solTop.clone().addScaledVector(solDir, 0.005 * vs), solDir, 0.011 * vs, 0.008 * vs, null);

  intCol.addServiceFitting(toWorld(0, yBlock + 0.005 * vs, sideHint * (blockSize[2] * 0.50)), dirWorld(-0.25, 0.25, sideHint), 0.70 * vs);

  const feedPort = toWorld(0, yValveTop + 0.022 * vs, 0);
  intCol.addHexNut('silverValve', feedPort.clone().addScaledVector(inAxis, 0.010 * vs), inAxis, rValve * 0.88, 0.020 * vs, 'goldMachined');

  return {
    localToWorld,
    exitPos,
    outNormal,
    inAxis,
    feedPort: feedPort.clone().addScaledVector(inAxis, 0.018 * vs),
    radius: R,
    length: L,
  };
}

function addGoldDistribution(col, jetMeta) {
  const addBranch = (pts, r, opts = {}) => {
    const { mat = 'goldPipe', segs = 26, collars = [], pilot = null, clamps = [], braided = false } = opts;
    const curve = braided ? col.addBraidedHose(pts, r, segs) : col.addTube(mat, pts, r, segs, 11, false);
    for (const u of collars) col.addRing('goldMachined', curve.getPoint(u), curve.getTangent(u), r * 1.13, Math.max(0.0032, r * 0.22), 6, 16);
    if (pilot) col.addTube('bronzeWarm', pilot, Math.max(0.006, r * 0.28), Math.max(14, segs - 6), 7, false);
    for (const [u, anchor] of clamps) col.addPipeClamp(curve.getPoint(u), curve.getTangent(u), r, anchor);
    return curve;
  };

  // Central lower collector block beneath reservoir
  col.addBox('valveDark', [-0.69, 0, 0.255], [0.21, 0.36, 0.088], 0.016);
  col.addBox('goldMachined', [-0.69, 0, 0.255], [0.16, 0.372, 0.056], 0.008);
  col.addBox('bronzeWarm', [-0.69, 0, 0.212], [0.18, 0.32, 0.012], 0.004);
  col.addCylinder('silverValve', [-0.69, 0, 0.212], [-0.69, 0, 0.175], 0.036, 0.032, 16);
  col.addServiceFitting([-0.585,  0.075, 0.255], [1, 0, 0], 0.90);
  col.addServiceFitting([-0.585, -0.075, 0.255], [1, 0, 0], 0.90);

  // Underbody & aft cross-balance equalizer bridges
  col.addTube('goldPipe', [[0.10, -0.545, 0.255], [0.10, 0, 0.246], [0.10, 0.545, 0.255]], 0.017, 16, 10);
  col.addBoltedFlange([0.10, 0, 0.246], [0, 1, 0], 0.017, 0.034, 0.018, 6);
  col.addTube('goldPipe', [[-1.58, -0.155, 0.495], [-1.58, 0, 0.508], [-1.58, 0.155, 0.495]], 0.017, 14, 10);
  col.addBoltedFlange([-1.58, 0, 0.508], [0, 1, 0], 0.017, 0.034, 0.018, 6);

  for (const s of [1, -1]) {
    // Coaxial lower reservoir saddle collars -> central collector
    const radDir = [0, s * 0.58, -0.815];
    col.addCylinder('goldMachined', [-0.69, s * 0.190, 0.353], [-0.69, s * 0.218, 0.314], 0.048, 0.046, 16);
    col.addSteppedSocket([-0.69, s * 0.212, 0.322], radDir, 0.024, 0.044, 0.036);
    addBranch([
      [-0.69, s * 0.195, 0.346],
      [-0.69, s * 0.228, 0.300],
      [-0.69, s * 0.226, 0.264],
      [-0.69, s * 0.175, 0.255],
    ], 0.024, { segs: 14, collars: [0.55] });
    col.addBoltedFlange([-0.69, s * 0.184, 0.255], [0, s, 0], 0.024, 0.040, 0.016, 6);

    // Coaxial polar boss bolted flange + tapered reducer -> curved aft gold trunk -> aft manifold
    const aftBlockPos = [-1.58, s * 0.327, 0.445];
    col.addBoltedFlange([-0.69, s * 0.485, 0.62], [0, s, 0], 0.056, 0.088, 0.024, 8);
    col.addCylinder('bronzeWarm', [-0.69, s * 0.497, 0.62], [-0.69, s * 0.520, 0.62], 0.074, 0.048, 16);
    col.addSteppedSocket([-0.69, s * 0.514, 0.62], [0, s, 0], 0.038, 0.056, 0.032);
    col.addHexNut('steelMachined', [-0.69, s * 0.442, 0.706], [0, 0, 1], 0.016, 0.016, 'goldMachined');

    const aftCurve = addBranch([
      [-0.69, s * 0.483, 0.62],
      [-0.69, s * 0.525, 0.62],
      [-0.69, s * 0.556, 0.62],
      [-0.74, s * 0.594, 0.634],
      [-0.88, s * 0.594, 0.660],
      [-1.12, s * 0.554, 0.688],
      [-1.36, s * 0.466, 0.676],
      [-1.53, s * 0.362, 0.622],
      [-1.58, s * 0.327, 0.552],
      [-1.58, s * 0.327, 0.495],
    ], 0.038, {
      segs: 34,
      collars: [0.28, 0.74],
      pilot: [
        [-0.69, s * 0.442, 0.696],
        [-0.71, s * 0.495, 0.722],
        [-0.88, s * 0.594, 0.722],
        [-1.12, s * 0.564, 0.734],
        [-1.36, s * 0.476, 0.722],
        [-1.54, s * 0.368, 0.658],
        [-1.58, s * 0.356, 0.552],
        [-1.58, s * 0.356, 0.506],
      ],
      clamps: [
        [0.52, [-1.19, s * 0.53, 0.48]],
        [0.76, [-1.53, s * 0.53, 0.48]],
      ],
    });
    col.addBoltedFlange(aftCurve.getPoint(0.40), aftCurve.getTangent(0.40), 0.038, 0.062, 0.022, 6);

    col.addSteppedSocket([-1.58, s * 0.327, 0.512], [0, 0, 1], 0.038, 0.058, 0.036);
    col.addHexNut('steelMachined', [-1.58, s * 0.356, 0.514], [0, 0, 1], 0.015, 0.014, 'goldMachined');
    col.addBox('valveDark', aftBlockPos, [0.13, 0.40, 0.13], 0.016);
    col.addBox('bronzeWarm', [-1.646, s * 0.327, 0.445], [0.016, 0.38, 0.11], 0.005);
    col.addBox('goldMachined', [-1.515, s * 0.327, 0.445], [0.014, 0.36, 0.10], 0.004);
    col.addServiceFitting([-1.58, s * 0.528, 0.445], [0, s, 0], 0.90);

    // Aft manifold -> 2 aft jets via braided steel hoses
    for (const id of (s > 0 ? ['rearLO', 'rearLI'] : ['rearRO', 'rearRI'])) {
      const jm = jetMeta[id];
      const yPort = jm.exitPos.y;
      const manOut = [-1.648, yPort, 0.445];
      col.addSteppedSocket([-1.635, yPort, 0.445], [-1, 0, 0], 0.024, 0.044, 0.034);
      const fp = jm.feedPort;
      const midX = (manOut[0] + fp.x) * 0.5;
      addBranch([manOut, [midX + 0.022, yPort + s * 0.010, 0.458], [midX - 0.022, yPort - s * 0.006, 0.452], [fp.x, fp.y, fp.z]], 0.019, { segs: 18, braided: true });
    }

    // Collector -> rear down jet
    const rearDownId = s > 0 ? 'liftRL' : 'liftRR';
    const jmRD = jetMeta[rearDownId];
    const rdHdrPos = [-0.855, s * 0.515, 0.445];
    col.addSteppedSocket([-0.74, s * 0.175, 0.255], [-0.45, s * 0.88, 0.15], 0.024, 0.042, 0.032);
    const rdBranch = addBranch([
      [-0.73, s * 0.17, 0.255], [-0.81, s * 0.35, 0.275], [-0.86, s * 0.49, 0.345], rdHdrPos,
    ], 0.024, { segs: 20, collars: [0.35], clamps: [[0.58, [-0.87, s * 0.455, 0.227]]] });
    col.addBoltedFlange(rdBranch.getPoint(0.75), rdBranch.getTangent(0.75), 0.024, 0.042, 0.018, 6);
    col.addBox('valveDark', rdHdrPos, [0.056, 0.056, 0.056], 0.010);
    const fpRD = jmRD.feedPort;
    addBranch([[rdHdrPos[0], rdHdrPos[1], rdHdrPos[2] + 0.022], [-0.895, s * 0.490, 0.532], [-0.938, s * 0.442, 0.525], [fpRD.x, fpRD.y, fpRD.z]], 0.018, { segs: 18, braided: true });

    // Collector -> longitudinal gold spine rail -> forward Y-splitter
    const splitPos = [0.71, s * 0.545, 0.262];
    col.addSteppedSocket([-0.63, s * 0.175, 0.255], [0.45, s * 0.89, 0], 0.026, 0.044, 0.032);
    addBranch([
      [-0.64, s * 0.17, 0.255], [-0.52, s * 0.495, 0.255], [-0.35, s * 0.545, 0.255],
      [0.00, s * 0.545, 0.255], [0.42, s * 0.545, 0.258], [0.66, s * 0.545, 0.262],
    ], 0.026, {
      segs: 28,
      collars: [0.18, 0.82],
      pilot: [[-0.50, s * 0.525, 0.278], [-0.25, s * 0.585, 0.278], [0.25, s * 0.585, 0.280], [0.65, s * 0.578, 0.282]],
      clamps: [[0.34, [-0.26, s * 0.545, 0.195]], [0.64, [0.30, s * 0.545, 0.195]]],
    });
    col.addBoltedFlange([-0.40, s * 0.545, 0.255], [1, 0, 0], 0.026, 0.046, 0.020, 6);
    col.addBox('valveDark', [0.00, s * 0.545, 0.255], [0.115, 0.082, 0.078], 0.012);
    col.addBoltedFlange([0.48, s * 0.545, 0.259], [1, 0, 0], 0.026, 0.046, 0.020, 6);
    col.addBox('valveDark', splitPos, [0.125, 0.105, 0.088], 0.014);
    col.addBox('goldMachined', [0.71, s * 0.598, 0.262], [0.092, 0.010, 0.062], 0.003);

    // Forward Y-splitter -> front down jet
    const frontDownId = s > 0 ? 'liftFL' : 'liftFR';
    const jmFD = jetMeta[frontDownId];
    const fdHdrPos = [0.835, s * 0.515, 0.452];
    col.addSteppedSocket([0.73, s * 0.525, 0.295], [0.42, -s * 0.14, 0.90], 0.023, 0.040, 0.030);
    const fdBranch = addBranch([
      [0.725, s * 0.530, 0.285], [0.775, s * 0.525, 0.365], [0.815, s * 0.520, 0.425], fdHdrPos,
    ], 0.023, { segs: 16, collars: [0.48] });
    col.addBoltedFlange(fdBranch.getPoint(0.65), fdBranch.getTangent(0.65), 0.023, 0.041, 0.018, 6);
    col.addBox('valveDark', fdHdrPos, [0.056, 0.056, 0.056], 0.010);
    const fpFD = jmFD.feedPort;
    addBranch([[fdHdrPos[0], fdHdrPos[1], fdHdrPos[2] + 0.022], [0.882, s * 0.488, 0.538], [0.935, s * 0.440, 0.530], [fpFD.x, fpFD.y, fpFD.z]], 0.018, { segs: 18, braided: true });

    // Forward Y-splitter -> lateral jet + front charge tie-in
    const sideId = s > 0 ? 'sideL' : 'sideR';
    const jmS = jetMeta[sideId];
    const latJuncPos = [1.735, s * 0.515, 0.265];
    col.addSteppedSocket([0.768, s * 0.545, 0.265], [1, 0, 0.14], 0.022, 0.039, 0.030);
    const latCurve = addBranch([
      [0.765, s * 0.545, 0.265], [1.00, s * 0.500, 0.305], [1.24, s * 0.425, 0.362],
      [1.48, s * 0.425, 0.358], [1.64, s * 0.480, 0.302], latJuncPos,
    ], 0.022, { segs: 26, collars: [0.25, 0.72], clamps: [[0.44, [1.19, s * 0.53, 0.22]], [0.78, [1.53, s * 0.53, 0.22]]] });
    col.addBoltedFlange(latCurve.getPoint(0.54), latCurve.getTangent(0.54), 0.022, 0.039, 0.018, 6);
    col.addBox('valveDark', latJuncPos, [0.078, 0.078, 0.074], 0.012);
    col.addServiceFitting([1.735, s * 0.515, 0.302], [0, 0, 1], 0.78);
    addBranch([[1.712, s * 0.515, 0.265], latJuncPos], 0.018, { segs: 6 });
    col.addBoltedFlange([1.718, s * 0.515, 0.265], [1, 0, 0], 0.018, 0.034, 0.014, 6);
    const fpS = jmS.feedPort;
    addBranch([[1.768, s * 0.528, 0.262], [1.812, s * 0.556, 0.256], [1.840, s * 0.592, 0.250], [fpS.x, fpS.y, fpS.z]], 0.015, { segs: 16, braided: true });
  }
}

export function createJetworkInternals() {
  const weave = createWeaveTextures(128);
  const materials = {};
  for (const [key, [color, metalness, roughness]] of Object.entries(PALETTE)) {
    const opts = { color, metalness, roughness };
    if (key === 'braidedSteel') {
      opts.map = weave.map;
      opts.roughnessMap = weave.roughnessMap;
      opts.bumpMap = weave.map;
      opts.bumpScale = 0.010;
    }
    if (key === 'innerLiner' || key === 'cavityDark') opts.side = T.DoubleSide;
    materials[key] = new T.MeshStandardMaterial(opts);
  }

  // Root placed in main scene CG frame (ground datum shifted down by -0.55 m).
  const root = new T.Group();
  root.name = 'JetworkSystem';
  root.position.z = -CG_Z_OFFSET;

  const portsCol = createCollector();
  const intCol = createCollector();
  addReservoirAndCharge(intCol);

  const jetMeta = {};
  const anchors = {};
  const zAxis = new T.Vector3(0, 0, 1);

  for (const spec of PORT_SPECS) {
    jetMeta[spec.id] = addJetAssemblySplit(portsCol, intCol, spec);
    const anchor = new T.Object3D();
    anchor.name = `JetAnchor_${spec.id}`;
    anchor.position.set(...spec.p);
    anchor.quaternion.setFromUnitVectors(zAxis, new T.Vector3(...spec.n).normalize());
    anchor.userData = {
      id: spec.id,
      index: spec.index,
      group: spec.group,
      side: spec.side,
      radius: spec.r,
      normal: [...spec.n],
      positionCG: [...spec.pCG],
    };
    root.add(anchor);
    anchors[spec.id] = anchor;
  }

  addGoldDistribution(intCol, jetMeta);

  const portsGroup = portsCol.buildMeshes(materials, 'JetworkPorts');
  const internalsGroup = intCol.buildMeshes(materials, 'JetworkInternals');
  internalsGroup.visible = false; // Hidden in exterior shell mode; shown in Cutaway mode
  root.add(portsGroup, internalsGroup);

  // Single InstancedMesh of 10 recessed nozzle glow rings driven by the 10 real jet speeds.
  // Zero external plumes, zero duplicate hardware.
  const glowGeo = new T.RingGeometry(0.26, 0.80, 24);
  const glowMat = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide });
  const glowMesh = new T.InstancedMesh(glowGeo, glowMat, PORT_SPECS.length);
  glowMesh.name = 'JetworkPortGlow';
  const dummy = new T.Object3D(), nv = new T.Vector3(), pv = new T.Vector3();
  PORT_SPECS.forEach((spec, i) => {
    nv.fromArray(spec.n).normalize();
    pv.fromArray(spec.p);
    dummy.quaternion.setFromUnitVectors(zAxis, nv);
    // Recessed 6 mm inside the nozzle lip so it reads cleanly inside the machined bell
    dummy.position.copy(pv).addScaledVector(nv, -0.006);
    dummy.scale.set(spec.r * 0.92, spec.r * 0.92, spec.r * 0.92);
    dummy.updateMatrix();
    glowMesh.setMatrixAt(i, dummy.matrix);
  });
  glowMesh.instanceMatrix.needsUpdate = true;
  glowMesh.computeBoundingSphere();
  root.add(glowMesh);

  const col = new T.Color();
  const levels = new Float32Array(10);
  let cutawayOn = false;
  let disposed = false;

  function updateJets(speeds) {
    if (disposed) return;
    for (let i = 0; i < 10; i++) {
      const spec = PORT_SPECS[i];
      const raw = speeds && (Array.isArray(speeds) || ArrayBuffer.isView(speeds)) ? speeds[i] : 0;
      const s = Number(raw);
      const k = Number.isFinite(s) && s > 0 ? Math.min(1, s / spec.maxSpeed) : 0;
      levels[i] = k;
      col.setRGB(spec.tint[0] * k, spec.tint[1] * k, spec.tint[2] * k);
      glowMesh.setColorAt(i, col);
    }
    if (glowMesh.instanceColor) glowMesh.instanceColor.needsUpdate = true;
  }
  updateJets(null);

  function setCutaway(on) {
    if (disposed) return;
    cutawayOn = !!on;
    internalsGroup.visible = cutawayOn;
    // In cutaway mode, use subtle additive interior glow so the detailed brass/steel lip remains legible
    glowMat.transparent = cutawayOn;
    glowMat.depthWrite = !cutawayOn;
    glowMat.blending = cutawayOn ? T.AdditiveBlending : T.NormalBlending;
    glowMat.needsUpdate = true;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    const geos = new Set();
    root.traverse((o) => { if (o.geometry) geos.add(o.geometry); });
    glowMesh.dispose();
    geos.forEach((g) => g.dispose());
    for (const m of Object.values(materials)) m.dispose();
    glowMat.dispose();
    weave.map.dispose();
    weave.roughnessMap.dispose();
    if (root.parent) root.parent.remove(root);
  }

  return {
    root,
    portsGroup,
    internalsGroup,
    glowMesh,
    anchors,
    updateJets,
    setCutaway,
    getLevels: () => Array.from(levels),
    dispose,
  };
}
