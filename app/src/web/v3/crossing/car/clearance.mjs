// Real BufferGeometry clearance refinements for Track D painted Crossing vehicle.
// Operates strictly in CG world frame (+X forward, +Y left, +Z up, tires at z = -0.55 m)
// and transforms edited/added geometry back into each target mesh's local space.
// Zero extra dependencies: imports only 'three' and 'three/addons/utils/BufferGeometryUtils.js'.

import * as T from '@local/web/node_modules/three/build/three.module.js';
import { mergeGeometries } from '@local/web/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';

const BOTTOM_PORTS = [
  { id: 'liftFL', x:  0.94, y:  0.415, z: -0.455, r: 0.133 },
  { id: 'liftFR', x:  0.94, y: -0.415, z: -0.455, r: 0.133 },
  { id: 'liftRL', x: -0.94, y:  0.415, z: -0.455, r: 0.133 },
  { id: 'liftRR', x: -0.94, y: -0.415, z: -0.455, r: 0.133 },
];

const REAR_PORTS = [
  { id: 'rearLO', x: -2.143, y:  0.484, z: -0.105, r: 0.115 },
  { id: 'rearLI', x: -2.143, y:  0.170, z: -0.105, r: 0.115 },
  { id: 'rearRI', x: -2.143, y: -0.170, z: -0.105, r: 0.115 },
  { id: 'rearRO', x: -2.143, y: -0.484, z: -0.105, r: 0.115 },
];

const SIDE_PORTS = [
  { id: 'sideL', sign:  1, x: 1.84, y:  0.864, z: -0.300, r: 0.076 },
  { id: 'sideR', sign: -1, x: 1.84, y: -0.864, z: -0.300, r: 0.076 },
];

// Tuned physical clearance parameters (metres)
const REAR_DIFFUSER_MAX_Z = -0.255;    // 35 mm below rear bell bottom (-0.220)
const REAR_DIFFUSER_MIN_X = -2.108;    // 35 mm forward of rear bell exit (-2.143)
const REAR_VALANCE_HOLE_R = 0.064;     // clears inner bell bore (0.036 m) while staying inside outer sleeve (0.067 m) -> zero leak
const BOTTOM_PAN_HOLE_R = 0.146;       // 13 mm radial clearance outside 0.133 m bell lip
const BOTTOM_CARPET_HOLE_R = 0.092;    // underside-only throat clearance below cabin carpet
const BOTTOM_CRADLE_INNER_R = 0.150;   // 17 mm radial clearance around bottom bell
const BOTTOM_CRADLE_OUTER_R = 0.178;
const BOTTOM_CRADLE_Z0 = -0.448;       // 7 mm recessed above bottom exit lip (-0.455)
const BOTTOM_CRADLE_Z1 = -0.422;
const SIDE_APERTURE_R = 0.084;         // 8 mm clean reveal around 0.076 m side bell lip
const SIDE_RIM_OUTER_R = 0.095;        // aft edge at x = 1.745 (45 mm clear of front tire)

const LEGACY_REAR_PROTECTORS = new Set([
  'Diffuser_brightwork',
  'Diffuser_brightwork001',
  'Diffuser001_1',
  'Diffuser001_2',
  'Outlet_sleeve',
  'Outlet_sleeve001',
  'Outlet_sleeve002',
  'Outlet_sleeve003',
]);

// --- Triangle extraction, clipping, and rebuild helpers ---

function extractWorldTriangles(mesh) {
  const geo = mesh.geometry;
  if (!geo || !geo.attributes.position) return { tris: [], hasUv: false };
  const posAttr = geo.attributes.position;
  const normAttr = geo.attributes.normal;
  const uvAttr = geo.attributes.uv;
  const hasUv = !!uvAttr;
  const idx = geo.index;
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(posAttr.count / 3);
  const matW = mesh.matrixWorld;
  const normMat = new T.Matrix3().getNormalMatrix(matW);

  const verts = new Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) {
    const p = new T.Vector3().fromBufferAttribute(posAttr, i).applyMatrix4(matW);
    const n = normAttr
      ? new T.Vector3().fromBufferAttribute(normAttr, i).applyMatrix3(normMat).normalize()
      : new T.Vector3(0, 0, 1);
    const uv = hasUv ? [uvAttr.getX(i), uvAttr.getY(i)] : null;
    verts[i] = { p, n, uv };
  }

  const tris = new Array(triCount);
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    const a = verts[i0], b = verts[i1], c = verts[i2];
    tris[t] = [
      { p: a.p.clone(), n: a.n.clone(), uv: a.uv ? [a.uv[0], a.uv[1]] : null },
      { p: b.p.clone(), n: b.n.clone(), uv: b.uv ? [b.uv[0], b.uv[1]] : null },
      { p: c.p.clone(), n: c.n.clone(), uv: c.uv ? [c.uv[0], c.uv[1]] : null },
    ];
  }
  return { tris, hasUv };
}

function lerpVert(a, b, t) {
  const p = new T.Vector3().lerpVectors(a.p, b.p, t);
  const n = new T.Vector3().lerpVectors(a.n, b.n, t);
  if (n.lengthSq() > 1e-12) n.normalize();
  else n.copy(a.n);
  const uv = a.uv && b.uv ? [a.uv[0] + (b.uv[0] - a.uv[0]) * t, a.uv[1] + (b.uv[1] - a.uv[1]) * t] : null;
  return { p, n, uv };
}

// Sutherland-Hodgman clip of a convex polygon against half-space: dot(n, p) <= d.
function clipPolyHalfSpace(poly, nx, ny, nz, d) {
  if (!poly.length) return [];
  const out = [];
  const evalDist = (v) => v.p.x * nx + v.p.y * ny + v.p.z * nz - d;
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const next = poly[(i + 1) % poly.length];
    const dc = evalDist(cur);
    const dn = evalDist(next);
    const inC = dc <= 1e-7;
    const inN = dn <= 1e-7;
    if (inC) out.push(cur);
    if (inC !== inN) {
      const denom = dc - dn;
      const t = Math.abs(denom) > 1e-12 ? T.MathUtils.clamp(dc / denom, 0, 1) : 0.5;
      out.push(lerpVert(cur, next, t));
    }
  }
  return out;
}

function clipTriangleByPlanes(tri, planes) {
  let poly = tri;
  for (const [nx, ny, nz, d] of planes) {
    poly = clipPolyHalfSpace(poly, nx, ny, nz, d);
    if (poly.length < 3) return [];
  }
  const out = [];
  for (let i = 1; i < poly.length - 1; i++) {
    const a = poly[0], b = poly[i], c = poly[i + 1];
    const e1 = b.p.clone().sub(a.p);
    const e2 = c.p.clone().sub(a.p);
    if (e1.cross(e2).lengthSq() > 1e-14) out.push([a, b, c]);
  }
  return out;
}

// Build indexed BufferGeometry in target mesh's local space from world-space triangles.
function buildLocalGeometry(tris, meshWorldMat, hasUv, keepUv = true) {
  const invMat = meshWorldMat.clone().invert();
  const invNormMat = new T.Matrix3().getNormalMatrix(invMat);
  const count = tris.length * 3;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const useUv = hasUv && keepUv;
  const uvs = useUv ? new Float32Array(count * 2) : null;
  const indices = new Uint32Array(count);
  const vTmp = new T.Vector3();
  const nTmp = new T.Vector3();

  let vi = 0;
  for (const [a, b, c] of tris) {
    for (const v of [a, b, c]) {
      vTmp.copy(v.p).applyMatrix4(invMat);
      nTmp.copy(v.n).applyMatrix3(invNormMat);
      if (nTmp.lengthSq() > 1e-12) nTmp.normalize();
      positions[vi * 3] = vTmp.x;
      positions[vi * 3 + 1] = vTmp.y;
      positions[vi * 3 + 2] = vTmp.z;
      normals[vi * 3] = nTmp.x;
      normals[vi * 3 + 1] = nTmp.y;
      normals[vi * 3 + 2] = nTmp.z;
      if (useUv) {
        uvs[vi * 2] = v.uv ? v.uv[0] : 0;
        uvs[vi * 2 + 1] = v.uv ? v.uv[1] : 0;
      }
      indices[vi] = vi;
      vi++;
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.BufferAttribute(normals, 3));
  if (useUv) geo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  geo.setIndex(new T.BufferAttribute(indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function normalizeForMerge(geo, wantUv = false) {
  for (const attr of Object.keys(geo.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && !(wantUv && attr === 'uv')) {
      geo.deleteAttribute(attr);
    }
  }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (wantUv && !geo.attributes.uv) {
    geo.setAttribute('uv', new T.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  }
  if (!geo.index) {
    const n = geo.attributes.position.count;
    const arr = new Uint32Array(n);
    for (let i = 0; i < n; i++) arr[i] = i;
    geo.setIndex(new T.BufferAttribute(arr, 1));
  } else if (!(geo.index.array instanceof Uint32Array)) {
    geo.setIndex(new T.BufferAttribute(Uint32Array.from(geo.index.array), 1));
  }
  return geo;
}

// Group world triangles into welded connected components (0.5 mm weld tolerance).
function splitWorldComponents(tris) {
  const vKey = new Map();
  let nextId = 0;
  const triVIds = new Array(tris.length);
  for (let t = 0; t < tris.length; t++) {
    const ids = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const p = tris[t][k].p;
      const key = `${Math.round(p.x * 2000)},${Math.round(p.y * 2000)},${Math.round(p.z * 2000)}`;
      let id = vKey.get(key);
      if (id === undefined) { id = nextId++; vKey.set(key, id); }
      ids[k] = id;
    }
    triVIds[t] = ids;
  }
  const parent = new Int32Array(nextId);
  for (let i = 0; i < nextId; i++) parent[i] = i;
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const unite = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  for (const [a, b, c] of triVIds) { unite(a, b); unite(b, c); }

  const compMap = new Map();
  for (let t = 0; t < tris.length; t++) {
    const r = find(triVIds[t][0]);
    let comp = compMap.get(r);
    if (!comp) {
      comp = { tris: [], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      compMap.set(r, comp);
    }
    comp.tris.push(tris[t]);
    for (const v of tris[t]) {
      const p = v.p;
      if (p.x < comp.min[0]) comp.min[0] = p.x;
      if (p.y < comp.min[1]) comp.min[1] = p.y;
      if (p.z < comp.min[2]) comp.min[2] = p.z;
      if (p.x > comp.max[0]) comp.max[0] = p.x;
      if (p.y > comp.max[1]) comp.max[1] = p.y;
      if (p.z > comp.max[2]) comp.max[2] = p.z;
    }
  }
  return [...compMap.values()];
}

// --- Exact circular cylinder cutout in world triangles ---

function get2D(p, axis) {
  if (axis === 'z') return [p.x, p.y, p.z];
  if (axis === 'x') return [p.y, p.z, p.x];
  return [p.x, p.z, p.y];
}

// Exact parameter t in (0, 1) where segment a->b crosses circle (u-cu)^2 + (v-cv)^2 = r^2.
function segmentCircleRoot(a, b, axis, cu, cv, r) {
  const [ax, ay] = get2D(a.p, axis);
  const [bx, by] = get2D(b.p, axis);
  const dx = bx - ax, dy = by - ay;
  const fx = ax - cu, fy = ay - cv;
  const A = dx * dx + dy * dy;
  if (A < 1e-14) return 0.5;
  const B = 2 * (fx * dx + fy * dy);
  const C = fx * fx + fy * fy - r * r;
  const disc = Math.max(0, B * B - 4 * A * C);
  const sq = Math.sqrt(disc);
  const t1 = (-B - sq) / (2 * A);
  const t2 = (-B + sq) / (2 * A);
  if (t1 >= -1e-6 && t1 <= 1 + 1e-6) return T.MathUtils.clamp(t1, 0, 1);
  if (t2 >= -1e-6 && t2 <= 1 + 1e-6) return T.MathUtils.clamp(t2, 0, 1);
  return 0.5;
}

// Distance squared from circle center to 2D segment ab.
function segDistSq2D(a, b, axis, cu, cv) {
  const [ax, ay] = get2D(a.p, axis);
  const [bx, by] = get2D(b.p, axis);
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 1e-14) t = T.MathUtils.clamp(((cu - ax) * dx + (cv - ay) * dy) / lenSq, 0, 1);
  const px = ax + dx * t - cu, py = ay + dy * t - cv;
  return px * px + py * py;
}

function pointInTri2D(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = (d1 < 0) || (d2 < 0) || (d3 < 0);
  const hasPos = (d1 > 0) || (d2 > 0) || (d3 > 0);
  return !(hasNeg && hasPos);
}

// Subtract a circular cylinder (center (cu, cv), radius r, active along-axis slab [minA, maxA])
// from a list of world triangles, preserving smooth circular cut boundaries.
function subtractCircleFromTris(tris, { axis, cu, cv, r, minAlong, maxAlong }) {
  const r2 = r * r;
  const out = [];

  const processTri = (tri, depth) => {
    const [a, b, c] = tri;
    const [au, av, aa] = get2D(a.p, axis);
    const [bu, bv, ba] = get2D(b.p, axis);
    const [cu2, cv2, ca] = get2D(c.p, axis);

    // Check active axial slab
    const triMinA = Math.min(aa, ba, ca);
    const triMaxA = Math.max(aa, ba, ca);
    if (triMaxA < minAlong || triMinA > maxAlong) {
      out.push(tri);
      return;
    }

    // Fast AABB reject in 2D
    const minU = Math.min(au, bu, cu2), maxU = Math.max(au, bu, cu2);
    const minV = Math.min(av, bv, cv2), maxV = Math.max(av, bv, cv2);
    if (maxU < cu - r || minU > cu + r || maxV < cv - r || minV > cv + r) {
      out.push(tri);
      return;
    }

    const da2 = (au - cu) ** 2 + (av - cv) ** 2;
    const db2 = (bu - cu) ** 2 + (bv - cv) ** 2;
    const dc2 = (cu2 - cu) ** 2 + (cv2 - cv) ** 2;
    const inA = da2 < r2 - 1e-7;
    const inB = db2 < r2 - 1e-7;
    const inC = dc2 < r2 - 1e-7;

    if (inA && inB && inC) {
      // Completely inside hole -> discard
      return;
    }

    if (!inA && !inB && !inC) {
      // Check whether any edge chord crosses the circle or circle center lies inside large triangle
      const e0 = segDistSq2D(a, b, axis, cu, cv) < r2 - 1e-7;
      const e1 = segDistSq2D(b, c, axis, cu, cv) < r2 - 1e-7;
      const e2 = segDistSq2D(c, a, axis, cu, cv) < r2 - 1e-7;
      const containsCenter = pointInTri2D(cu, cv, au, av, bu, bv, cu2, cv2);
      if (!e0 && !e1 && !e2 && !containsCenter) {
        out.push(tri);
        return;
      }
      if (depth >= 4) {
        // Fine enough: keep only if centroid is outside
        const mu = (au + bu + cu2) / 3 - cu, mv = (av + bv + cv2) / 3 - cv;
        if (mu * mu + mv * mv >= r2 - 1e-6) out.push(tri);
        return;
      }
      // Subdivide into 4 sub-triangles (1-to-4 midpoint split) so large triangles conform cleanly
      const mab = lerpVert(a, b, 0.5);
      const mbc = lerpVert(b, c, 0.5);
      const mca = lerpVert(c, a, 0.5);
      processTri([a, mab, mca], depth + 1);
      processTri([mab, b, mbc], depth + 1);
      processTri([mca, mbc, c], depth + 1);
      processTri([mab, mbc, mca], depth + 1);
      return;
    }

    // Triangle straddles circle: subdivide once more if edges are long (> 16 mm) so boundary arc is silky smooth
    const maxEdgeSq = Math.max(
      a.p.distanceToSquared(b.p),
      b.p.distanceToSquared(c.p),
      c.p.distanceToSquared(a.p),
    );
    if (depth < 3 && maxEdgeSq > 0.016 * 0.016) {
      const mab = lerpVert(a, b, 0.5);
      const mbc = lerpVert(b, c, 0.5);
      const mca = lerpVert(c, a, 0.5);
      processTri([a, mab, mca], depth + 1);
      processTri([mab, b, mbc], depth + 1);
      processTri([mca, mbc, c], depth + 1);
      processTri([mab, mbc, mca], depth + 1);
      return;
    }

    // Exact split along circle intersection roots
    const verts = [a, b, c];
    const inside = [inA, inB, inC];
    const inCount = (inA ? 1 : 0) + (inB ? 1 : 0) + (inC ? 1 : 0);

    if (inCount === 2) {
      // 1 vertex outside -> keep 1 clipped triangle
      const oi = inside.findIndex((f) => !f);
      const vO = verts[oi], v1 = verts[(oi + 1) % 3], v2 = verts[(oi + 2) % 3];
      const p1 = lerpVert(vO, v1, segmentCircleRoot(vO, v1, axis, cu, cv, r));
      const p2 = lerpVert(vO, v2, segmentCircleRoot(vO, v2, axis, cu, cv, r));
      out.push([vO, p1, p2]);
    } else {
      // 1 vertex inside, 2 vertices outside -> keep 2 clipped triangles (quad outside)
      const ii = inside.findIndex((f) => f);
      const vI = verts[ii], v1 = verts[(ii + 1) % 3], v2 = verts[(ii + 2) % 3];
      const p1 = lerpVert(vI, v1, segmentCircleRoot(vI, v1, axis, cu, cv, r));
      const p2 = lerpVert(vI, v2, segmentCircleRoot(vI, v2, axis, cu, cv, r));
      out.push([p1, v1, v2]);
      out.push([p1, v2, p2]);
    }
  };

  for (const tri of tris) processTri(tri, 0);
  return out;
}

function replaceMeshGeometry(mesh, newGeo, createdGeos) {
  const old = mesh.geometry;
  mesh.geometry = newGeo;
  if (old) old.dispose();
  if (createdGeos) createdGeos.push(newGeo);
}

// --- Procedural world-space builders (converted cleanly to target parent local space) ---

function worldGeoToLocal(geo, targetMatrixWorld) {
  const inv = targetMatrixWorld.clone().invert();
  geo.applyMatrix4(inv);
  return normalizeForMerge(geo, false);
}

// Build a clean chamfered box in world CG space.
function makeWorldBox(x0, x1, y0, y1, z0, z1) {
  const geo = new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  geo.translate((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
  return geo;
}

// Build an extruded rectangular-section swept tube along a 3D polyline in CG space.
function makeWorldBeamSweep(points, width, height) {
  const vecs = points.map((p) => new T.Vector3(...p));
  const curve = new T.CatmullRomCurve3(vecs, false, 'centripetal', 0.25);
  const segs = Math.max(10, (points.length - 1) * 6);
  const pts = curve.getPoints(segs);
  const up = new T.Vector3(0, 0, 1);
  const hw = width * 0.5, hh = height * 0.5;
  const ch = Math.min(hw, hh) * 0.25;
  // 8-point chamfered rectangular profile in (right, up) plane
  const profile = [
    [-hw + ch, -hh], [hw - ch, -hh],
    [hw, -hh + ch], [hw, hh - ch],
    [hw - ch, hh], [-hw + ch, hh],
    [-hw, hh - ch], [-hw, -hh + ch],
  ];
  const pn = profile.length;
  const positions = [];
  const indices = [];

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const t = i === 0
      ? pts[1].clone().sub(pts[0]).normalize()
      : i === pts.length - 1
        ? pts[i].clone().sub(pts[i - 1]).normalize()
        : pts[i + 1].clone().sub(pts[i - 1]).normalize();
    const right = new T.Vector3().crossVectors(t, up).normalize();
    const locUp = new T.Vector3().crossVectors(right, t).normalize();
    for (const [pu, pv] of profile) {
      positions.push(
        p.x + right.x * pu + locUp.x * pv,
        p.y + right.y * pu + locUp.y * pv,
        p.z + right.z * pu + locUp.z * pv,
      );
    }
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const row0 = i * pn, row1 = (i + 1) * pn;
    for (let j = 0; j < pn; j++) {
      const jn = (j + 1) % pn;
      const a = row0 + j, b = row0 + jn, c = row1 + jn, d = row1 + j;
      indices.push(a, c, b, a, d, c);
    }
  }
  // End caps
  const capStartCenter = positions.length / 3;
  positions.push(pts[0].x, pts[0].y, pts[0].z);
  for (let j = 0; j < pn; j++) indices.push(capStartCenter, j, (j + 1) % pn);
  const lastRow = (pts.length - 1) * pn;
  const capEndCenter = positions.length / 3;
  const pEnd = pts[pts.length - 1];
  positions.push(pEnd.x, pEnd.y, pEnd.z);
  for (let j = 0; j < pn; j++) indices.push(capEndCenter, lastRow + ((j + 1) % pn), lastRow + j);

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Build a machined chamfered circular structural cradle ring around a bottom jet (Z-axis).
function makeBottomRingGeo(cx, cy, rIn, rOut, z0, z1, segs = 32, chamfer = 0.004) {
  const ch = Math.min(chamfer, (rOut - rIn) * 0.3, (z1 - z0) * 0.3);
  // LatheGeometry revolves around +Y; we'll rotate +Y -> +Z afterwards.
  const loop = [
    new T.Vector2(rIn + ch, z0),
    new T.Vector2(rOut - ch, z0),
    new T.Vector2(rOut, z0 + ch),
    new T.Vector2(rOut, z1 - ch),
    new T.Vector2(rOut - ch, z1),
    new T.Vector2(rIn + ch, z1),
    new T.Vector2(rIn, z1 - ch),
    new T.Vector2(rIn, z0 + ch),
    new T.Vector2(rIn + ch, z0),
  ];
  const geo = new T.LatheGeometry(loop, segs);
  geo.rotateX(Math.PI / 2); // +Y -> +Z
  geo.translate(cx, cy, 0);
  geo.computeVertexNormals();
  return geo;
}

// Sample smooth outer flank surface |y|(x, z) on unmodified Body002 + Body002_2 + Splitter,
// ignoring the misaligned recessed pocket Body002_3 (< 0.835 m).
function sampleSmoothFlankSurface(sideSign, flankMeshes, port) {
  const rc = new T.Raycaster();
  const N = 48;
  const rawOuter = new Float64Array(N);
  const rawInner = new Float64Array(N);
  const validOuter = new Uint8Array(N);
  const validInner = new Uint8Array(N);

  const probe = (x, z) => {
    rc.set(new T.Vector3(x, sideSign * 1.45, z), new T.Vector3(0, -sideSign, 0));
    const hits = rc.intersectObjects(flankMeshes, false);
    for (const h of hits) {
      const ay = Math.abs(h.point.y);
      if (ay >= 0.835 && ay <= 0.99) return ay;
    }
    return null;
  };

  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2;
    const c = Math.cos(th), s = Math.sin(th);
    const yOut = probe(port.x + SIDE_RIM_OUTER_R * c, port.z + SIDE_RIM_OUTER_R * s);
    const yIn = probe(port.x + SIDE_APERTURE_R * c, port.z + SIDE_APERTURE_R * s);
    if (yOut !== null) { rawOuter[i] = yOut; validOuter[i] = 1; }
    if (yIn !== null) { rawInner[i] = yIn; validInner[i] = 1; }
  }

  // Fill any missing samples (over the legacy recessed vent notch) by smooth angular interpolation
  const fillAndSmooth = (arr, valid) => {
    const filled = Float64Array.from(arr);
    for (let i = 0; i < N; i++) {
      if (valid[i]) continue;
      let prev = -1, next = -1, dPrev = 0, dNext = 0;
      for (let k = 1; k < N; k++) {
        const ip = (i - k + N) % N;
        if (valid[ip]) { prev = ip; dPrev = k; break; }
      }
      for (let k = 1; k < N; k++) {
        const inx = (i + k) % N;
        if (valid[inx]) { next = inx; dNext = k; break; }
      }
      if (prev >= 0 && next >= 0) {
        filled[i] = (arr[prev] * dNext + arr[next] * dPrev) / (dPrev + dNext);
      } else {
        // Fallback linear fender taper matching measured flank profile
        const th = (i / N) * Math.PI * 2;
        const x = port.x + SIDE_APERTURE_R * Math.cos(th);
        filled[i] = 0.905 - 0.43 * (x - 1.84);
      }
    }
    // 2 passes of gentle 3-tap periodic smoothing for crisp continuous bezel highlight
    let cur = filled;
    for (let pass = 0; pass < 2; pass++) {
      const nxt = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const im = (i - 1 + N) % N, ip = (i + 1) % N;
        nxt[i] = 0.25 * cur[im] + 0.50 * cur[i] + 0.25 * cur[ip];
      }
      cur = nxt;
    }
    return cur;
  };

  return {
    N,
    yOuter: fillAndSmooth(rawOuter, validOuter),
    yInner: fillAndSmooth(rawInner, validInner),
  };
}

// Build conformal sculpted outer bezel + watertight recessed throat liner + inner metallic trim ring
// around a side jet in CG world space.
function buildSideApertureGeos(port, surface) {
  const { N, yOuter, yInner } = surface;
  const s = port.sign;

  // Build closed loft from cross-section stations (r, y_of_theta) around the full 360° circle
  const buildLoft = (stations) => {
    const M = stations.length;
    const positions = [];
    const indices = [];
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < N; i++) {
        const th = (i / N) * Math.PI * 2;
        const [r, y] = stations[j](i, th);
        positions.push(port.x + r * Math.cos(th), s * y, port.z + r * Math.sin(th));
      }
    }
    for (let j = 0; j < M - 1; j++) {
      const r0 = j * N, r1 = (j + 1) * N;
      for (let i = 0; i < N; i++) {
        const inx = (i + 1) % N;
        const a = r0 + i, b = r0 + inx, c = r1 + inx, d = r1 + i;
        // Outward winding depends on side sign (+Y vs -Y)
        if (s > 0) indices.push(a, c, b, a, d, c);
        else indices.push(a, b, c, a, c, d);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  // 1. Dark sculpted outer bezel collar + recessed conical throat liner sealing tightly to bell sleeve
  //    Inner liner starts at r=0.084 at curved fender skin, tapers smoothly to r=0.0745 at |y|=0.840
  //    (24 mm inboard of the |y|=0.864 machined gold lip -> zero obstruction, zero light leak).
  const bezelAndLiner = buildLoft([
    // Seated tightly behind/around outer rim flange inside the cut skin edge
    (i) => [SIDE_RIM_OUTER_R + 0.002, Math.max(0.850, yOuter[i] - 0.006)],
    // Outer flush rim toe resting cleanly on the curved fender
    (i) => [SIDE_RIM_OUTER_R, Math.max(0.858, yOuter[i] + 0.0005)],
    // Rounded outer bevel shoulder proud by 3.2 mm
    (i) => [SIDE_RIM_OUTER_R - 0.0035, Math.max(0.866, yOuter[i] + 0.0032)],
    // Inner lip crest at aperture radius
    (i) => [SIDE_APERTURE_R + 0.0025, Math.max(0.868, yInner[i] + 0.0030)],
    // Rounded turn into aperture bore
    (i) => [SIDE_APERTURE_R, Math.max(0.866, yInner[i] + 0.0002)],
    // Mid-depth recessed duct wall (clears 0.076 m nozzle lip with wide reveal)
    (i) => [0.0805, Math.max(0.856, (Math.max(0.866, yInner[i]) + 0.856) * 0.5)],
    // Seating collar tucked behind |y|=0.864 lip around dark outer sleeve (r=0.076)
    () => [0.0765, 0.856],
    // Tightly closed inner sleeve seat (|y|=0.838, r=0.0735 inside nozzle sleeve overlap)
    () => [0.0735, 0.838],
    // Return backing cuff outward to seal completely behind skin against any angle leakage
    () => [SIDE_RIM_OUTER_R + 0.002, 0.838],
    (i) => [SIDE_RIM_OUTER_R + 0.002, Math.max(0.850, yOuter[i] - 0.006)],
  ]);

  // 2. Subtle crisp metallic chamfer accent ring framing the inner edge of the aperture lip
  const accentRing = buildLoft([
    (i) => [SIDE_APERTURE_R + 0.0042, Math.max(0.866, yInner[i] + 0.0022)],
    (i) => [SIDE_APERTURE_R + 0.0022, Math.max(0.868, yInner[i] + 0.0038)],
    (i) => [SIDE_APERTURE_R + 0.0004, Math.max(0.867, yInner[i] + 0.0033)],
    (i) => [SIDE_APERTURE_R - 0.0002, Math.max(0.865, yInner[i] + 0.0012)],
    (i) => [SIDE_APERTURE_R + 0.0012, Math.max(0.864, yInner[i] - 0.0004)],
    (i) => [SIDE_APERTURE_R + 0.0042, Math.max(0.866, yInner[i] + 0.0022)],
  ]);

  return { bezelAndLiner, accentRing };
}

// --- Main entry point ---

export function applyJetClearance(gltfScene, createdGeos = []) {
  gltfScene.updateMatrixWorld(true);

  const byName = (name) => {
    let found = null;
    gltfScene.traverse((o) => { if (!found && o.name === name) found = o; });
    return found;
  };

  const bodyPaint = byName('Body002');
  const bodyBlack = byName('Body002_2');
  const bodyUnder = byName('Body002_3');
  const splitter = byName('Splitter');
  const diffuserMain = byName('Diffuser001');
  const under1 = byName('Underbody_1');
  const under2 = byName('Underbody_2');
  const under3 = byName('Underbody_3');
  const footpan = byName('Footpan');
  const firewall = byName('Firewall');

  const stats = {
    rearRemovedMeshes: [],
    rearClippedTrisBefore: 0,
    rearClippedTrisAfter: 0,
    underbodyMetalTrisBefore: 0,
    underbodyMetalTrisAfter: 0,
    sideBezelTrisAdded: 0,
  };

  // =========================================================================
  // 0. Sample unmodified outer flank surfaces BEFORE cutting side apertures
  // =========================================================================
  const flankProbeMeshes = [bodyPaint, bodyBlack, splitter].filter(Boolean);
  const sideSurfaces = SIDE_PORTS.map((port) => ({
    port,
    surface: sampleSmoothFlankSurface(port.sign, flankProbeMeshes, port),
  }));

  // =========================================================================
  // 1. REAR JETS: Remove protruding protectors & legacy dummy exhausts;
  //    reshape Diffuser001 cleanly below z = -0.255 and forward of x = -2.108
  // =========================================================================
  const toRemove = [];
  gltfScene.traverse((o) => {
    if (LEGACY_REAR_PROTECTORS.has(o.name)) toRemove.push(o);
  });
  for (const node of toRemove) {
    stats.rearRemovedMeshes.push(node.name);
    if (node.parent) node.parent.remove(node);
    if (node.geometry) node.geometry.dispose();
  }

  if (diffuserMain && diffuserMain.isMesh) {
    const { tris, hasUv } = extractWorldTriangles(diffuserMain);
    stats.rearClippedTrisBefore = tris.length;
    const comps = splitWorldComponents(tris);
    const keptTris = [];

    for (const c of comps) {
      const [minX, minY, minZ] = c.min;
      const [maxX, maxY, maxZ] = c.max;
      // #6 protruding protector shelf (X[-2.190,-1.980] Z[-0.150,-0.135]) -> remove
      if (minZ > -0.165 && maxZ < -0.120 && minX < -2.15) continue;
      // #0 tall rear wall with legacy 4-pipe cutouts (X[-2.160,-2.000] Y[-0.62,0.62] Z[-0.33,-0.15])
      // -> replaced below with solid watertight lower diffuser housing (Z[-0.332,-0.255] X[-2.108,-1.995])
      if (minX < -2.14 && maxX < -1.98 && minY < -0.58 && maxY > 0.58 && minZ > -0.35 && maxZ > -0.18) continue;
      // #7 underbody aero ramp (X[-2.001,-1.549] Z[-0.436,-0.329]) -> keep untouched
      if (minX > -2.02 && maxZ < -0.30) {
        keptTris.push(...c.tris);
        continue;
      }
      // #1..#5 five vertical diffuser strake fins -> clip strictly to z <= -0.255 and x >= -2.108
      if (maxY - minY < 0.04 && minX < -2.10) {
        for (const tri of c.tris) {
          keptTris.push(...clipTriangleByPlanes(tri, [
            [0, 0, 1, REAR_DIFFUSER_MAX_Z],   // z <= -0.255
            [-1, 0, 0, -REAR_DIFFUSER_MIN_X], // x >= -2.108
          ]));
        }
        continue;
      }
      // #8, #9 outer diffuser side cheeks (|y| in [0.613, 0.787]) -> clip aft protrusion to x >= -2.108
      // and tuck inner-upper edge cleanly clear of outer rear bells
      for (const tri of c.tris) {
        keptTris.push(...clipTriangleByPlanes(tri, [
          [-1, 0, 0, -REAR_DIFFUSER_MIN_X], // x >= -2.108
        ]));
      }
    }

    const baseGeo = buildLocalGeometry(keptTris, diffuserMain.matrixWorld, hasUv, false);
    // Add solid lower diffuser bulkhead + recessed horizontal deck cap cleanly under the 4 rear bells
    const capDeck = worldGeoToLocal(
      makeWorldBox(REAR_DIFFUSER_MIN_X, -1.995, -0.625, 0.625, -0.332, REAR_DIFFUSER_MAX_Z),
      diffuserMain.matrixWorld,
    );
    const merged = mergeGeometries([normalizeForMerge(baseGeo, false), capDeck], false);
    baseGeo.dispose();
    capDeck.dispose();
    if (merged) {
      stats.rearClippedTrisAfter = merged.index.count / 3;
      replaceMeshGeometry(diffuserMain, merged, createdGeos);
    }
  }

  // =========================================================================
  // 2. UNDERSIDE JETS: Cut clean circular pan apertures + underside-only
  //    carpet relief; reshape Underbody_2 ladder frames with circular cradles,
  //    swept inboard doglegs & outboard gussets; clear colliding legacy pipes
  // =========================================================================
  const bottomPanHoles = BOTTOM_PORTS.map((p) => ({
    axis: 'z', cu: p.x, cv: p.y, r: BOTTOM_PAN_HOLE_R, minAlong: -0.50, maxAlong: -0.390,
  }));

  // 2a. Underbody_1 belly pan: cut circular apertures + add sealed recessed pan-to-nozzle collars
  if (under1 && under1.isMesh) {
    const { tris, hasUv } = extractWorldTriangles(under1);
    let cutTris = tris;
    for (const hole of bottomPanHoles) cutTris = subtractCircleFromTris(cutTris, hole);
    const baseGeo = buildLocalGeometry(cutTris, under1.matrixWorld, hasUv, false);
    const parts = [normalizeForMerge(baseGeo, false)];
    for (const p of BOTTOM_PORTS) {
      // Recessed shroud collar bridging cut pan edge (0.146 m) snugly to upper bell sleeve (0.128 m)
      // strictly above z = -0.438 (17 mm above exit lip -0.455 -> zero obstruction, zero sky leak).
      const collar = worldGeoToLocal(
        makeBottomRingGeo(p.x, p.y, 0.126, 0.154, -0.438, -0.412, 32, 0.003),
        under1.matrixWorld,
      );
      parts.push(collar);
    }
    const merged = mergeGeometries(parts, false);
    for (const g of parts) g.dispose();
    if (merged) replaceMeshGeometry(under1, merged, createdGeos);
  }

  // 2b. Underbody_2 metallic frames: clip crossing rails & add shaped cradles + swept supports
  if (under2 && under2.isMesh) {
    const { tris, hasUv } = extractWorldTriangles(under2);
    stats.underbodyMetalTrisBefore = tris.length;
    const comps = splitWorldComponents(tris);
    const keptTris = [];

    for (const c of comps) {
      const [minX, minY, minZ] = c.min;
      const [maxX, maxY, maxZ] = c.max;
      const spanX = maxX - minX, spanY = maxY - minY;

      // End transverse cross-members (#19 at x=-0.84, #25 at x=+0.84) crossing all 4 bottom jets -> replace below
      if (spanY > 1.1 && spanX < 0.06 && (Math.abs((minX + maxX) * 0.5) > 0.78)) continue;

      // Inner longitudinal chassis rails (#16, #17 at y=±0.31, x in [-0.97, 0.97]) -> clip to x in [-0.755, 0.755]
      if (spanX > 1.8 && spanY < 0.08 && Math.abs((minY + maxY) * 0.5) < 0.45) {
        for (const tri of c.tris) {
          keptTris.push(...clipTriangleByPlanes(tri, [
            [1, 0, 0, 0.755],   // x <= 0.755
            [-1, 0, 0, 0.755],  // x >= -0.755
          ]));
        }
        continue;
      }

      // Forward subframe rails (#33, #34 at x in [1.01, 1.71], y=±0.40) -> clip to x >= 1.118
      if (minX > 0.98 && minX < 1.05 && maxX > 1.65 && spanY < 0.08 && Math.abs((minY + maxY) * 0.5 - 0.40) < 0.05 ||
          minX > 0.98 && minX < 1.05 && maxX > 1.65 && spanY < 0.08 && Math.abs((minY + maxY) * 0.5 + 0.40) < 0.05) {
        for (const tri of c.tris) {
          keptTris.push(...clipTriangleByPlanes(tri, [[-1, 0, 0, -1.118]])); // x >= 1.118
        }
        continue;
      }

      // Rear subframe rails (#37, #38 at x in [-1.71, -1.01], y=±0.40) -> clip to x <= -1.118
      if (maxX < -0.98 && maxX > -1.05 && minX < -1.65 && spanY < 0.08 && Math.abs(Math.abs((minY + maxY) * 0.5) - 0.40) < 0.05) {
        for (const tri of c.tris) {
          keptTris.push(...clipTriangleByPlanes(tri, [[1, 0, 0, -1.118]])); // x <= -1.118
        }
        continue;
      }

      // Small upper mounting lugs (#29, #30 at x in [1.025, 1.075], y in ±[0.47, 0.56]) clipping liftFL/FR shoulder
      // -> shift forward +0.088 m onto front subframe crossmember (x in [1.113, 1.163])
      if (minX > 1.00 && maxX < 1.10 && Math.abs(Math.abs((minY + maxY) * 0.5) - 0.515) < 0.04) {
        for (const tri of c.tris) {
          keptTris.push(tri.map((v) => ({
            p: new T.Vector3(v.p.x + 0.088, v.p.y, v.p.z),
            n: v.n.clone(),
            uv: v.uv ? [...v.uv] : null,
          })));
        }
        continue;
      }

      keptTris.push(...c.tris);
    }

    const baseGeo = buildLocalGeometry(keptTris, under2.matrixWorld, hasUv, false);
    const frameParts = [normalizeForMerge(baseGeo, false)];
    const zMid = (BOTTOM_CRADLE_Z0 + BOTTOM_CRADLE_Z1) * 0.5;

    // 4 machined structural nozzle cradle rings (r in [0.150, 0.178], z in [-0.448, -0.422])
    for (const p of BOTTOM_PORTS) {
      frameParts.push(worldGeoToLocal(
        makeBottomRingGeo(p.x, p.y, BOTTOM_CRADLE_INNER_R, BOTTOM_CRADLE_OUTER_R, BOTTOM_CRADLE_Z0, BOTTOM_CRADLE_Z1, 32, 0.004),
        under2.matrixWorld,
      ));
      // Outboard gusset tying cradle ring cleanly into outer chassis rail (y = ±0.610)
      const sy = Math.sign(p.y);
      const yA = sy * (0.415 + BOTTOM_CRADLE_OUTER_R - 0.008);
      const yB = sy * 0.618;
      frameParts.push(worldGeoToLocal(
        makeWorldBox(p.x - 0.028, p.x + 0.028, Math.min(yA, yB), Math.max(yA, yB), BOTTOM_CRADLE_Z0 + 0.002, BOTTOM_CRADLE_Z1 - 0.001),
        under2.matrixWorld,
      ));
    }

    // 4 swept inner longitudinal dogleg rails routing around the inboard side of each bottom bay
    // (connecting clipped inner rails at x=±0.755, y=±0.310 -> inboard bypass y=±0.208 -> subframe at x=±1.145, y=±0.400)
    for (const sx of [1, -1]) {
      for (const sy of [1, -1]) {
        const pts = [
          [sx * 0.720, sy * 0.310, zMid + 0.001],
          [sx * 0.785, sy * 0.275, zMid + 0.001],
          [sx * 0.855, sy * 0.214, zMid + 0.001],
          [sx * 0.940, sy * 0.208, zMid + 0.001],
          [sx * 1.025, sy * 0.218, zMid + 0.001],
          [sx * 1.095, sy * 0.305, zMid + 0.001],
          [sx * 1.145, sy * 0.400, zMid + 0.001],
        ];
        frameParts.push(worldGeoToLocal(makeWorldBeamSweep(pts, 0.036, 0.024), under2.matrixWorld));

        // Short inboard radial lug tying each cradle ring cleanly into its swept dogleg rail
        const yInA = sy * 0.208;
        const yInB = sy * (0.415 - BOTTOM_CRADLE_OUTER_R + 0.008);
        frameParts.push(worldGeoToLocal(
          makeWorldBox(sx * 0.940 - 0.024, sx * 0.940 + 0.024, Math.min(yInA, yInB), Math.max(yInA, yInB), BOTTOM_CRADLE_Z0 + 0.002, BOTTOM_CRADLE_Z1 - 0.001),
          under2.matrixWorld,
        ));
      }
      // Recessed transverse tie crossmember just inboard of front/rear nozzle bays (x = ±0.745)
      frameParts.push(worldGeoToLocal(
        makeWorldBox(sx * 0.745 - 0.018, sx * 0.745 + 0.018, -0.618, 0.618, BOTTOM_CRADLE_Z0 + 0.002, BOTTOM_CRADLE_Z1 - 0.001),
        under2.matrixWorld,
      ));
      // Center tunnel cross-bridge linking left & right inboard doglegs at x = ±0.940
      frameParts.push(worldGeoToLocal(
        makeWorldBox(sx * 0.940 - 0.022, sx * 0.940 + 0.022, -0.218, 0.218, BOTTOM_CRADLE_Z0 + 0.002, BOTTOM_CRADLE_Z1 - 0.001),
        under2.matrixWorld,
      ));
    }

    const merged = mergeGeometries(frameParts, false);
    for (const g of frameParts) g.dispose();
    if (merged) {
      stats.underbodyMetalTrisAfter = merged.index.count / 3;
      replaceMeshGeometry(under2, merged, createdGeos);
    }
  }

  // 2c. Underbody_3 legacy dummy piping: remove components intersecting bottom/side nozzle zones,
  //     keeping the 4 vertical shock struts, central twin rails, and rear suspension lines cleanly intact.
  if (under3 && under3.isMesh) {
    const { tris, hasUv } = extractWorldTriangles(under3);
    const comps = splitWorldComponents(tris);
    const keptTris = [];

    for (const c of comps) {
      const [minX, minY, minZ] = c.min;
      const [maxX, maxY, maxZ] = c.max;
      // Keep the 4 vertical shock struts (extend up to z = +0.075)
      if (maxZ > -0.10) {
        keptTris.push(...c.tris);
        continue;
      }
      // Remove legacy side-pipe stubs near x > 1.65 (behind sideL/sideR)
      if (maxX > 1.65 && Math.max(Math.abs(minY), Math.abs(maxY)) > 0.40) continue;
      // Check overlap with any bottom nozzle clearance cylinder (r = 0.155 m)
      let hitsBottom = false;
      for (const p of BOTTOM_PORTS) {
        const cx = T.MathUtils.clamp(p.x, minX, maxX);
        const cy = T.MathUtils.clamp(p.y, minY, maxY);
        if (Math.hypot(cx - p.x, cy - p.y) < 0.155) { hitsBottom = true; break; }
      }
      if (hitsBottom) {
        // Rear horizontal tie tubes (#28/#29 X[-1.40,-1.06] Y=±0.46) -> clip cleanly to rear subframe x <= -1.145
        if (minX < -1.35 && maxX < -1.04 && maxX > -1.10) {
          for (const tri of c.tris) {
            keptTris.push(...clipTriangleByPlanes(tri, [[1, 0, 0, -1.145]]));
          }
        }
        continue;
      }
      // Remove orphaned tiny flange rings (#16, #22 at x=0.32, y=±0.46) left from removed #2/#3 pipes
      if (minX > 0.25 && maxX < 0.40 && Math.abs(Math.abs((minY + maxY) * 0.5) - 0.46) < 0.04) continue;
      keptTris.push(...c.tris);
    }

    const newGeo = buildLocalGeometry(keptTris, under3.matrixWorld, hasUv, false);
    replaceMeshGeometry(under3, newGeo, createdGeos);
  }

  // 2d. Footpan & Firewall underside-only relief (z < -0.355 ONLY -> cabin top carpet z >= -0.345 untouched!)
  const carpetHoles = BOTTOM_PORTS.map((p) => ({
    axis: 'z', cu: p.x, cv: p.y, r: BOTTOM_CARPET_HOLE_R, minAlong: -0.45, maxAlong: -0.355,
  }));
  for (const mesh of [footpan, firewall]) {
    if (!mesh || !mesh.isMesh) continue;
    const { tris, hasUv } = extractWorldTriangles(mesh);
    let cutTris = tris;
    for (const hole of carpetHoles) cutTris = subtractCircleFromTris(cutTris, hole);
    if (cutTris.length !== tris.length) {
      const newGeo = buildLocalGeometry(cutTris, mesh.matrixWorld, hasUv, true);
      replaceMeshGeometry(mesh, newGeo, createdGeos);
    }
  }

  // =========================================================================
  // 3. SIDE JETS: Cut exact circular apertures in painted Body002, Body002_2,
  //    Body002_3, and upper Splitter lip; attach sculpted conformal bezels,
  //    inner metallic trim rings, and watertight recessed throat liners
  // =========================================================================
  const sideHoles = SIDE_PORTS.map((p) => ({
    axis: 'y',
    cu: p.x,
    cv: p.z,
    r: SIDE_APERTURE_R,
    minAlong: p.sign > 0 ? 0.70 : -1.10,
    maxAlong: p.sign > 0 ? 1.10 : -0.70,
  }));

  // 3a. Painted shell Body002 (Car_Paint): clean circular apertures on both flanks
  if (bodyPaint && bodyPaint.isMesh) {
    const { tris, hasUv } = extractWorldTriangles(bodyPaint);
    let cutTris = tris;
    for (const hole of sideHoles) cutTris = subtractCircleFromTris(cutTris, hole);
    replaceMeshGeometry(bodyPaint, buildLocalGeometry(cutTris, bodyPaint.matrixWorld, hasUv, false), createdGeos);
  }

  // 3b. Body002_2 (Car_Black): cut rear bell throat relief, underside pan holes, and side flank apertures,
  //     then merge our sculpted conformal side bezel collars + watertight recessed liners directly in!
  const rearValanceHoles = REAR_PORTS.map((p) => ({
    axis: 'x', cu: p.y, cv: p.z, r: REAR_VALANCE_HOLE_R, minAlong: -2.20, maxAlong: -1.96,
  }));
  if (bodyBlack && bodyBlack.isMesh) {
    const { tris, hasUv } = extractWorldTriangles(bodyBlack);
    let cutTris = tris;
    for (const hole of rearValanceHoles) cutTris = subtractCircleFromTris(cutTris, hole);
    for (const hole of bottomPanHoles) cutTris = subtractCircleFromTris(cutTris, hole);
    for (const hole of sideHoles) cutTris = subtractCircleFromTris(cutTris, hole);
    const baseGeo = buildLocalGeometry(cutTris, bodyBlack.matrixWorld, hasUv, false);

    const blackParts = [normalizeForMerge(baseGeo, false)];
    const accentParts = [];
    for (const { port, surface } of sideSurfaces) {
      const { bezelAndLiner, accentRing } = buildSideApertureGeos(port, surface);
      stats.sideBezelTrisAdded += (bezelAndLiner.index.count + accentRing.index.count) / 3;
      blackParts.push(worldGeoToLocal(bezelAndLiner, bodyBlack.matrixWorld));
      accentParts.push(worldGeoToLocal(accentRing, bodyBlack.parent.matrixWorld));
    }

    const mergedBlack = mergeGeometries(blackParts, false);
    for (const g of blackParts) g.dispose();
    if (mergedBlack) replaceMeshGeometry(bodyBlack, mergedBlack, createdGeos);

    // Add crisp metallic inner trim ring around both side apertures using existing Car_TrimGrey / Car_UnderMetal material
    const trimMat = byName('FrontFascia_1')?.material || under2?.material || bodyBlack.material;
    const mergedAccent = mergeGeometries(accentParts, false);
    for (const g of accentParts) g.dispose();
    if (mergedAccent) {
      createdGeos.push(mergedAccent);
      const trimMesh = new T.Mesh(mergedAccent, trimMat);
      trimMesh.name = 'SideJetRimTrim';
      trimMesh.castShadow = true;
      trimMesh.receiveShadow = true;
      trimMesh.userData.displayMaterial = trimMat.name;
      bodyBlack.parent.add(trimMesh);
    }
  }

  // 3c. Body002_3 (legacy misaligned side-vent backing): cut side apertures cleanly so duct is 100% open
  if (bodyUnder && bodyUnder.isMesh) {
    const { tris, hasUv } = extractWorldTriangles(bodyUnder);
    let cutTris = tris;
    for (const hole of sideHoles) cutTris = subtractCircleFromTris(cutTris, hole);
    replaceMeshGeometry(bodyUnder, buildLocalGeometry(cutTris, bodyUnder.matrixWorld, hasUv, false), createdGeos);
  }

  // 3d. Splitter (Car_Black): cleanly notch only the very upper outer lip intersecting the side bezel bottom
  if (splitter && splitter.isMesh) {
    const { tris, hasUv } = extractWorldTriangles(splitter);
    let cutTris = tris;
    for (const hole of sideHoles) cutTris = subtractCircleFromTris(cutTris, hole);
    replaceMeshGeometry(splitter, buildLocalGeometry(cutTris, splitter.matrixWorld, hasUv, false), createdGeos);
  }

  gltfScene.updateMatrixWorld(true);
  return stats;
}
