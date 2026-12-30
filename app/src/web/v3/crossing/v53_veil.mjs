// Three banks share one shader. Each lip has its own post-lag speed and body axis.
import {mistProfile} from '@local/web/v3/crossing/v53_mist_profile.mjs';

export function createVeil(T, parent, ports, bank = 'lift') {
  if (!['lift','side','rear'].includes(bank)) throw Error('invalid jet bank');
  const lift=bank==='lift', sideJet=bank==='side';
  const first=lift?0:sideJet?4:6;
  const N = sideJet?2:4, PER = lift?325:sideJet?156:150, COUNT = N * PER;
  const profile={strength:0,length:0,bend:0,width:1};
  const width=lift?1:mistProfile(first,0,profile).width;
  const forward=new T.Vector3();
  const geo = new T.InstancedBufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute([
    -.5,-.5,0,  .5,-.5,0,  .5,.5,0,  -.5,.5,0
  ], 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute([0,0, 1,0, 1,1, 0,1], 2));
  geo.setIndex([0,1,2, 0,2,3]);

  let state = 987654321 + first * 17021;
  const rnd = () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  const seeds = new Float32Array(COUNT * 4), cols = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const col = Math.floor(i / PER), slot = i % PER;
    cols[i] = col;
    // Stratified longitudinal phases give an even, continuous column instead of clumps.
    seeds[i * 4] = (slot + rnd()) / PER;
    seeds[i * 4 + 1] = rnd();
    seeds[i * 4 + 2] = rnd();
    seeds[i * 4 + 3] = rnd();
  }
  geo.setAttribute('aSeed', new T.InstancedBufferAttribute(seeds, 4));
  geo.setAttribute('aCol', new T.InstancedBufferAttribute(cols, 1));
  geo.instanceCount = COUNT;

  const origins = [], dirs = [], sides = [], bins = [];
  // Pad uniforms for two side jets. The two unused slots have no geometry.
  for (let i = 0; i < 4; i++) {
    const port = ports[first + Math.min(i,N-1)], p = port.p, n = port.n;
    origins.push(new T.Vector3(p[0], p[1], p[2]));
    const d = new T.Vector3(n[0], n[1], n[2]).normalize();
    dirs.push(d);
    const ref = Math.abs(d.z) < .9 ? new T.Vector3(0,0,1) : new T.Vector3(1,0,0);
    const s = new T.Vector3().crossVectors(d, ref).normalize();
    sides.push(s);
    bins.push(new T.Vector3().crossVectors(d, s).normalize());
  }

  const uniforms = {
    uTime: { value: 0 }, uFade: { value: 1 },
    uJets: { value: new T.Vector4(0,0,0,0) }, uLens: { value: new T.Vector4(0,0,0,0) },
    uWidth: {value:width}, uLift: {value:lift?1:0}, uBend: {value:new T.Vector4(0,0,0,0)},
    uOrigin: { value: origins }, uDir: { value: dirs },
    uSide: { value: sides }, uBin: { value: bins }
  };
  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: true,
    toneMapped: false, side: T.FrontSide,
    vertexShader: `
      attribute vec4 aSeed;
      attribute float aCol;
      uniform float uTime;
      uniform vec4 uJets, uLens, uBend;
      uniform float uWidth, uLift;
      uniform vec3 uOrigin[4], uDir[4], uSide[4], uBin[4];
      varying vec2 vUv;
      varying vec4 vSeed;
      varying float vLife, vJet, vAlpha, vWorldZ, vLift;
      void main() {
        vLift = uLift;
        vUv = uv; vSeed = aSeed; vLife = 0.0; vJet = 0.0;
        vAlpha = 0.0; vWorldZ = -1.0;
        int ci = int(aCol + 0.5);
        float jet = uJets[ci], len = uLens[ci];
        if (jet <= 0.0 || len <= 0.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        vec3 o = uOrigin[ci], d = uDir[ci], s = uSide[ci], b = uBin[ci];
        // Fast continuous advection driven only by deterministic time.
        float life = fract(aSeed.x + uTime * (0.85 + 0.45 * aSeed.y));
        float dist = life * len;
        float billow = smoothstep(0.02, 2.1, dist);
        float spread = (0.024 + 0.040 * dist + 0.115 * billow)
                     * (0.85 + 0.36 * sin(dist*8.0-uTime*12.0+aCol))
                     * (0.55 + 0.45 * jet);
        float ang = aSeed.z * 6.2831853 + life * 2.4;
        vec2 crossP = vec2(cos(ang), sin(ang)) * spread * (0.11 + 1.01 * aSeed.w);
        // Irregular centerline keeps the column cohesive yet organic.
        float swayA = sin(life * 7.3 + uTime * 1.9 + aCol * 1.7) * 0.016 * life;
        float swayB = sin(life * 15.1 - uTime * 2.7 + aCol) * 0.007 * life;
        crossP += vec2(swayA + swayB, swayA * 0.6 - swayB);
        vec3 center = o + d * dist + uWidth * (s * crossP.x + b * crossP.y);
        center.x -= (uLift*0.09 + uBend[ci]) * life * life;
        float envelope = smoothstep(0.0, 0.014, life) * (1.0 - smoothstep(0.78, 1.0, life));
        float size = (0.132 + 0.147 * dist + 0.172 * billow + 0.128 * aSeed.w)
                   * (0.58 + 0.42 * jet) * (0.69 + 0.39 * aSeed.y);
        // Keep four distinct roots. Loosen and fade the edges into the older
        // world-space mist that is already drifting away from the car.
        if (uLift < 0.5) {
          size *= mix(0.79,1.03,smoothstep(0.0,0.62,life));
          envelope *= 1.0-smoothstep(0.49,1.03,life);
        }
        size *= uWidth;
        vec4 mv = modelViewMatrix * vec4(center, 1.0);
        // Place a separate rolling cloud at the intersection of the current jet
        // axis with the road. Avoid dragging old smoke or a floor along the roll.
        if (uLift > 0.5 && aSeed.y < 0.33) {
          vec3 lip = (modelMatrix * vec4(o, 1.0)).xyz;
          vec3 axis = mat3(modelMatrix)*d;
          float travel = lip.z / max(-axis.z,0.03);
          float impinge = smoothstep(0.34,0.85,-axis.z) * smoothstep(0.0,0.10,lip.z)
                        * (1.0 - smoothstep(0.70,1.06,travel / max(len,0.1)));
          float e = fract(aSeed.x + (0.80+0.22*aSeed.z)*uTime);
          float a = aSeed.z*6.2831853 + e*0.6;
          float reach = (0.07 + e*(1.55+0.45*aSeed.w)) * (0.43+0.57*jet);
          float lift = (0.09 + 0.38*aSeed.w)*sin(e*3.1415926);
          vec3 hub = lip + travel*axis;
          hub.xy += reach*vec2(cos(a)-0.25*e,sin(a));
          hub.z = 0.035 + lift * (0.42+0.58*sin(2.7*a-3.2*e)) * min(1.0,travel);
          mv = viewMatrix*vec4(hub,1.);
          size = (0.37+0.60*e+0.21*aSeed.w)*(0.40+jet*0.6);
          life = 0.5 + e*0.48;
          envelope = impinge * smoothstep(0.,0.07,e) * (1.0-smoothstep(.25,1.,e));
        }
        float spin = aSeed.z * 6.2831853 + life * 0.8;
        float cs = cos(spin), sn = sin(spin);
        vec2 corner = vec2(position.x * cs - position.y * sn,
                           position.x * sn + position.y * cs);
        vec3 cornerOffsetView = vec3(corner * size * vec2(1.0, 1.12), 0.0);
        vec3 cornerView = mv.xyz + cornerOffsetView;
        // True altitude of this rotated billboard corner: world up expressed in view space.
        vec3 worldUpView = (viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz;
        vWorldZ = cameraPosition.z + dot(cornerView, worldUpView);
        vLife = life; vJet = jet;
        vAlpha = envelope * jet * mix(1.16,1.0,uLift);
        gl_Position = projectionMatrix * vec4(cornerView, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uFade;
      varying vec2 vUv;
      varying vec4 vSeed;
      varying float vLife, vJet, vAlpha, vWorldZ, vLift;
      float h21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vn(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0,0.0)), f.x),
                   mix(h21(i + vec2(0.0,1.0)), h21(i + vec2(1.0,1.0)), f.y), f.y);
      }
      void main() {
        if (vWorldZ < 0.02 || vJet <= 0.0 || vAlpha <= 0.0) discard;
        vec2 q = vUv * 2.0 - 1.0;
        float r2 = dot(q, q);
        if (r2 > 1.0) discard;
        float soft = exp(-r2 * 3.2) * (1.0 - smoothstep(0.66, 1.0, r2));
        vec2 np = q * (2.4 + 2.5 * vLife) + vSeed.yz * 23.0 + vec2(vLife * 3.0, -vLife * 2.0);
        float n = vn(np) * 0.65 + vn(np * 2.13 + 7.1) * 0.35;
        float wisps = smoothstep(0.20, 0.76, n + (1.0 - vLife) * 0.18);
        float alpha = soft * (0.09 + 0.91 * wisps) * vAlpha * uFade * 0.435;
        alpha *= mix(smoothstep(0.02,0.09,vWorldZ),1.0,vLift);
        // Preserve the lip colors when both visual layers are enabled.
        if (uFade < 0.5) alpha *= mix(0.11, 0.88, smoothstep(0.15, 0.82, vLife));
        if (alpha < 0.002) discard;
        vec3 rootCol = vec3(0.35, 0.76, 1.0);
        vec3 tailCol = vec3(0.70, 0.89, 1.0);
        vec3 col = mix(rootCol, tailCol, smoothstep(0.05, 0.85, vLife));
        col *= 0.90 + 0.24 * n;
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `
  });

  const mesh = new T.Mesh(geo, material);
  mesh.name = 'Mist-' + bank;
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  mesh.visible = false;
  parent.add(mesh);

  let fade = 1, disposed = false;
  const lastLens = Array(N).fill(0);
  const lastJets = Array(N).fill(0);

  function update(sample, withField = false) {
    if (disposed) return;
    const t = Number.isFinite(sample.t) ? sample.t : 0;
    // Stateless per-sample mode opacity: never time- or history-dependent.
    fade = withField ? 0.30 : 1;

    mesh.position.set(sample.p[0], sample.p[1], sample.p[2]);
    mesh.quaternion.set(sample.q[1], sample.q[2], sample.q[3], sample.q[0]);
    uniforms.uTime.value = t;

    let active = 0;
    const js = uniforms.uJets.value, ls = uniforms.uLens.value;
    let drift=0;
    if (sideJet) {
      const f=forward.set(1,0,0).applyQuaternion(mesh.quaternion);
      const v=sample.v;
      const u=f.x*v[0]+f.y*v[1]+f.z*v[2];
      drift=Number.isFinite(u)?Math.max(-1,Math.min(1,u/13)):0;
    }
    for (let i=0; i<N; i++) {
      const rawSpeed=sample.jets[first+i];
      if (lift) {
        const speed=Number.isFinite(rawSpeed)?Math.max(0,rawSpeed):0;
        const jet=Math.min(1,speed/308.44);
        lastJets[i]=speed>=1?jet:0;
        lastLens[i]=speed>=1?0.45+3.55*Math.pow(jet,0.65):0;
      } else {
        mistProfile(first+i,rawSpeed,profile);
        lastJets[i]=profile.strength;
        lastLens[i]=profile.length;
        uniforms.uBend.value.setComponent(i,drift*profile.bend);
      }
      if (lastLens[i]>0) active++;
      js.setComponent(i,lastJets[i]);
      ls.setComponent(i,lastLens[i]);
    }
    uniforms.uFade.value = fade;
    mesh.visible = active > 0;
  }

  function clear() {
    mesh.visible = false;
    fade = 0;
    uniforms.uFade.value = 0;
    uniforms.uTime.value = 0;
    uniforms.uJets.value.set(0,0,0,0);
    uniforms.uLens.value.set(0,0,0,0);
    uniforms.uBend.value.set(0,0,0,0);
    for (let i = 0; i < N; i++) lastJets[i] = lastLens[i] = 0;
  }

  function stats() {
    const active = lastLens.reduce((a, x) => a + (x > 0 ? 1 : 0), 0);
    return {
      active, count: active * PER, visible: mesh.visible,
      opacity: mesh.visible ? fade : 0,
      lengths: lastLens.slice()
    };
  }

  function dispose() {
    if (disposed) return;
    clear();
    disposed = true;
    mesh.removeFromParent();
    geo.dispose();
    material.dispose();
    mesh.visible = false;
  }

  return { update, clear, dispose, stats };
}
