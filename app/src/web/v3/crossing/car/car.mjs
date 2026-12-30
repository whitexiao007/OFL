// Track D Crossing Car ES Module Adapter (with real jet-clearance geometry refinements).
// Entry: createCrossingCar(gltf) -> { root, update({ distance, door, jets }), setCutaway(on), dispose() }
// Main scene CG frame: metres, +X forward, +Y left, +Z up, tires resting at z = -0.55 m.
// Imports strictly relative to crossing/car/ or 'three' / 'three/addons/...'.

import * as T from '@local/web/node_modules/three/build/three.module.js';
import { mergeGeometries } from '@local/web/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';
import { createJetworkInternals, PORT_SPECS, CG_Z_OFFSET } from '@local/web/v3/crossing/car/internals.mjs';
import { applyJetClearance } from '@local/web/v3/crossing/car/clearance.mjs';

export { PORT_SPECS, CG_Z_OFFSET };
export const WHEEL_RADIUS = 0.34;

const WHEEL_AXIS = new T.Vector3(0, 0, -1); // glTF axle mapped by Rx(+PI/2) to +Y in CG frame
const LEGACY_HIDE_RE = /^(Thruster_|Nozzle_|Interface)/;
const WHEEL_NAMES = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];
const SHELL_PAINT_MATS = new Set(['Car_Paint']);
const SHELL_TRIM_MATS = new Set(['Car_Black', 'Car_TrimGrey', 'Smoke roof', 'Car_Plate', 'Car_PlateInk', 'Car_Under', 'Car_UnderMetal', 'Car_Nozzle']);
const KEEP_SOLID_MATS = new Set(['Car_Tyre', 'Car_Wheel', 'Car_WheelInsert', 'Car_Brake', 'Car_Caliper', 'Car_HeadLight', 'Car_TailLight', 'Amber', 'Amber.001', 'D_Laminated']);

function createGhostMaterial(colorHex, baseAlpha, edgeAlpha, power = 2.3) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      uColor: { value: new T.Color(colorHex) },
      uBaseAlpha: { value: baseAlpha },
      uEdgeAlpha: { value: edgeAlpha },
      uPower: { value: power },
    },
    vertexShader: `
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uBaseAlpha;
      uniform float uEdgeAlpha;
      uniform float uPower;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float ndv = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
        float rim = pow(1.0 - ndv, uPower);
        float a = clamp(mix(uBaseAlpha, uEdgeAlpha, rim), 0.0, 0.72);
        vec3 col = uColor * (0.78 + 0.55 * rim);
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}

// Procedural cockpit screen texture: full Canvas2D HUD in browser, clean DataTexture fallback in Node.
function createDisplayTexture() {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 280;
    const g = c.getContext?.('2d');
    if (g) {
      g.fillStyle = '#050911';
      g.fillRect(0, 0, 512, 280);
      g.fillStyle = '#ff3024';
      g.font = '500 12px monospace';
      g.fillText('P  R  N  D', 18, 24);
      g.fillText('TRACK / D', 402, 24);
      g.strokeStyle = '#ff3024';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(22, 236); g.lineTo(490, 236); g.stroke();
      g.fillStyle = '#36080d';
      g.fillRect(24, 80, 148, 28); g.fillRect(24, 118, 148, 28);
      g.fillStyle = '#ff7161';
      g.fillText('LEFT DOOR', 34, 98); g.fillText('RIGHT DOOR', 34, 136);
      g.strokeStyle = '#d5e5ff'; g.lineWidth = 2;
      g.strokeRect(216, 68, 256, 132);
      const tex = new T.CanvasTexture(c);
      tex.colorSpace = T.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    }
  }
  // Headless / non-DOM deterministic fallback texture
  const w = 16, h = 8, data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = 4 * (y * w + x);
      const accent = y === 1 || y === h - 2;
      data[idx] = accent ? 190 : 10;
      data[idx + 1] = accent ? 38 : 18;
      data[idx + 2] = accent ? 32 : 34;
      data[idx + 3] = 255;
    }
  }
  const tex = new T.DataTexture(data, w, h, T.RGBAFormat);
  tex.colorSpace = T.SRGBColorSpace;
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Seeded DOM-free procedural cabin grain textures (applied to interior leather/suede/carpet only,
// leaving exterior Car_Paint & Car_Tyre untextured for clean compact.mjs & shell.mjs fast-tier support).
function createInteriorGrainTextures() {
  const created = {};
  const build = (mode) => {
    if (created[mode]) return created[mode];
    const N = 128, bytes = new Uint8Array(N * N * 4);
    let state = 4919 + mode * 31;
    for (let i = 0; i < N * N; i++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      const x = i % N, y = i >> 7;
      const dx = (x + ((y & 8) >> 1)) % 8 - 4, dy = (y % 8) - 4;
      const pore = mode === 1 && dx * dx + dy * dy < 3;
      const u = state / 4294967296;
      const v = pore ? 58 : Math.floor(255 - u * (mode === 3 ? 88 : 42));
      bytes[4 * i] = v; bytes[4 * i + 1] = v; bytes[4 * i + 2] = v; bytes[4 * i + 3] = 255;
    }
    const tex = new T.DataTexture(bytes, N, N, T.RGBAFormat);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.magFilter = T.LinearFilter;
    tex.minFilter = T.LinearMipMapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return (created[mode] = tex);
  };
  return { get: build, all: () => Object.values(created) };
}

function applyTrackDFinishes(scene, createdTextures, createdMaterials) {
  const grains = createInteriorGrainTextures();
  const displayTex = createDisplayTexture();
  createdTextures.push(displayTex);
  const grainModes = {
    'Dove leather': 1,
    'Porcelain hide': 2,
    'Graphite suede': 3,
    'Carpet': 3,
    'Basalt': 3,
    'EPDM': 2,
  };

  scene.traverse((o) => {
    if (LEGACY_HIDE_RE.test(o.name)) {
      o.visible = false;
      return;
    }
    if (!o.isMesh || !o.material) return;
    if (o.name === 'Display') {
      o.geometry.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
      const dispMat = new T.MeshBasicMaterial({ map: displayTex, side: T.DoubleSide, toneMapped: false });
      dispMat.name = 'Display';
      createdMaterials.push(dispMat);
      o.material = dispMat;
      o.castShadow = false;
      o.receiveShadow = false;
      return;
    }

    const m = o.material;
    o.userData.displayMaterial = m.name;
    o.castShadow = o.receiveShadow = !m.transparent;

    if (m.transparent) {
      m.depthWrite = false;
      m.forceSinglePass = true;
    }
    if (m.name === 'Car_Paint') {
      m.envMapIntensity = 1.32;
      if (m.isMeshPhysicalMaterial) {
        m.clearcoat = 1;
        m.clearcoatRoughness = 0.105;
      }
    } else if (m.name === 'D_Laminated') {
      m.opacity = 0.53;
      m.envMapIntensity = 0.66;
      m.roughness = 0.079;
      m.metalness = 0.26;
      if (!m.userData._crossingGlassHook) {
        m.userData._crossingGlassHook = true;
        m.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `float glancing = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0);
             diffuseColor.a = mix(0.39, 0.94, glancing);
             outgoingLight += glancing * vec3(0.044, 0.064, 0.083);
             #include <opaque_fragment>`,
          );
        };
      }
    } else if (m.name === 'Car_HeadLight' || o.name.startsWith('Daylight')) {
      m.emissiveIntensity = 2.1;
    } else if (m.name === 'Car_TailLight') {
      m.emissiveIntensity = 1.55;
      if (m.emissive) m.emissive.setRGB(1, 0.002, 0.002);
    }

    const gMode = grainModes[m.name];
    if (gMode && o.geometry?.attributes?.position) {
      const p = o.geometry.attributes.position;
      const uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        uv[i * 2] = (x + z * 0.73) * 4;
        uv[i * 2 + 1] = (y - z * 0.65 + x * 0.18) * 4;
      }
      o.geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
      const tex = grains.get(gMode);
      m.map = tex;
      m.bumpMap = tex;
      m.bumpScale = gMode === 3 ? 0.00043 : 0.00027;
      m.needsUpdate = true;
    }
  });

  createdTextures.push(...grains.all());
}

// Merge static same-material meshes within a parent container (or static sub-groups of CarRoot)
// while strictly keeping all animated nodes, Body, Underbody, Display, and Wheel pivots intact.
function batchStaticMeshes(parent, eligible, allowTransparent = false, createdGeos = []) {
  if (!parent) return 0;
  parent.updateMatrixWorld(true);
  const invParent = parent.matrixWorld.clone().invert();
  const buckets = new Map();

  for (const child of [...parent.children]) {
    const collect = (node) => {
      if (!node.visible || !eligible(node)) return;
      if (node.isMesh) {
        const g = node.geometry, m = node.material;
        if (node.isSkinnedMesh || node.isInstancedMesh || node.isBatchedMesh ||
            node.children.length || Array.isArray(m) || !m || !g || !g.index ||
            (!allowTransparent && m.transparent) ||
            (allowTransparent && !m.transparent) ||
            g.drawRange.start !== 0 || g.drawRange.count !== Infinity ||
            (g.morphAttributes && Object.keys(g.morphAttributes).some((k) => g.morphAttributes[k].length)) ||
            (node.morphTargetInfluences && node.morphTargetInfluences.length)) return;
        const relMat = invParent.clone().multiply(node.matrixWorld);
        if (!(relMat.determinant() > 0)) return;
        const needUv = !!(m.map || m.normalMap || m.roughnessMap || m.bumpMap || m.emissiveMap);
        const needColor = !!(m.vertexColors && g.attributes.color);
        const flags = [node.castShadow, node.receiveShadow, node.renderOrder, node.frustumCulled, node.layers.mask, needUv, needColor];
        const key = JSON.stringify(flags);
        let byKey = buckets.get(m);
        if (!byKey) buckets.set(m, (byKey = new Map()));
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push({ node, relMat, needUv, needColor });
      } else if (node.children.length && !node.isLight && !node.isCamera) {
        for (const sub of [...node.children]) collect(sub);
      }
    };
    collect(child);
  }

  let saved = 0;
  for (const [m, byKey] of buckets) {
    for (const entries of byKey.values()) {
      if (entries.length < 2) continue;
      let merged = null;
      const clones = [];
      try {
        for (const { node, relMat, needUv, needColor } of entries) {
          const cg = node.geometry.clone();
          for (const attr of Object.keys(cg.attributes)) {
            if (attr !== 'position' && attr !== 'normal' &&
                !(needUv && attr === 'uv') &&
                !(needColor && attr === 'color')) {
              cg.deleteAttribute(attr);
            }
          }
          if (!cg.attributes.normal) cg.computeVertexNormals();
          if (needUv && !cg.attributes.uv) {
            cg.setAttribute('uv', new T.BufferAttribute(new Float32Array(cg.attributes.position.count * 2), 2));
          }
          if (cg.index && !(cg.index.array instanceof Uint32Array)) {
            cg.setIndex(new T.BufferAttribute(Uint32Array.from(cg.index.array), 1));
          }
          cg.applyMatrix4(relMat);
          clones.push(cg);
        }
        merged = mergeGeometries(clones, false);
      } catch {
        merged = null;
      } finally {
        for (const cg of clones) cg.dispose();
      }
      if (!merged) continue;
      createdGeos.push(merged);
      const sample = entries[0].node;
      const out = new T.Mesh(merged, m);
      out.name = `Batched_${parent.name}_${m.name || 'Mat'}`;
      out.castShadow = sample.castShadow;
      out.receiveShadow = sample.receiveShadow;
      out.renderOrder = sample.renderOrder;
      out.frustumCulled = sample.frustumCulled;
      out.layers.mask = sample.layers.mask;
      out.userData.displayMaterial = m.name;
      for (const { node } of entries) {
        const p = node.parent;
        if (p) p.remove(node);
      }
      parent.add(out);
      saved += entries.length - 1;
    }
  }
  return saved;
}

export async function createCrossingCar(gltf, opts = {}) {
  if (!gltf || !gltf.scene) {
    throw new Error('createCrossingCar(gltf): expected parsed GLTF object with .scene');
  }

  const root = new T.Group();
  root.name = 'CrossingCar';

  // Mount glTF (+X forward, +Y up, -Z left, tires at y=0) into main CG frame (+X forward, +Y left, +Z up, tires at z=-0.55).
  const carMount = new T.Group();
  carMount.name = 'TrackDVehicle';
  carMount.rotation.x = Math.PI / 2;
  carMount.position.z = -CG_Z_OFFSET;
  carMount.add(gltf.scene);
  root.add(carMount);

  const createdTextures = [];
  const createdMaterials = [];
  const createdGeos = [];

  await globalThis.flightBoot.buildPart(1);
  applyTrackDFinishes(gltf.scene, createdTextures, createdMaterials);
  root.updateMatrixWorld(true);

  // Real geometry clearance refinements for rear bells, bottom nozzle cradles, and side apertures/rims.
  await globalThis.flightBoot.buildPart(2);
  applyJetClearance(gltf.scene, createdGeos);
  root.updateMatrixWorld(true);

  // Safe draw-call batching: preserves animated nodes (Doors, Rams, Barrels, Wheels, Steer), Underbody, and Display.
  // Static Body exterior & transparent glazing merge with static CarRoot same-material parts while retaining material names.
  const carRoot = gltf.scene.getObjectByName('CarRoot') || gltf.scene;
  const doorL = gltf.scene.getObjectByName('Door_L');
  const doorR = gltf.scene.getObjectByName('Door_R');
  const underbody = gltf.scene.getObjectByName('Underbody');

  const carExclude = /^(Door_|Steer_|Wheel_|Caliper_F|Ram_|Barrel_|Thruster_|Nozzle_|Display|Underbody|Interface)/;
  let batchedSaved = 0;
  batchedSaved += batchStaticMeshes(carRoot, (o) => !carExclude.test(o.name), false, createdGeos);
  batchedSaved += batchStaticMeshes(carRoot, (o) => !carExclude.test(o.name), true, createdGeos);
  if (doorL) batchedSaved += batchStaticMeshes(doorL, (o) => !LEGACY_HIDE_RE.test(o.name), false, createdGeos);
  if (doorR) batchedSaved += batchStaticMeshes(doorR, (o) => !LEGACY_HIDE_RE.test(o.name), false, createdGeos);

  // Locate and validate all 4 wheel pivots
  const wheelPivots = WHEEL_NAMES.map((name) => {
    const w = gltf.scene.getObjectByName(name);
    if (!w) throw new Error(`createCrossingCar: missing wheel pivot ${name}`);
    return w;
  });

  // Compile deterministic interpolants for BOTH door + hydraulic support clips (Open_L & Open_R)
  const animations = Array.isArray(gltf.animations) ? gltf.animations : [];
  const doorClipTracks = ['L', 'R'].map((side) => {
    const clipName = `Open_${side}`;
    const clip = animations.find((c) => c.name === clipName);
    if (!clip) throw new Error(`createCrossingCar: missing door animation clip ${clipName}`);
    const evaluators = [];
    for (const track of clip.tracks) {
      const dot = track.name.lastIndexOf('.');
      const targetName = dot > 0 ? track.name.slice(0, dot) : track.name;
      const prop = dot > 0 ? track.name.slice(dot + 1) : '';
      const target = gltf.scene.getObjectByName(targetName);
      if (!target || !target[prop] || typeof target[prop].fromArray !== 'function') continue;
      const interp = track.createInterpolant();
      evaluators.push((u) => {
        target[prop].fromArray(interp.evaluate(clip.duration * u));
        if (prop === 'quaternion') target.quaternion.normalize();
      });
    }
    if (!evaluators.length) throw new Error(`createCrossingCar: clip ${clipName} has no bound tracks`);
    return { name: clipName, duration: clip.duration, evaluators };
  });

  // Build unified Track D 4+4+2 gold internal air system & real machined nozzle bells in CG frame
  const jetwork = createJetworkInternals();
  root.add(jetwork.root);

  // Restrained Fresnel ghost materials for Cutaway mode (keeps car body, interior & working doors legible)
  const shellGhost = createGhostMaterial(0xcfd9e8, 0.08, 0.36, 2.35);
  const trimGhost = createGhostMaterial(0x647285, 0.05, 0.22, 2.5);
  const interiorGhost = createGhostMaterial(0x7c8696, 0.04, 0.16, 2.6);
  createdMaterials.push(shellGhost, trimGhost, interiorGhost);

  // Snapshot original vehicle materials once at construction time so setCutaway toggles cleanly
  // even when compact.mjs fast-tier material swapping is active in the host viewer.
  const cutawayTargets = [];
  carMount.traverse((o) => {
    if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
    if (!o.visible) return;
    // Skip Underbody meshes since the Underbody group itself is hidden in cutaway mode
    if (underbody && (o === underbody || o.parent === underbody)) return;
    const matName = o.material.name || o.userData.displayMaterial || '';
    if (KEEP_SOLID_MATS.has(matName)) return;
    const ghostMat = SHELL_PAINT_MATS.has(matName)
      ? shellGhost
      : (SHELL_TRIM_MATS.has(matName) ? trimGhost : interiorGhost);
    cutawayTargets.push({ mesh: o, original: o.material, ghost: ghostMat, origCastShadow: o.castShadow });
  });

  let cutaway = false;
  let lastDistance = 0;
  let lastDoor = 0;
  let disposed = false;

  function applyDoor(u) {
    const clamped = T.MathUtils.clamp(u, 0, 1);
    lastDoor = clamped;
    for (const clip of doorClipTracks) {
      for (const fn of clip.evaluators) fn(clamped);
    }
  }

  function applyDistance(dist) {
    lastDistance = dist;
    const angle = dist / WHEEL_RADIUS;
    for (const pivot of wheelPivots) {
      pivot.quaternion.setFromAxisAngle(WHEEL_AXIS, angle);
    }
  }

  function setCutaway(on) {
    if (disposed) return;
    const next = !!on;
    cutaway = next;
    if (underbody) underbody.visible = !next;
    for (const rec of cutawayTargets) {
      rec.mesh.material = next ? rec.ghost : rec.original;
      rec.mesh.castShadow = next ? false : rec.origCastShadow;
    }
    jetwork.setCutaway(next);
  }

  function update(state = {}) {
    if (disposed || !state || typeof state !== 'object') return;
    if (state.distance !== undefined && Number.isFinite(Number(state.distance))) {
      applyDistance(Number(state.distance));
    }
    if (state.door !== undefined && Number.isFinite(Number(state.door))) {
      applyDoor(Number(state.door));
    }
    if (state.jets !== undefined) {
      jetwork.updateJets(state.jets);
    }
  }

  function info() {
    let visibleMeshes = 0, totalTriangles = 0;
    root.traverseVisible((o) => {
      if (o.isMesh && o.geometry) {
        visibleMeshes++;
        const g = o.geometry;
        const tris = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
        totalTriangles += o.isInstancedMesh ? tris * o.count : tris;
      }
    });
    return {
      cutaway,
      distance: lastDistance,
      door: lastDoor,
      visibleMeshes,
      totalTriangles: Math.round(totalTriangles),
      batchedSaved,
      clips: doorClipTracks.map((c) => ({ name: c.name, duration: c.duration, tracks: c.evaluators.length })),
      jets: jetwork.getLevels(),
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    // Restore original material references before disposing owned resources
    if (underbody) underbody.visible = true;
    for (const rec of cutawayTargets) {
      rec.mesh.material = rec.original;
      rec.mesh.castShadow = rec.origCastShadow;
    }
    cutawayTargets.length = 0;
    jetwork.dispose();

    const geos = new Set(createdGeos);
    const mats = new Set(createdMaterials);
    const texs = new Set(createdTextures);
    carMount.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (o.isInstancedMesh) o.dispose();
      if (o.material) {
        const list = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of list) {
          mats.add(m);
          if (m.map) texs.add(m.map);
          if (m.bumpMap) texs.add(m.bumpMap);
          if (m.normalMap) texs.add(m.normalMap);
          if (m.roughnessMap) texs.add(m.roughnessMap);
        }
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
    if (root.parent) root.parent.remove(root);
  }

  // Initialize deterministic default state: closed doors (0), zero wheel spin, zero jet glow, exterior mode
  applyDoor(0);
  applyDistance(0);
  setCutaway(!!opts.cutaway);

  return {
    root,
    update,
    setCutaway,
    dispose,
    anchors: jetwork.anchors,
    info,
  };
}
