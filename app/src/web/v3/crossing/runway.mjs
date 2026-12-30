import * as T from '@local/web/node_modules/three/build/three.module.js';


export function createRunway(scene) {
  const prevBg = scene.background, prevFog = scene.fog;
  const root = new T.Group(); root.name = 'BlueHourRunway'; scene.add(root);
  const disposables = new Set(), instances = [];
  const track = x => { disposables.add(x); return x; };
  const geo = g => track(g), mat = m => track(m);
  const mesh = (g, m, parent = root) => { const o = new T.Mesh(geo(g), m); parent.add(o); return o; };
  const inst = (g, m, matrices, opts = {}) => {
    const o = new T.InstancedMesh(geo(g), m, matrices.length), d = new T.Object3D();
    matrices.forEach((v, i) => {
      d.position.set(...v[0]);
      if (Array.isArray(v[1])) d.rotation.set(v[1][0], v[1][1], v[1][2]);
      else d.rotation.set(0, 0, v[1] || 0);
      d.scale.set(...v[2]);
      d.updateMatrix();
      o.setMatrixAt(i, d.matrix);
    });
    o.instanceMatrix.needsUpdate = true;
    o.computeBoundingSphere();
    if (opts.name) o.name = opts.name;
    if (opts.castShadow) o.castShadow = true;
    if (opts.receiveShadow) o.receiveShadow = true;
    instances.push(o);
    (opts.parent || root).add(o);
    return o;
  };

  scene.background = new T.Color(0x090d20);
  const skyGeo = geo(new T.SphereGeometry(900, 96, 48)), skyPos = skyGeo.attributes.position;
  const colors = new Float32Array(skyPos.count * 3);
  const indigo = new T.Color(0x080b1d), mid = new T.Color(0x263454), copper = new T.Color(0xb65d38), c = new T.Color();
  for (let i = 0; i < skyPos.count; i++) {
    const h = T.MathUtils.clamp(skyPos.getZ(i) / 900, -0.05, 1);
    c.copy(copper).lerp(mid, T.MathUtils.smoothstep(h, 0.015, 0.18)).lerp(indigo, T.MathUtils.smoothstep(h, 0.16, 0.62));
    c.toArray(colors, i * 3);
  }
  skyGeo.setAttribute('color', new T.BufferAttribute(colors, 3));
  const sky = mesh(skyGeo, mat(new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, depthWrite: false, fog: false })));
  sky.name = 'SkyDome'; sky.renderOrder = -10; sky.userData.infinity = true; sky.frustumCulled = false;

  for (const side of [-1, 1]) for (let layer = 0; layer < 2; layer++) {
    // A continuous skyline matters when the ending and cabin cameras turn
    // toward the runway ends. Two semicircles meet exactly on both axes.
    const pts = [], n = 190, base = 31 + layer * 14, radius = 620 + layer * 116;
    const corner = k => {
      const a = Math.PI * (k / n + (side > 0 ? 0 : 1));
      const h = base + 11*Math.cos(15*a + layer*4) + 7*Math.sin(46*a)
        + 3*Math.sin(119*a + layer) + 7*Math.sin(7*a - layer);
      return [52 + radius*Math.cos(a),radius*Math.sin(a),h];
    };
    for (let i = 0; i < n; i++) {
      const [x0,y0,h0] = corner(i), [x1,y1,h1] = corner(i+1);
      pts.push(x0,y0,-30, x1,y1,-30, x1,y1,h1, x0,y0,-30, x1,y1,h1, x0,y0,h0);
    }
    const g = geo(new T.BufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute(pts, 3)); g.computeVertexNormals();
    mesh(g, mat(new T.MeshBasicMaterial({ color: layer ? 0x151d31 : 0x0b1020, side: T.DoubleSide, fog: false })));
  }

  const asphalt = mat(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.87, metalness: 0.03 }));
  const rg = geo(new T.PlaneGeometry(490, 44, 160, 16)); rg.translate(65, 0, 0);
  const p = rg.attributes.position, rc = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), n = 0.82 + 0.12 * Math.sin(x * 0.19 + Math.sin(y * 1.7)) + 0.06 * Math.cos(y * 5.3 + x * 0.07);
    const edge = Math.exp(-Math.pow((Math.abs(y) - 19.8) / 2.4, 2)) * 0.12;
    c.setRGB(0.031 * n + edge, 0.044 * n + edge, 0.064 * n + edge * 1.2).toArray(rc, i * 3);
  }
  rg.setAttribute('color', new T.BufferAttribute(rc, 3));
  const road = mesh(rg, asphalt); road.name = 'Road'; road.receiveShadow = true;
  road.userData.bounds = { x: [-180, 310], y: [-22, 22], z: 0 };

  const paint = mat(new T.MeshStandardMaterial({ color: 0xdde5ed, roughness: 0.68 }));
  const whiteMatrices = [], cyanMatrices = [], amberMatrices = [];
  for (let x = -168; x < 300; x += 18) whiteMatrices.push([[x, 0, 0.002], 0, [9, 0.42, 0.003]]);
  for (const y of [-20.7, 20.7]) for (let x = -176; x < 308; x += 4) cyanMatrices.push([[x, y, 0.06], 0, [0.26, 0.26, 0.14]]);
  for (const y of [-22.2, 22.2]) for (let x = -174; x < 308; x += 16) amberMatrices.push([[x, y, 0.25], 0, [0.28, 0.28, 0.4]]);
  for (const y of [-9, 9, -15, 15]) for (let x of [-80, 75, 175]) whiteMatrices.push([[x, y, 0.002], 0, [22, 2.4, 0.003]]);
  for (let y = -18; y <= 18; y += 4.5) whiteMatrices.push([[-172, y, 0.002], 0, [5, 1.2, 0.003]]);
  const marks = inst(new T.BoxGeometry(1, 1, 1), paint, whiteMatrices); marks.receiveShadow = true;
  inst(new T.BoxGeometry(1, 1, 1), mat(new T.MeshBasicMaterial({ color: 0x35d9ff })), cyanMatrices);
  inst(new T.BoxGeometry(1, 1, 1), mat(new T.MeshBasicMaterial({ color: 0xffa338 })), amberMatrices);

  const ground = mesh(new T.PlaneGeometry(2200, 1800), mat(new T.MeshStandardMaterial({ color: 0x151a25, roughness: 1 })));
  ground.position.set(50, 0, -0.12); ground.receiveShadow = true;
  const curbMat = mat(new T.MeshStandardMaterial({ color: 0x343b48, roughness: 0.8 }));
  for (const y of [-23, 23]) { const b = mesh(new T.BoxGeometry(490, 0.6, 0.18), curbMat); b.position.set(65, y, 0); b.receiveShadow = true; }

  const hangarMat = mat(new T.MeshStandardMaterial({ color: 0x182131, roughness: 0.72, metalness: 0.25 }));
  const glowMat = mat(new T.MeshBasicMaterial({ color: 0xffbd73 }));
  const hangarBoxes = [], windowMatrices = [];
  for (let i = 0; i < 7; i++) {
    const x = -145 + i * 68, y = 135 + (i % 2) * 24, h = 6 + (i % 3) * 2;
    hangarBoxes.push([[x, y, h / 2], 0, [38, 26, h]]);
    for (let k = -2; k <= 2; k++) {
      if ((i + k) % 3 !== 0) windowMatrices.push([[x + k * 6, y - 13.05, h * 0.56], 0, [3.2, 0.1, 1.3]]);
    }
  }
  inst(new T.BoxGeometry(1, 1, 1), hangarMat, hangarBoxes, { name: 'DarkHangars' });
  inst(new T.BoxGeometry(1, 1, 1), glowMat, windowMatrices, { name: 'DarkHangarWindows' });

  const skyFill = new T.HemisphereLight(0x6885b5, 0x291b18, 1.15); skyFill.position.set(0, 0, 1); root.add(skyFill);
  const sun = new T.DirectionalLight(0xffb072, 2.4); sun.position.set(-65, -95, 45); sun.target.position.set(40, 0, 2); sun.castShadow = true;
  sun.shadow.camera.left = -62; sun.shadow.camera.right = 62; sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -40;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 220; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.updateProjectionMatrix();
  root.add(sun, sun.target); sun.target.updateMatrixWorld();
  const fill = new T.DirectionalLight(0x5579c8, 0.65); fill.position.set(100, 80, 45); root.add(fill);
  const rim = new T.DirectionalLight(0x91b4dc, 0.32); rim.position.set(20, -100, 12); root.add(rim);
  const pool = new T.SpotLight(0xffa34d, 950, 150, 0.55, 0.75, 1.6); pool.position.set(-12, -28, 13); pool.target.position.set(24, 0, 0); root.add(pool, pool.target);
  scene.fog = new T.FogExp2(0x151a30, 0.0017);

  return {
    root, sun,
    update(t) {
      sky.rotation.z = 0;
      pool.target.position.x = 24;
      pool.target.updateMatrixWorld();
      return t;
    },
    dispose() {
      root.traverse(o => { if (o.isLight && o.shadow) { o.shadow.map?.dispose(); o.shadow.mapPass?.dispose(); } });
      instances.forEach(o => o.dispose()); instances.length = 0;
      disposables.forEach(d => d.dispose()); disposables.clear();
      root.removeFromParent(); scene.background = prevBg; scene.fog = prevFog;
    }
  };
}

export function runwayTest() {
  const scene = new T.Scene(), bg = new T.Color(0x123456), fog = new T.Fog(0x123456, 5, 50);
  scene.background = bg; scene.fog = fog;
  const r = createRunway(scene), failures = [], ok = (v, m) => { if (!v) failures.push(m); };
  const road = r.root.getObjectByName('Road'), b = new T.Box3().setFromObject(road), size = b.getSize(new T.Vector3());
  ok(Math.abs(b.min.x + 180) < 1e-3 && Math.abs(b.max.x - 310) < 1e-3 && Math.abs(size.y - 44) < 1e-3 && Math.abs(b.min.z) < 1e-4 && Math.abs(b.max.z) < 1e-4, 'road bounds');
  let finite = true; r.root.traverse(o => { const a = o.geometry?.attributes.position; if (a) for (const n of a.array) if (!Number.isFinite(n)) finite = false; });
  ok(finite, 'non-finite geometry');
  let dirs = 0; r.root.traverse(o => { if (o.isDirectionalLight) dirs++; }); ok(dirs === 3, 'directional light count');
  const snapshot = () => { r.root.updateMatrixWorld(true); const out = []; r.root.traverse(o => out.push(...o.matrixWorld.elements)); return JSON.stringify(out); };
  r.update(4.25); const a = snapshot(); r.update(10); r.update(4.25); ok(a === snapshot(), 'non-deterministic update');
  const sky = r.root.getObjectByName('SkyDome'); sky.geometry.computeBoundingSphere();
  ok(!!sky?.userData.infinity && sky.geometry.boundingSphere.radius > 400, 'sky infinity scale');
  let disposed = 0, instDisposed = 0;
  const oldG = T.BufferGeometry.prototype.dispose, oldI = T.InstancedMesh.prototype.dispose;
  T.BufferGeometry.prototype.dispose = function () { disposed++; return oldG.call(this); };
  T.InstancedMesh.prototype.dispose = function () { instDisposed++; return oldI.call(this); };
  try { r.dispose(); } finally { T.BufferGeometry.prototype.dispose = oldG; T.InstancedMesh.prototype.dispose = oldI; }
  ok(r.root.getObjectByName('DarkHangars').count === 7, 'seven dark hangars');
  ok(r.root.getObjectByName('DarkHangarWindows').count === 24, 'dark hangar windows');
  ok(disposed >= 10 && instDisposed >= 5 && r.root.parent === null, 'disposal');
  ok(scene.background === bg && scene.fog === fog, 'scene state restoration');
  if (failures.length) throw new Error('runwayTest: ' + failures.join(', '));
  return { ok: true, checks: 10, disposedGeometries: disposed };
}
