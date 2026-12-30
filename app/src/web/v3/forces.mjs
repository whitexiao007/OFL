import * as T from '@local/web/node_modules/three/build/three.module.js';

const COLORS = [0x25ecc6, 0xffbd5f, 0xf17c58];
const UP = new T.Vector3(0, 1, 0);
const X0 = -0.92, X1 = 0.92, Y0 = -0.6, Y1 = 0.76;

export function makeForces(scene) {
  const root = new T.Group(); root.visible = false;
  const cyl = new T.CylinderGeometry(1, 1, 1, 16, 1, false).translate(0, 0.5, 0);
  const cone = new T.ConeGeometry(1, 1, 20).translate(0, 0.5, 0);
  const mats = COLORS.map((color) => new T.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  const parts = COLORS.map((_, i) => {
    const g = new T.Group(); g.visible = false;
    const shaft = new T.Mesh(cyl, mats[i]), head = new T.Mesh(cone, mats[i]);
    shaft.visible = head.visible = false;
    for (const m of [shaft, head]) { m.renderOrder = 1000 + i; m.frustumCulled = false; }
    g.add(shaft, head); root.add(g);
    return { g, shaft, head };
  });
  scene.add(root);
  const vecs = COLORS.map(() => new T.Vector3()), dirs = COLORS.map(() => new T.Vector3());
  const origins = COLORS.map(() => new T.Vector3()), tips = COLORS.map(() => new T.Vector3());
  const center = new T.Vector3(), tmp = new T.Vector3(), camPos = new T.Vector3(), right = new T.Vector3();
  const st = { visible: false, arrows: COLORS.map(() => ({ visible: false, origin: [0, 0, 0], end: [0, 0, 0], force: [0, 0, 0], tip: [0, 0] })) };
  let len = [0, 0, 0], active = [false, false, false], disposed = false;
  const inside = (s, camera) => {
    for (let i = 0; i < 3; i++) if (active[i]) {
      tmp.copy(dirs[i]).multiplyScalar(len[i] * s).add(origins[i]).project(camera);
      if (!Number.isFinite(tmp.x) || !Number.isFinite(tmp.y) || tmp.x < X0 || tmp.x > X1 || tmp.y < Y0 || tmp.y > Y1) return false;
    }
    return true;
  };
  function setShown(i, shown) {
    const p = parts[i];
    p.g.visible = p.shaft.visible = p.head.visible = shown;
    st.arrows[i].visible = shown;
  }
  function update(sample, camera, visible) {
    st.visible = Boolean(visible && sample);
    if (!st.visible) {
      root.visible = false;
      for (let i = 0; i < 3; i++) setShown(i, false);
      return;
    }
    root.visible = true; camera.updateMatrixWorld();
    const p = center.fromArray(sample.p), m = Number(sample.mass) || 0;
    vecs[0].fromArray(sample.airWorld); vecs[1].set(0, 0, -9.81 * m); vecs[2].set(0, 0, sample.supportN || 0);
    camera.getWorldPosition(camPos);
    const worldH = Math.max(1e-6, 2 * camPos.distanceTo(p) * Math.tan(T.MathUtils.degToRad(camera.fov) * 0.5));
    right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    const scale = 0.21 * worldH / 31000, off = 0.019 * worldH;
    len = vecs.map((v, i) => { const mag = v.length(); dirs[i].copy(mag > 0 ? v : UP).normalize(); active[i] = mag >= 100; return mag * scale; });
    const mx = Math.max(len[0], len[1], len[2]);
    if (mx > 0.26 * worldH) for (let i = 0; i < 3; i++) len[i] *= 0.26 * worldH / mx;
    for (let i = 0; i < 3; i++) origins[i].copy(p).addScaledVector(right, (i - 1) * off);
    if (!inside(1, camera)) {
      let lo = 0, hi = 1;
      for (let k = 0; k < 28; k++) { const mid = (lo + hi) * 0.5; if (inside(mid, camera)) lo = mid; else hi = mid; }
      for (let i = 0; i < 3; i++) len[i] *= Math.max(lo, 1e-7);
    }
    for (let i = 0; i < 3; i++) {
      setShown(i, active[i]);
      if (!active[i]) continue;
      const { shaft, head } = parts[i], L = len[i], sl = L * 0.82, hl = L - sl;
      const hr = Math.min(0.012 * worldH, 0.16 * L);
      parts[i].g.position.copy(origins[i]); parts[i].g.quaternion.setFromUnitVectors(UP, dirs[i]);
      shaft.scale.set(hr * 0.23, sl, hr * 0.23); head.position.y = sl; head.scale.set(hr, hl, hr);
      tips[i].copy(origins[i]).addScaledVector(dirs[i], L);
      const ndc = tmp.copy(tips[i]).project(camera), a = st.arrows[i];
      a.origin = origins[i].toArray(); a.end = tips[i].toArray(); a.force = vecs[i].toArray(); a.tip = [ndc.x, ndc.y];
    }
  }
  function stats() {
    return { visible: st.visible, arrows: st.arrows.map((a) => ({ visible: a.visible, origin: [...a.origin], end: [...a.end], force: [...a.force], tip: [...a.tip] })) };
  }
  function dispose() {
    if (disposed) return; disposed = true; scene.remove(root);
    cyl.dispose(); cone.dispose(); mats.forEach((m) => m.dispose());
  }
  return { update, stats, dispose };
}

export function selfTest() {
  const ok = (c, msg) => { if (!c) throw new Error('selfTest: ' + msg); };
  const close = (a, b, e = 1e-6) => Math.abs(a - b) <= e * Math.max(1, Math.abs(a), Math.abs(b));
  const checkBounds = (s) => s.arrows.forEach((a) => {
    if (a.visible) ok(Number.isFinite(a.tip[0]) && Number.isFinite(a.tip[1]) && a.tip[0] >= -0.920001 && a.tip[0] <= 0.920001 && a.tip[1] >= -0.600001 && a.tip[1] <= 0.760001, 'tip bounds');
  });
  const resources = (scene) => {
    const meshes = [], geos = new Set(), mats = new Set(), groups = [];
    scene.traverse((o) => { if (o.isGroup) groups.push(o); if (o.isMesh) { meshes.push(o); geos.add(o.geometry); mats.add(o.material); } });
    return { meshes, geos, mats, groups };
  };
  const scene = new T.Scene(), f = makeForces(scene), initial = resources(scene);
  ok(initial.groups.length > 0 && initial.groups.every((g) => !g.visible) && initial.meshes.every((m) => !m.visible), 'initial hidden flags');
  const p = new T.Vector3(1.28, 0, 0.55);
  const camera = new T.PerspectiveCamera(36, 1320 / 820, 0.1, 500);
  camera.position.copy(p).add(new T.Vector3(4.6, -6, 1.36)); camera.lookAt(p); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const sample = { p: p.toArray(), airWorld: [667, 281, 31158], mass: 1800, supportN: 0 };
  f.update(sample, camera, true); let s = f.stats();
  ok(s.visible && s.arrows[0].visible && s.arrows[1].visible && !s.arrows[2].visible, 'visibility threshold/support');
  ok(p.distanceTo(new T.Vector3(...s.arrows[1].origin))<1e-10,'car center at weight origin');
  ok(initial.meshes.length === 6 && initial.geos.size === 2 && initial.mats.size === 3, 'shared resources');
  initial.meshes.forEach((m) => ok(m.visible === m.parent.visible, 'mesh follows group visibility'));
  checkBounds(s);
  const dirCheck = (a, v) => { const n = new T.Vector3(...v).normalize(), d = new T.Vector3(...a.end).sub(new T.Vector3(...a.origin)).normalize(); ok(d.dot(n) > 1 - 1e-12, 'direction'); };
  const lengthOf = (a) => new T.Vector3(...a.end).distanceTo(new T.Vector3(...a.origin));
  dirCheck(s.arrows[0], sample.airWorld); dirCheck(s.arrows[1], [0, 0, -1]);
  ok(s.arrows[0].end[2] - s.arrows[0].origin[2] > 0 && s.arrows[1].end[2] - s.arrows[1].origin[2] < 0, 'up/down');
  f.update({ ...sample, airWorld: [0, 0, 0], supportN: 35316 }, camera, true); s = f.stats();
  ok(s.arrows[1].visible && s.arrows[2].visible && !s.arrows[0].visible, 'weight/support shown');
  ok(close(lengthOf(s.arrows[2]) / lengthOf(s.arrows[1]), 2, 1e-9), 'common length ratio');
  dirCheck(s.arrows[1], [0, 0, -1]); dirCheck(s.arrows[2], [0, 0, 1]); checkBounds(s);
  const after = resources(scene);
  ok(after.meshes.length === initial.meshes.length && after.meshes.every((m, i) => m === initial.meshes[i]) && after.geos.size === initial.geos.size && after.mats.size === initial.mats.size, 'resource identities');
  let gd = 0, md = 0;
  initial.geos.forEach((g) => { const d = g.dispose.bind(g); g.dispose = () => { gd++; d(); }; });
  initial.mats.forEach((m) => { const d = m.dispose.bind(m); m.dispose = () => { md++; d(); }; });
  const pc = new T.PerspectiveCamera(49, 390 / 844, 0.1, 500);
  pc.position.set(14, -18, 15); pc.lookAt(new T.Vector3(-2.4, 0, 8)); pc.updateProjectionMatrix();
  const ps = { p: [0, 0, 8], airWorld: [180, -90, 48000], mass: 1800, supportN: 22000 };
  for (let i = 0; i < 40; i++) { f.update(i % 2 ? ps : { ...ps, airWorld: [0, 0, 0], supportN: 0 }, pc, true); s = f.stats(); checkBounds(s); ok(s.arrows.every((a) => a.tip.every(Number.isFinite)), 'portrait finite'); }
  const offsetCase = {p:[10,0,0],airWorld:[0,0,20000],mass:0,supportN:0};
  const origin = new T.Vector3(...offsetCase.p);
  pc.position.set(10,-8,2); pc.up.set(0,0,1); pc.lookAt(origin);
  f.update(offsetCase,pc,true);
  const a0 = f.stats().arrows[0];
  const offset = .019 * 2 * pc.position.distanceTo(origin) * Math.tan(T.MathUtils.degToRad(pc.fov) * .5);
  ok(new T.Vector3(...a0.origin).distanceTo(origin.clone().addScaledVector(new T.Vector3(1,0,0),-offset)) < 1e-8,'offset from translated center');
  checkBounds(f.stats());
  const again = resources(scene);
  ok(again.meshes.length === initial.meshes.length && again.meshes.every((m, i) => m === initial.meshes[i]) && again.geos.size === initial.geos.size && [...again.geos].every((g, i) => g === [...initial.geos][i]) && again.mats.size === initial.mats.size, 'no geometry leak');
  f.update(undefined, camera, false); s = f.stats();
  ok(!s.visible && s.arrows.every((a) => !a.visible), 'disabled ghost stats');
  ok(initial.groups.every((g) => !g.visible) && initial.meshes.every((m) => !m.visible), 'disabled visible meshes/groups');
  f.dispose(); f.dispose();
  ok(!scene.children.includes(initial.groups[0]) && gd === 2 && md === 3, 'full disposal');
  return true;
}
