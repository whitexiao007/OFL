import * as T from '@local/web/node_modules/three/build/three.module.js';

export const PORTS = [
  { p: [0.94, 0.415, -0.455], n: [0, 0, -1], r: 0.133 },
  { p: [0.94, -0.415, -0.455], n: [0, 0, -1], r: 0.133 },
  { p: [-0.94, 0.415, -0.455], n: [0, 0, -1], r: 0.133 },
  { p: [-0.94, -0.415, -0.455], n: [0, 0, -1], r: 0.133 },
  { p: [1.84, 0.864, -0.30], n: [0, 1, 0], r: 0.076 },
  { p: [1.84, -0.864, -0.30], n: [0, -1, 0], r: 0.076 },
  { p: [-2.143, 0.484, -0.105], n: [-1, 0, 0], r: 0.115 },
  { p: [-2.143, 0.17, -0.105], n: [-1, 0, 0], r: 0.115 },
  { p: [-2.143, -0.17, -0.105], n: [-1, 0, 0], r: 0.115 },
  { p: [-2.143, -0.484, -0.105], n: [-1, 0, 0], r: 0.115 }
];

function disposeTree(root, parent) {
  if (parent && root.parent === parent) parent.remove(root);
  else if (root.parent) root.parent.remove(root);
  const gs = new Set(), ms = new Set();
  root.traverse((o) => {
    if (o.geometry) gs.add(o.geometry);
    if (o.isInstancedMesh) o.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => ms.add(m));
  });
  gs.forEach((g) => g.dispose());
  ms.forEach((m) => m.dispose());
}

export function hardware(parent) {
  const root = new T.Group();
  const gold = new T.MeshStandardMaterial({ color: 0xd8b25c, metalness: 0.88, roughness: 0.3 });
  const bronze = new T.MeshStandardMaterial({ color: 0x9d7c3c, metalness: 0.9, roughness: 0.38 });
  const carbon = new T.MeshStandardMaterial({ color: 0x17191c, metalness: 0.2, roughness: 0.85, side: T.DoubleSide });
  const glowMat = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide });

  const cyl = new T.CylinderGeometry(1, 1, 1, 28, 1, true);
  cyl.rotateX(Math.PI / 2);
  const rimGeo = new T.TorusGeometry(1, 0.065, 10, 36);
  const ringGeo = new T.TorusGeometry(1, 0.035, 8, 32);
  const discGeo = new T.CircleGeometry(1, 28);
  const glowGeo = new T.RingGeometry(0.28, 0.84, 32);

  const imRim = new T.InstancedMesh(rimGeo, gold, 10);
  const imBarrel = new T.InstancedMesh(cyl, gold, 10);
  const imMach = new T.InstancedMesh(ringGeo, bronze, 20);
  const imWall = new T.InstancedMesh(cyl, carbon, 10);
  const imBack = new T.InstancedMesh(discGeo, carbon, 10);
  const imGlow = new T.InstancedMesh(glowGeo, glowMat, 10);
  const meshes = [imRim, imBarrel, imMach, imWall, imBack, imGlow];

  const d = new T.Object3D(), zAx = new T.Vector3(0, 0, 1), nv = new T.Vector3(), pv = new T.Vector3();
  PORTS.forEach((port, i) => {
    nv.fromArray(port.n).normalize();
    pv.fromArray(port.p);
    d.quaternion.setFromUnitVectors(zAx, nv);
    const r = port.r, depth = r * 1.55;
    const place = (mesh, idx, along, sx, sy, sz) => {
      d.position.copy(pv).addScaledVector(nv, along);
      d.scale.set(sx, sy, sz);
      d.updateMatrix();
      mesh.setMatrixAt(idx, d.matrix);
    };
    place(imRim, i, 0.008, r, r, r); // outer rim lip nudged .008 outward
    place(imBarrel, i, -depth / 2, r * 0.97, r * 0.97, depth);
    place(imWall, i, -depth / 2, r * 0.86, r * 0.86, depth * 0.96);
    place(imBack, i, 0.004, r * 0.98, r * 0.98, 1);
    place(imMach, i * 2, 0.006, r * 0.84, r * 0.84, r * 0.84);
    place(imMach, i * 2 + 1, 0.006, r * 0.66, r * 0.66, r * 0.66);
    place(imGlow, i, 0.005, r, r, r);
  });
  meshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; root.add(m); });
  parent.add(root);

  const tints = PORTS.map((_, i) => i < 4 ? [1, 0.62, 0.2] : i < 6 ? [0.25, 0.8, 1] : [1, 0.36, 0.14]);
  const col = new T.Color();
  let dead = false;
  function update(speeds) {
    if (dead) return;
    for (let i = 0; i < 10; i++) {
      const raw = speeds && speeds[i];
      const s = Number(raw);
      const k = Number.isFinite(s) && s > 0 ? Math.min(1, s / (i<4 ? 308.44 : i<6 ? 260 : 170)) : 0;
      const t = tints[i];
      col.setRGB(t[0] * k, t[1] * k, t[2] * k);
      imGlow.setColorAt(i, col);
    }
    imGlow.instanceColor.needsUpdate = true;
  }
  update(null);
  return {
    root,
    update,
    setCutaway(on) {
      // Keep command illumination without covering the detailed fittings.
      for (const mesh of meshes) mesh.visible = !on || mesh === imGlow;
      glowMat.transparent = on;
      glowMat.depthWrite = !on;
      glowMat.blending = on ? T.AdditiveBlending : T.NormalBlending;
      glowMat.needsUpdate = true;
    },
    dispose() {
      if (dead) return;
      dead = true;
      disposeTree(root, parent);
    }
  };
}

export function crossTruck(scene, x = 28) {
  const root = new T.Group();
  root.position.set(x, 0, 0);
  const M = (c, m, r) => new T.MeshStandardMaterial({ color: c, metalness: m, roughness: r });
  const orange = M(0xe05112, 0.35, 0.38), silver = M(0xd0d5db, 0.85, 0.22);
  const dark = M(0x11161d, 0.3, 0.18), rubber = M(0x161616, 0.05, 0.92);
  const amber = new T.MeshBasicMaterial({ color: 0xffb02e });
  const lamp = new T.MeshBasicMaterial({ color: 0xfff3d0 });
  const red = new T.MeshBasicMaterial({ color: 0xff2a1a });

  const box = new T.BoxGeometry(1, 1, 1);
  const tireG = new T.CylinderGeometry(0.5, 0.5, 0.38, 28);
  tireG.rotateZ(Math.PI / 2);
  const hubG = new T.CylinderGeometry(0.27, 0.27, 0.37, 20);
  hubG.rotateZ(Math.PI / 2);

  const O = [], S = [], D = [], A = [], L = [], R = [], TY = [], H = [];
  const b = (arr, cx, cy, cz, sx, sy, sz) => arr.push([cx, cy, cz, sx, sy, sz]);

  // Envelope: x [-1.55,1.55], y [-5.5,5.5], z [0,4]; cab toward +y
  b(O, 0, -1.325, 2.42, 2.9, 8.35, 2.86); // trailer z .99..3.85
  b(D, 0, 2.85, 1.15, 1.1, 0.35, 0.28); // kingpin neck
  b(S, 0, 2.96, 1.02, 1.35, 0.5, 0.1); // fifth wheel
  b(S, 0, 5.42, 1.05, 2.62, 0.16, 0.42); // front bumper max y 5.5
  b(S, 0, -5.42, 1.02, 2.62, 0.16, 0.4); // rear bumper min y -5.5

  // Cab: z 1.06..3.51 (clears tire tops at z=1.0), max y 5.45
  b(O, 0, 4.25, 2.285, 2.5, 2.4, 2.45);
  b(O, 0, 3.95, 3.62, 2.38, 1.65, 0.3); // fairing step 1 (top 3.77)
  b(O, 0, 3.65, 3.85, 2.2, 1.1, 0.16); // fairing step 2 (top 3.93)
  b(D, 0, 3.18, 3.58, 2.42, 0.1, 0.12); // cab back trim
  // Sloped-look stepped windshield + sun visor
  b(D, 0, 5.445, 2.72, 2.24, 0.03, 0.82); // windshield (y max 5.46)
  b(D, 0, 5.44, 3.16, 2.3, 0.05, 0.08); // visor
  b(O, 0, 5.43, 2.72, 0.06, 0.04, 0.84); // center divider
  b(D, 0, 5.45, 1.62, 1.7, 0.03, 0.62); // grille recess
  for (const gz of [1.4, 1.54, 1.68, 1.82]) b(S, 0, 5.462, gz, 1.64, 0.016, 0.03); // chrome bars
  b(S, 0, 5.46, 1.99, 1.76, 0.02, 0.05); // grille brow
  b(S, 0, 5.45, 1.24, 1.2, 0.04, 0.08); // plate

  for (const sx of [-1, 1]) {
    // Side glass + door details (all inside x 1.55)
    b(D, sx * 1.255, 4.55, 2.72, 0.03, 1.25, 0.78); // door glass
    b(D, sx * 1.253, 3.6, 2.72, 0.026, 0.35, 0.7); // quarter glass
    b(S, sx * 1.265, 4.05, 2.05, 0.03, 0.22, 0.05); // handle
    b(S, sx * 1.26, 4.95, 2.78, 0.04, 0.04, 1.1); // window trim
    // Mirror arms + heads (connected to cab, not floating)
    b(S, sx * 1.32, 4.95, 2.95, 0.16, 0.04, 0.04);
    b(S, sx * 1.39, 4.95, 2.78, 0.08, 0.16, 0.42);
    // Steps & fuel tanks
    b(S, sx * 1.3, 3.55, 1.12, 0.16, 0.9, 0.12);
    b(S, sx * 1.36, 3.45, 0.82, 0.34, 1.3, 0.56); // x max 1.53
    b(S, sx * 1.38, 2.75, 0.82, 0.28, 0.08, 0.5); // tank strap
    // Exhaust stack behind cab
    b(S, sx * 1.12, 3.0, 2.4, 0.14, 0.14, 2.4);
    // Side rub rails overlapping trailer (inner 1.41 < 1.45 body edge)
    b(S, sx * 1.48, -1.325, 1.06, 0.14, 8.2, 0.12); // outer x = 1.55
    b(S, sx * 1.46, -1.325, 3.85, 0.18, 8.35, 0.06); // top rail outer 1.55
    b(S, sx * 1.455, -1.325, 2.42, 0.02, 8.2, 0.06); // reflector strip on skin
    // Rear mudflaps (z min 0.2, inside envelope)
    b(D, sx * 1.36, -4.92, 0.55, 0.38, 0.04, 0.7);
  }
  // Landing legs on ground between axles (clear of tires)
  for (const sx of [-1, 1]) {
    b(D, sx * 0.85, 2.05, 0.5, 0.12, 0.12, 1.0); // z 0..1.0
    b(S, sx * 0.85, 2.05, 0.03, 0.24, 0.24, 0.06);
  }

  // Marker lights: exact z max 4.0
  for (const mx of [-1.0, -0.5, 0, 0.5, 1.0]) b(A, mx, 4.9, 3.96 - 0.06, 0.14, 0.08, 0.08);
  for (const mx of [-1.1, -0.55, 0, 0.55, 1.1]) b(A, mx, 2.84, 3.96, 0.14, 0.08, 0.08);
  // Bumper lamps flush inside y = +/-5.5 (never past)
  b(L, -0.95, 5.48, 1.1, 0.36, 0.04, 0.2); b(L, 0.95, 5.48, 1.1, 0.36, 0.04, 0.2);
  b(R, -1.05, -5.48, 1.08, 0.32, 0.04, 0.18); b(R, 1.05, -5.48, 1.08, 0.32, 0.04, 0.18);

  // Tires: radius .5 at z=.5 -> bottom z=0 on asphalt; outer x = 1.36+.19 = 1.55
  for (const ay of [4.45, 1.35, 0.25, -3.2, -4.35]) {
    for (const sx of [-1, 1]) {
      TY.push([sx * 1.36, ay, 0.5]);
      H.push([sx * 1.36, ay, 0.5]);
    }
  }

  const make = (geo, mat, list, scaled) => {
    const im = new T.InstancedMesh(geo, mat, list.length), o = new T.Object3D();
    list.forEach((v, i) => {
      o.position.set(v[0], v[1], v[2]);
      o.scale.set(scaled ? v[3] : 1, scaled ? v[4] : 1, scaled ? v[5] : 1);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    root.add(im);
    return im;
  };
  make(box, orange, O, true); make(box, silver, S, true); make(box, dark, D, true);
  make(box, amber, A, true); make(box, lamp, L, true); make(box, red, R, true);
  make(tireG, rubber, TY, false); make(hubG, silver, H, false);

  scene.add(root);
  let dead = false;
  return {
    root,
    dispose() {
      if (dead) return;
      dead = true;
      disposeTree(root, scene);
    }
  };
}

export function selfTest() {
  const assert = (c, msg) => { if (!c) throw new Error('selfTest: ' + msg); };
  const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;

  // Directional mapping & pure data
  assert(PORTS.length === 10, 'port count');
  const expectedN = [[0, 0, -1], [0, 0, -1], [0, 0, -1], [0, 0, -1], [0, 1, 0], [0, -1, 0], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0]];
  const expectedY = [0.415, -0.415, 0.415, -0.415, 0.864, -0.864, 0.484, 0.17, -0.17, -0.484];
  PORTS.forEach((p, i) => {
    assert(Array.isArray(p.p) && Array.isArray(p.n) && !p.p.isVector3 && !p.n.isVector3, 'plain arrays');
    assert(Number.isFinite(p.r) && p.r > 0, 'radius');
    p.n.forEach((v, k) => assert(near(v, expectedN[i][k]), 'normal mapping ' + i));
    assert(near(p.p[1], expectedY[i]), 'order mapping ' + i);
  });

  // Hardware: hierarchy, draw calls, off/on, negative & NaN, finite transforms, disposal
  const parent = new T.Group();
  const h = hardware(parent);
  assert(h.root.parent === parent, 'parented');
  let calls = 0;
  h.root.traverse((o) => {
    if (o.isMesh) calls++;
    assert(o.matrix.elements.every(Number.isFinite), 'finite hw matrix');
  });
  assert(calls <= 15, 'hw draw calls ' + calls);
  let glow = null;
  h.root.traverse((o) => { if (o.isInstancedMesh && o.material.type === 'MeshBasicMaterial') glow = o; });
  const maxGlow = () => Math.max(...glow.instanceColor.array);
  h.update(new Array(10).fill(0));
  assert(maxGlow() === 0, 'off is dark');
  h.update([40, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const c0 = glow.instanceColor.array.slice(0, 3), c1 = glow.instanceColor.array.slice(3, 6);
  assert(Math.max(...c0) > 0 && Math.max(...c1) === 0, 'per-port speed tracking');
  h.update([-10, -1, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert(maxGlow() === 0, 'negative speeds never light');
  h.update([NaN, Infinity, 20, 10, 5, 3, 2, 1, 0.5, 0.1]);
  assert([...glow.instanceColor.array].every(Number.isFinite), 'NaN/Infinity safe');
  assert(glow.instanceColor.array[6] > glow.instanceColor.array[9], 'intensity monotonic');
  h.update(); // missing arg negative case
  assert(maxGlow() === 0, 'missing speeds dark');
  h.dispose();
  h.dispose(); // idempotent negative case
  assert(h.root.parent === null && parent.children.length === 0, 'hw disposal detaches');
  h.update([50, 50]); // post-dispose no throw

  // Truck: default & custom x, bounding dims, tires on asphalt, finite transforms, disposal
  const scene = new T.Scene();
  const tr = crossTruck(scene);
  assert(tr.root.parent === scene, 'truck in scene');
  scene.updateMatrixWorld(true);
  const bb = new T.Box3().setFromObject(tr.root);
  const sz = new T.Vector3(); bb.getSize(sz);
  assert(near(sz.x, 3.1, 2e-3) && near(sz.y, 11, 2e-3) && near(sz.z, 4, 2e-3), 'truck dims ' + sz.toArray());
  assert(near(bb.min.z, 0, 2e-3), 'tires on asphalt ' + bb.min.z);
  assert(near(bb.getCenter(new T.Vector3()).x, 28, 2e-3) && near(bb.getCenter(new T.Vector3()).y, 0, 2e-3), 'centered at x,y=0');
  let tcalls = 0;
  tr.root.traverse((o) => {
    if (o.isMesh) tcalls++;
    assert(o.matrixWorld.elements.every(Number.isFinite), 'finite truck matrix');
  });
  assert(tcalls <= 40, 'truck draw calls ' + tcalls);
  tr.dispose();
  assert(tr.root.parent === null && scene.children.length === 0, 'truck disposal');
  const tr2 = crossTruck(scene, -15);
  scene.updateMatrixWorld(true);
  assert(near(new T.Box3().setFromObject(tr2.root).getCenter(new T.Vector3()).x, -15, 2e-3), 'custom x');
  tr2.dispose();
  return true;
}
