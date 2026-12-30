import * as T from '@local/web/node_modules/three/build/three.module.js';

const MAX_STOPS = 32;
const fail = (c, m) => { if (!c) throw new Error(m); };
const finite = Number.isFinite;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function paletteData(p) {
  fail(Array.isArray(p) && p.length >= 2 && p.length <= MAX_STOPS, 'palette stops');
  const pos = new Float32Array(MAX_STOPS);
  const col = Array.from({ length: MAX_STOPS }, () => new T.Vector3());
  let last = -Infinity;
  p.forEach((s, i) => {
    fail(Array.isArray(s) && s.length === 2 && finite(s[0]) && s[0] > last, 'palette position');
    fail(typeof s[1] === 'string' && /^#[0-9a-f]{6}$/i.test(s[1]), 'palette color');
    last = s[0]; pos[i] = s[0];
    const n = parseInt(s[1].slice(1), 16);
    col[i].set(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  });
  return { pos, col, count: p.length };
}

export function floorMap(scene, meta, palette) {
  fail(scene && typeof scene.add === 'function' && typeof scene.remove === 'function', 'scene');
  fail(meta && Number.isInteger(meta.w) && Number.isInteger(meta.h) && meta.w > 0 && meta.h > 0, 'dimensions');
  const { w, h, xmin, xmax, ymin, ymax, limits } = meta;
  fail([xmin, xmax, ymin, ymax].every(finite) && xmax > xmin && ymax > ymin, 'extents');
  fail(limits && finite(limits.speed) && limits.speed > 0 && finite(limits.pressure) && limits.pressure > 0, 'limits');
  const palettes = { speed: paletteData(palette?.speed), pressure: paletteData(palette?.pressure) };

  // Normalized RGBA8 avoids float-linear filtering support issues on mobile WebGL2.
  const data = new Uint8Array(w * h * 4);
  const texture = new T.DataTexture(data, w, h, T.RGBAFormat, T.UnsignedByteType);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.wrapS = texture.wrapT = T.ClampToEdgeWrapping;

  const uniforms = {
    uMap: { value: texture }, uMode: { value: 0 }, 
    uCount: { value: palettes.speed.count },
    uPos: { value: palettes.speed.pos.slice() }, uCol: { value: palettes.speed.col.map(v => v.clone()) }
  };
  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false,
    vertexShader: `varying vec2 vUv;varying vec2 vLocal;void main(){vUv=uv;vLocal=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `precision highp float;uniform sampler2D uMap;uniform int uMode,uCount;uniform float uPos[${MAX_STOPS}];uniform vec3 uCol[${MAX_STOPS}];varying vec2 vUv;varying vec2 vLocal;
void main(){vec3 raw=texture2D(uMap,vUv).rgb;float x=uMode==0?raw.r:clamp((raw.g*255.-128.)/127.,-1.,1.);
vec3 c=uCol[0];for(int i=1;i<${MAX_STOPS};i++){if(i>=uCount)break;if(x<=uPos[i]){c=mix(uCol[i-1],uCol[i],clamp((x-uPos[i-1])/max(uPos[i]-uPos[i-1],.000001),0.,1.));break;}c=uCol[i];}
vec2 d=abs(fract(vLocal+.5)-.5),fw=max(fwidth(vLocal),vec2(.0001));float g=max(1.-smoothstep(0.,1.2,d.x/fw.x),1.-smoothstep(0.,1.2,d.y/fw.y));c=mix(c,vec3(.75),g*.12);
float q=x*(uMode==0?10.:8.),qd=abs(fract(q-.5)-.5),qw=max(fwidth(q),.0001),gm=length(vec2(dFdx(x),dFdy(x)));float line=(1.-smoothstep(qw*.4,qw*1.4,qd))*smoothstep(.0002,.002,gm);c=mix(c,vec3(.02),line*.25);
float a=uMode==0?.96:.03+.92*smoothstep(0.,.55,abs(x));gl_FragColor=vec4(clamp(c,0.,1.),a);}`
  });

  const geometry = new T.PlaneGeometry(xmax - xmin, ymax - ymin);
  const mesh = new T.Mesh(geometry, material);
  const root = new T.Group();
  root.position.z = 0.02;
  mesh.position.set((xmax + xmin) / 2, (ymin + ymax) / 2, 0);
  mesh.renderOrder = 1;
  root.add(mesh); scene.add(root);

  let quantity = 'speed', current = null, dead = false;
  const st = { quantity, min: 0, max: 0, finiteCount: 0, clamped: { negative: 0, positive: 0, total: 0 } };
  function setQuantity(key) {
    fail(key === 'speed' || key === 'pressure', 'quantity');
    quantity = key; const p = palettes[key], u = uniforms;
    u.uMode.value = key === 'speed' ? 0 : 1; u.uCount.value = p.count;
    u.uPos.value.set(p.pos);
    for (let i = 0; i < p.col.length; i++) u.uCol.value[i].copy(p.col[i]);
  }
  function update(frame, next = quantity) {
    fail(!dead, 'disposed');
    fail(frame && frame.field instanceof Float32Array && frame.field.length === w * h * 3, 'field');
    fail(frame.state instanceof Float32Array && frame.state.length === 30, 'state');
    const f = frame.field;
    for (let i = 0; i < f.length; i++) fail(finite(f[i]), 'nonfinite field');
    for (let i = 0; i < 30; i++) fail(finite(frame.state[i]), 'nonfinite state');
    setQuantity(next);
    for (let i = 0, j = 0; i < f.length; i += 3, j += 4) {
      data[j] = Math.round(clamp(f[i] / limits.speed, 0, 1) * 255);
      fail(f[i] >= 0, 'negative speed');
      const dp = f[i + 1], g = .5 + .5 * Math.sign(dp) * Math.min(1, Math.sqrt(Math.abs(dp) / limits.pressure));
      data[j + 1] = Math.round((2 * g - 1) * 127 + 128);
      data[j + 2] = Math.round(clamp(f[i + 2], 0, 1) * 255); data[j + 3] = 255;
    }
    texture.needsUpdate = true;
    root.position.x = frame.state[0]; root.position.y = frame.state[1]; current = frame;
  }
  function stats() {
    fail(!dead, 'disposed');
    let mn = Infinity, mx = -Infinity, n = 0, neg = 0, pos = 0;
    if (current) {
      const f = current.field, off = quantity === 'speed' ? 0 : 1, lim = limits[quantity];
      for (let i = off; i < f.length; i += 3) {
        const v = f[i]; mn = Math.min(mn, v); mx = Math.max(mx, v); n++;
        if (v < -lim) neg++; else if (v > lim) pos++;
      }
    }
    st.quantity = quantity; st.min = n ? mn : 0; st.max = n ? mx : 0; st.finiteCount = n;
    st.clamped.negative = neg; st.clamped.positive = pos; st.clamped.total = neg + pos;
    return {...st, clamped:{...st.clamped}};
  }
  function dispose() {
    if (dead) return; dead = true; scene.remove(root);
    geometry.dispose(); material.dispose(); texture.dispose();
  }
  return { root, update, dispose, view: () => quantity, stats };
}

export function selfTest() {
  const ok = (c, m) => { if (!c) throw new Error(m); };
  const scene = new T.Scene();
  const palette = { speed: [[0, '#0000ff'], [1, '#ffff00']], pressure: [[-1, '#0000ff'], [0, '#ffffff'], [1, '#ff0000']] };
  const meta = { w: 3, h: 2, xmin: -2, xmax: 1, ymin: -1, ymax: 2, limits: { speed: 140, pressure: 30000 } };
  const m = floorMap(scene, meta, palette), f = new Float32Array(18);
  f.set([0, 0, 0, 140, 30000, 0, 280, -45000, 0, 70, -30000, 1, 20, -30000, 0, 30, 15, 0]);
  const state = new Float32Array(30); state[0] = 5; state[1] = -7;
  m.update({ field: f, state }, 'speed');
  ok(m.view() === 'speed' && m.stats().min === 0 && m.stats().max === 280 && m.stats().clamped.total === 1, 'speed stats');
  ok(m.root.position.x === 5 && m.root.position.y === -7, 'position');
  m.update({ field: f, state }, 'pressure');
  const s = m.stats();
  ok(m.view() === 'pressure' && s.max === 30000 && s.min === -45000 && s.clamped.negative === 1 && s.clamped.positive === 0 && s.clamped.total === 1, 'pressure boundary stats');
  const tex = m.root.children[0].material.uniforms.uMap.value;
  ok(tex.type === T.UnsignedByteType && tex.image.data[1] === 128 && tex.image.data[5] === 255 && tex.image.data[9] === 1, 'exact pressure center byte');
  let threw = 0;
  const bad = f.slice(); bad[4] = NaN;
  try { m.update({ field: bad, state }); } catch { threw++; }
  bad[4] = Infinity;
  try { m.update({ field: bad, state }); } catch { threw++; }
  try { m.update({ field: new Float32Array(4), state }); } catch { threw++; }
  try { m.update({ field: f, state: new Float32Array(2) }); } catch { threw++; }
  try { m.update({ field: f, state }, 'other'); } catch { threw++; }
  ok(threw === 5, 'validation'); m.dispose(); m.dispose(); scene.remove(m.root);
  return true;
}
