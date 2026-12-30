import * as T from '@local/web/node_modules/three/build/three.module.js';
// Assumes Three.js r152+ (colorspace_fragment). Z axis is world-up; non-uniform instance normals use inverse-scale correction.
// Minimal world-space environment for the fast tier.

const VERT = `
#include <common>
#include <fog_pars_vertex>
varying vec3 vN; varying vec3 vV;
void main() {
  vec4 lp = vec4(position, 1.0); vec3 n = normal;
  #ifdef USE_INSTANCING
    lp = instanceMatrix * lp;
    mat3 im = mat3(instanceMatrix);
    n /= vec3(dot(im[0],im[0]), dot(im[1],im[1]), dot(im[2],im[2]));
    n = im * n;
  #endif
  vec4 mvPosition = modelViewMatrix * lp;
  gl_Position = projectionMatrix * mvPosition;
  vN = normalize(normalMatrix * n); vV = -mvPosition.xyz;
  #include <fog_vertex>
}`;
const FRAG = `
#include <common>
#include <fog_pars_fragment>
uniform vec3 uColor; uniform float uMetal, uGlass;
varying vec3 vN; varying vec3 vV;
void main() {
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(vV);
  vec3 L = normalize(vec3(-0.55, 0.52, 0.65));
  float ndl = max(dot(N, L), 0.0), nv = max(dot(N, V), 0.0);
  vec3 base = uColor * (uGlass > 0.5 ? 0.16 : 1.0);
  vec3 col = base * (0.26 + 0.78 * ndl) * (1.0 - 0.72 * uMetal);
  float s = max(dot(N, normalize(L + V)), 0.0); s *= s; s *= s; s *= s;
  col += mix(vec3(0.05), base, uMetal) * s * (1.0 - 0.7 * uGlass) * 2.2; // highlight 1
  vec3 wr = inverseTransformDirection(reflect(-V, N), viewMatrix);
  float h = max(0.0, 1.0 - abs(wr.z - 0.06) * 2.2); h *= h;
  vec3 env = mix(vec3(0.035, 0.075, 0.15), vec3(0.28, 0.42, 0.62), clamp(wr.z * 0.5 + 0.5, 0.0, 1.0));
  env += vec3(1.0, 0.32, 0.08) * h * 1.35; // warm sunset horizon over cool steel
  float fr = 1.0 - nv; fr = fr * fr * fr;
  col += env * (0.12 + 0.78 * uMetal + fr * 0.25) * (1.0 - 0.55 * uGlass);
  float s2 = max(dot(N, normalize(vec3(0.7, -0.65, 0.2) + V)), 0.0); s2 *= s2; s2 *= s2;
  col += vec3(1.0, 0.45, 0.14) * s2 * (0.25 + 0.75 * uMetal) * (1.0 - 0.8 * uGlass); // highlight 2
  col *= mix(1.0, 0.42, uGlass);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <fog_fragment>
  #include <colorspace_fragment>
}`;

export function makeCompact() {
  let resources = new WeakMap();
  const originals = new Map(), shaders = new Set();
  let lastEnabled = false;

  function isEligible(o, m) {
    if (Array.isArray(m) || !m || !m.isMeshStandardMaterial || m.transparent || m.opacity < 1 || m.alphaTest > 0) return false;
    if (m.vertexColors || (o.geometry && o.geometry.attributes && o.geometry.attributes.color)) return false;
    if (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) * m.emissiveIntensity > 0.01) return false; // keep headlights emissive
    if (o.isSkinnedMesh || m.skinning || (o.morphTargetInfluences && o.morphTargetInfluences.length)) return false;
    const ma = o.geometry && o.geometry.morphAttributes;
    if (ma && Object.keys(ma).some(k => ma[k] && ma[k].length)) return false;
    for (const k in m) if (/map$/i.test(k) && m[k]) return false; // lowercase .map, roughnessMap, envMap; scene.environment is fine
    return true;
  }

  function getResource(m) {
    let r = resources.get(m);
    if (!r) {
      const sh = new T.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, fog: true, side: m.side,
        depthTest: m.depthTest, depthWrite: m.depthWrite, depthFunc: m.depthFunc,
        colorWrite: m.colorWrite, polygonOffset: m.polygonOffset,
        polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits,
        uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, {
          uColor: { value: m.color.clone() }, uMetal: { value: m.metalness || 0 }, uGlass: { value: 0 }
        }])
      });
      r = { sh }; resources.set(m, r); shaders.add(sh);
    }
    return r.sh;
  }

  function restoreAll() {
    for (const [o, m] of originals) o.material = m;
    originals.clear();
  }

  function sync(world, enabled) {
    if (!world || (!enabled && !lastEnabled)) return;
    lastEnabled = enabled;
    if (!enabled) { restoreAll(); return; }
    world.traverse(o => {
      if (!o.isMesh) return;
      const prev = originals.get(o);
      const src = prev && resources.get(prev)?.sh === o.material ? prev : o.material;
      if (prev && src !== prev) originals.delete(o);
      if (!isEligible(o,src)) { if (originals.has(o)) { o.material = originals.get(o); originals.delete(o); } return; }
      const sh = getResource(src), u = sh.uniforms;
      u.uColor.value.copy(src.color); u.uMetal.value = src.metalness || 0;
      u.uGlass.value = (src.transmission || 0) > 0 || /glass/i.test(src.name) ? 1 : 0;
      if (!originals.has(o)) originals.set(o, src);
      o.material = sh; // castShadow and all mesh flags untouched; repeated sync keeps sh
    });
  }

  function invalidate() { restoreAll(); lastEnabled = false; }
  function dispose() {
    restoreAll();
    for (const sh of shaders) sh.dispose();
    shaders.clear(); resources = new WeakMap(); lastEnabled = false;
  }
  return { sync, dispose, invalidate };
}

export function selfTest() {
  const assert = (v, msg) => { if (!v) throw new Error('selfTest: ' + msg); };
  const scene = new T.Scene();
  scene.environment = new T.Texture();
  scene.fog = new T.Fog(0x223344, 5, 40);
  const gold = new T.MeshStandardMaterial({ color: 0xd4a017, metalness: 0.9, side: T.DoubleSide, depthWrite: false });
  const orange = new T.MeshStandardMaterial({ color: 0xff6600 });
  const a = new T.Mesh(new T.BoxGeometry(), gold); a.castShadow = true;
  const truck = new T.Mesh(new T.BoxGeometry(), orange);
  const inst = new T.InstancedMesh(new T.BoxGeometry(), gold, 3); inst.setMatrixAt(0, new T.Matrix4());
  const texMat = new T.MeshStandardMaterial({ map: new T.Texture() });
  const tex = new T.Mesh(new T.BoxGeometry(), texMat);
  const vGeo = new T.BoxGeometry(); vGeo.setAttribute('color', new T.Float32BufferAttribute(new Array(vGeo.attributes.position.count * 3).fill(1), 3));
  const vCol = new T.Mesh(vGeo, new T.MeshStandardMaterial());
  const head = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial({ emissive: 0xffffff }));
  const trans = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial({ transparent: true }));
  const multi = new T.Mesh(new T.BoxGeometry(), [gold, gold]);
  scene.add(a, truck, inst, tex, vCol, head, trans, multi);
  const c = makeCompact();
  c.sync(scene, false); assert(a.material === gold, 'initial disabled state');
  c.sync(scene, true);
  const sh = a.material;
  assert(sh.isShaderMaterial && inst.material === sh && truck.material.isShaderMaterial, 'shader swap and per-material sharing');
  assert(truck.material.uniforms.uColor.value.getHex() === 0xff6600, 'orange base color preserved');
  assert(sh.vertexShader.includes('gl_Position = projectionMatrix * mvPosition') && sh.vertexShader.includes('n = im * n'), 'vertex GLSL');
  assert(sh.fragmentShader.includes('wr.z'), 'z-up reflection');
  assert(a.castShadow && sh.side === T.DoubleSide && sh.depthWrite === false && gold.depthWrite === false, 'flags preserved, source unmutated');
  assert(tex.material === texMat && vCol.material.isMeshStandardMaterial && head.material.isMeshStandardMaterial && trans.material.transparent && Array.isArray(multi.material), 'unsupported skipped');
  c.sync(scene, true); c.sync(scene, true);
  assert(a.material === sh && inst.material === sh && truck.material.isShaderMaterial, 'repeated sync no flicker');
  const late = new T.Mesh(new T.SphereGeometry(), new T.MeshPhysicalMaterial({ color: 0xff5500 })); scene.add(late);
  c.sync(scene, true); assert(late.material.isShaderMaterial && late.material !== sh, 'late addition');
  c.invalidate(); c.sync(scene, true); assert(a.material === sh && late.material.isShaderMaterial, 'invalidate + resync');
  c.sync(scene, false);
  assert(a.material === gold && inst.material === gold && truck.material === orange && late.material.isMeshPhysicalMaterial, 'exact restoration');
  c.sync(scene, true); c.dispose(); c.dispose();
  assert(a.material === gold && inst.material === gold && late.material.isMeshPhysicalMaterial, 'dispose restores and is idempotent');
  return true;
}
