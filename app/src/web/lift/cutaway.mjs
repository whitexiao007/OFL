// Decorative exhibit interpretation. All geometry is in the body frame, in metres.
// Plate edges are preserved from Blender. There is no CFD mesh in this view.
import * as T from "@local/web/node_modules/three/build/three.module.js";
import { OrbitControls } from "@local/web/node_modules/three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "@local/web/node_modules/three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "@local/web/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "@local/web/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js";
const vec = (...p) => new T.Vector3(...p);
const up = vec(0, 0, 1),
  yAxis = vec(0, 1, 0),
  rad = Math.PI / 180;
const clamp = T.MathUtils.clamp;
const specular = {
  brass: [0xffc64c, 0.86, 0.24, 0x351700],
  pale: [0xffe29e, 0.79, 0.2, 0x301c08],
  copper: [0xf67e21, 0.81, 0.33, 0x2a0c00],
  gun: [0x544838, 0.65, 0.4, 0x080809],
  steel: [0xbab5a5, 0.82, 0.31, 0x161410],
  dark: [0x16161d, 0.16, 0.45, 0x010207],
  ice: [0x6ffeff, 0.29, 0.29, 0x1dbeef],
};
function part([kind, mat, id, a, b, c, d]) {
  const A = () => vec(...a),
    B = () => vec(...b);
  let geo;
  const detail = (r) => (r > 0.075 ? 40 : r > 0.023 ? 22 : 10);
  switch (kind) {
    case "rod":
    case "bell": {
      const delta = B().sub(A());
      if (delta.lengthSq() === 0) throw Error("Empty rod");
      geo = new T.CylinderGeometry(
        d ?? c,
        c,
        delta.length(),
        detail(d ?? c),
        1,
        kind === "bell",
      );
      geo.applyQuaternion(
        new T.Quaternion().setFromUnitVectors(yAxis, delta.normalize()),
      );
      geo.translate(...A().lerp(B(), 0.5).toArray());
      break;
    }
    case "box":
      geo = (
        c ? new RoundedBoxGeometry(...b, 2, c) : new T.BoxGeometry(...b)
      ).translate(...a);
      break;
    case "ball":
      geo = new T.SphereGeometry(1, b[0] > 0.1 ? 64 : 16, b[0] > 0.1 ? 44 : 10)
        .scale(...b)
        .translate(...a);
      break;
    case "tube": {
      const closed = vec(...a[0]).distanceTo(vec(...a.at(-1))) < 0.0001;
      const curve = new T.CatmullRomCurve3(
        (closed ? a.slice(0, -1) : a).map((p) => vec(...p)),
        closed,
      );
      geo = new T.TubeGeometry(
        curve,
        closed ? 92 : Math.min(128, a.length * 6),
        b,
        detail(b),
        closed,
      );
      break;
    }
    case "ring":
      geo = new T.TorusGeometry(
        c,
        d,
        d > 0.016 ? 12 : 7,
        c > 0.2 ? 80 : detail(c),
      );
      geo
        .applyQuaternion(
          new T.Quaternion().setFromUnitVectors(up, B().normalize()),
        )
        .translate(...a);
      break;
    default:
      throw Error("Unknown part " + id);
  }
  // Keep the combined scene under a few dozen draw calls on mobile.
  geo.deleteAttribute("uv");
  if (!geo.index)
    geo.setIndex(
      Array.from({ length: geo.attributes.position.count }, (_, i) => i),
    );
  return geo;
}
function metalwork(items) {
  const parts = new Map(),
    groups = {};
  for (const item of items) {
    const key = item[2].split(".")[0] + "/" + item[1];
    if (!parts.has(key)) parts.set(key, []);
    parts.get(key).push(part(item));
  }
  for (const [key, geos] of parts) {
    const [category, tint] = key.split("/");
    const [color, metalness, roughness, emissive] = specular[tint];
    const material = new T.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive,
      side: ["Manifold", "Under", "Side"].includes(category)
        ? T.DoubleSide
        : T.FrontSide,
    });
    const mesh = new T.Mesh(mergeGeometries(geos), material);
    mesh.name = key;
    (groups[category] ??= new T.Group()).add(mesh);
    for (const geo of geos) geo.dispose();
  }
  return groups;
}
async function read(url) {
  const r = await fetch(url);
  if (!r.ok) throw Error("Missing exhibit file " + url.split("/").at(-1));
  return r;
}
async function panel(base, record, scale) {
  const data = await (await read(base + record.file)).arrayBuffer();
  const { n, lines, faces } = record;
  if (data.byteLength !== 6 * n + 4 * lines + 6 * faces)
    throw Error("Invalid panel");
  if (globalThis.crypto?.subtle) {
    const hash = await crypto.subtle.digest("SHA-256", data);
    if (
      Array.from(new Uint8Array(hash), (q) =>
        q.toString(16).padStart(2, "0"),
      ).join("") !== record.sha256
    )
      throw Error("Panel checksum");
  }
  const p = Float32Array.from(new Int16Array(data, 0, 3 * n), (v) => v * scale);
  const solid = new T.BufferGeometry();
  solid.setAttribute("position", new T.BufferAttribute(p, 3));
  solid.setIndex(
    new T.BufferAttribute(
      new Uint16Array(data, n * 6 + 4 * lines, faces * 3),
      1,
    ),
  );
  solid.computeVertexNormals();
  const wire = new T.BufferGeometry();
  wire.setAttribute("position", solid.attributes.position);
  wire.setAttribute("normal", solid.attributes.normal);
  wire.setIndex(
    new T.BufferAttribute(new Uint16Array(data, n * 6, lines * 2), 1),
  );
  return { solid, wire };
}
// A light edge response makes the outline readable while preserving the panel lines.
function coat({ gain, edge, tint, opacity, grid = false }) {
  return new T.ShaderMaterial({
    defines: grid ? { BODY_GRID: 1 } : {},
    uniforms: {
      gain: { value: gain },
      edge: { value: edge },
      tint: { value: new T.Color(tint) },
      density: { value: opacity },
    },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    forceSinglePass: true,
    vertexShader: `
      varying vec3 n,v,local,axis;
      void main(){
        vec4 q=modelViewMatrix*vec4(position,1.);
        n=normalMatrix*normal;v=-q.xyz;local=position;axis=normal;
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader: `
      varying vec3 n,v,local,axis;
      uniform float gain,edge,density; uniform vec3 tint;
      void main(){
        float f=dot(normalize(n),normalize(v));
        float rim=pow(max(1.-abs(f),0.),3.2);
        float g=gain+edge*rim;
        #ifdef BODY_GRID
          // Display contours on the skin, spaced in object coordinates.
          vec3 cell=local/.082;
          vec3 delta=max(vec3(.0001),fwidth(cell));
          vec3 d=abs(fract(cell+.5)-.5)/delta;
          vec3 weight=pow(abs(normalize(axis)),vec3(5.));
          weight=1.-weight/max(.001,weight.x+weight.y+weight.z);
          vec3 lines=(1.-smoothstep(vec3(.03),vec3(.86),d))*weight;
          lines*=1.-smoothstep(vec3(.21),vec3(.62),delta);
          g+=.51*max(max(lines.x,lines.y),lines.z);
          g*=.08+.92*smoothstep(-.08,.18,f);
        #else
          g*=.23+.77*smoothstep(-.13,.15,f);
        #endif
        gl_FragColor=vec4(tint,clamp(g*density,0.,1.));
      }`,
  });
}
function bodyshell([body, wheel, trim]) {
  const group = new T.Group();
  const shell = new T.Mesh(
    body.solid,
    coat({ tint: 0xedf5ff, gain: 0.022, edge: 0.76, opacity: 1, grid: true }),
  );
  const edge = new T.LineSegments(
    body.wire,
    coat({ tint: 0xedf6ff, gain: 0.035, edge: 0.15, opacity: 1 }),
  );
  group.add(shell, edge);
  const rim = new T.Mesh(
    wheel.solid,
    coat({ tint: 0xc2d6e6, gain: 0.071, edge: 0.2, opacity: 1 }),
  );
  const rimEdges = new T.LineSegments(
    wheel.wire,
    coat({ tint: 0xe2f3ff, gain: 0.094, edge: 0.081, opacity: 1 }),
  );
  for (const side of [-1, 1])
    for (const shift of [0, -2.72]) {
      const pivot = new T.Group();
      pivot.add(rim.clone(), rimEdges.clone());
      pivot.position.x = shift;
      pivot.scale.y = side;
      group.add(pivot);
    }
  group.add(
    new T.Mesh(
      trim.solid,
      coat({ tint: 0xc0eaff, gain: 0.34, edge: 0.34, opacity: 1 }),
    ),
  );
  return group;
}
function points() {
  const p = [];
  for (let x = -28; x <= 28; x++)
    for (let y = -27; y <= 27; y++) {
      if (x * x + y * y < 700) p.push(x * 0.28, y * 0.28, -0.12);
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  return new T.Points(
    geo,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { dpi: { value: 1 } },
      vertexShader:
        "uniform float dpi; varying float a;void main(){vec4 q=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*q;gl_PointSize=clamp(20./-q.z,1.75,3.2)*dpi;a=.54*(1.-smoothstep(3.,7.,length(position.xy)))*smoothstep(.72,1.45,length(position.xy*vec2(.46,1.)));}",
      fragmentShader:
        "varying float a;void main(){gl_FragColor=vec4(.63,.81,.96,a*(1.-smoothstep(.25,.48,length(gl_PointCoord-.5))));}",
    }),
  );
}
const target = [0.035, 0, 0.52];
const presets = {
  rear: [-132, 25],
  side: [-90, 6],
  front: [-48, 18],
  plan: [-180, 89.98],
  floor: [-88, -76, [0, 0, 0.3], 1.064],
  under: [-88, -76, [0, 0, 0.3], 1.064],
  lateral: [-67, -1, [1.69, -0.72, 0.273], 3.44],
  lateralLeft: [67, -1, [1.69, 0.72, 0.273], 3.44],
  // Underbody quadrants are named from the driver's forward-facing frame.
  jetFL: [117, -59, [0.94, 0.415, 0.127], 4.15],
  jetFR: [-117, -59, [0.94, -0.415, 0.127], 4.15],
  jetRL: [63, -59, [-0.94, 0.415, 0.127], 4.15],
  jetRR: [-63, -59, [-0.94, -0.415, 0.127], 4.15],
  underside: [-109, -55, [0.71, -0.16, 0.2], 2.06],
  vessel: [-119, 31, [-0.96, 0.03, 0.53], 1.68],
  charge: [-47, 20, [1.24, 0, 0.42], 1.8],
  bells: [-161, 12, [-1.48, 0, 0.49], 1.88],
};
// The recorded flight needs only the registered shell.
export async function loadFlightShell(base) {
  const manifest = await (await read(base + "shell.json")).json();
  const panels = await Promise.all([manifest.body, manifest.frontWheel, manifest.trim]
    .map(record => panel(base, record, manifest.scale)));
  return {body: bodyshell(panels)};
}
export async function loadDisplayModel(base = "assets/") {
  const [manifest, assembly] = await Promise.all(
    ["shell.json", "cutaway.json"].map(async (file) =>
      (await read(base + file)).json(),
    ),
  );
  const panels = await Promise.all(
    [manifest.body, manifest.frontWheel, manifest.trim].map((r) =>
      panel(base, r, manifest.scale),
    ),
  );
  const groups = metalwork(assembly.items),
    body = bodyshell(panels);
  groups.Test.visible = false;
  const root = new T.Group();
  root.name = "Exhibit";
  root.add(...Object.values(groups), body);
  return { root, groups, body, assembly };
}
export async function createCutaway(
  canvas,
  { base = "assets/", manual = false, bindExits } = {},
) {
  const { root, groups, body, assembly } = await loadDisplayModel(base);
  const gl = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
    preserveDrawingBuffer: manual,
  });
  gl.setClearColor(0x03060a, manual ? 1 : 0);
  gl.toneMapping = T.ACESFilmicToneMapping;
  gl.toneMappingExposure = 0.76;
  const world = new T.Scene(),
    cam = new T.PerspectiveCamera(25, 1, 0.09, 80);
  cam.up.copy(up);
  cam.position.set(-6, -7, 4);
  const room = new RoomEnvironment(),
    pmrem = new T.PMREMGenerator(gl);
  const env = pmrem.fromScene(room, 0.028);
  world.environment = env.texture;
  world.environmentIntensity = 0.88;
  room.dispose();
  pmrem.dispose();
  const key = (c, x, y, z, i) => {
    const light = new T.DirectionalLight(c, i);
    light.position.set(x, y, z);
    world.add(light);
  };
  key(0xffefcf, -4, -3, 5, 2.7);
  key(0xfff5d8, 3, 4, 1.5, 3.7);
  key(0xffefd2, 4, -1, -3, 1.7);
  world.add(new T.HemisphereLight(0xfff2cb, 0x8a7c72, 0.49));
  const dots = points();
  world.add(root, dots);
  const orbit = new OrbitControls(cam, canvas);
  orbit.enablePan = false;
  orbit.enableDamping = false;
  orbit.minDistance = 1.28;
  orbit.maxDistance = 26;
  orbit.zoomToCursor = false;
  orbit.rotateSpeed = 0.76;
  orbit.target.set(...target);
  orbit.enabled = !manual;
  let focus = "rear",
    alpha = 1,
    rotating = false,
    transition = null,
    drag = false,
    autoFit = true,
    frame = 0,
    last = 0,
    dirty = true,
    active = true;
  const draw = () => {
    gl.render(world, cam);
    dirty = false;
  };
  function resize(
    width = canvas.clientWidth,
    height = canvas.clientHeight,
    dpr = Math.min(2, devicePixelRatio),
  ) {
    if (!width || !height) return;
    gl.setPixelRatio(dpr);
    gl.setSize(width, height, false);
    dots.material.uniforms.dpi.value = dpr;
    cam.aspect = width / height;
    cam.updateProjectionMatrix();
    if (autoFit && !transition) pose(presets[focus], false);
    dirty = true;
  }
  function destination([az, el, centre = target, zoom = 1]) {
    const a = rad * az,
      e = rad * el;
    const ray = vec(
      Math.cos(a) * Math.cos(e),
      Math.sin(a) * Math.cos(e),
      Math.sin(e),
    );
    const right = up.clone().cross(ray).normalize(),
      above = ray.clone().cross(right);
    // Distance from centre required to fit the silhouette in the viewport.
    const k = Math.tan(0.5 * rad * cam.fov);
    let distance = 0;
    for (const x of [-2.18, 2.245])
      for (const y of [-1, 1])
        for (const z of [0, 1.14]) {
          const v = vec(x, y, z).sub(vec(...target));
          const extent = Math.max(
            Math.abs(v.dot(right)) / cam.aspect,
            Math.abs(v.dot(above)),
          );
          distance = Math.max(distance, v.dot(ray) + extent / (0.935 * k));
        }
    return { ray, r: distance / zoom, look: vec(...centre) };
  }
  function apply({ ray, r, look }) {
    orbit.target.copy(look);
    cam.position.copy(look).addScaledVector(ray, r);
    cam.lookAt(look);
    cam.updateMatrixWorld();
    dirty = true;
  }
  function current() {
    const v = cam.position.clone().sub(orbit.target);
    return { r: v.length(), ray: v.normalize(), look: orbit.target.clone() };
  }
  function pose(values, smooth = false) {
    const to = destination(values);
    transition = null;
    if (!smooth) {
      apply(to);
      return;
    }
    const from = current();
    transition = {
      start: performance.now(),
      from,
      to,
      turn: new T.Quaternion().setFromUnitVectors(from.ray, to.ray),
    };
  }
  function tintShell(amount) {
    alpha = clamp(amount, 0, 1);
    body.visible = alpha > 0;
    body.traverse((o) => {
      if (o.material) o.material.uniforms.density.value = alpha;
    });
    dirty = true;
  }
  function showTest(on) {
    groups.Test.visible = !!on;
    groups.Charge.visible = true;
    dirty = true;
  }
  function view(id, smooth = true) {
    if (!Object.hasOwn(presets, id)) throw Error("Unknown view");
    focus = id;
    autoFit = true;
    showTest(id === "floor");
    pose(presets[id], smooth);
  }
  function rotate(run) {
    rotating = run;
    if (run) {
      const { ray } = current();
      const az = Math.atan2(ray.y, ray.x) / rad;
      const el = Math.asin(ray.z) / rad;
      pose([az, clamp(el, -45, 45), target, 0.97], true);
      last = performance.now();
      autoFit = false;
    }
  }
  const update = (now) => {
    frame = 0;
    if (!active || manual) return;
    if (transition) {
      const { start, from, to, turn } = transition;
      const t = clamp((now - start) / 910, 0, 1),
        w = t * t * (3 - 2 * t);
      const q = new T.Quaternion().slerp(turn, w);
      apply({
        ray: from.ray.clone().applyQuaternion(q),
        r: T.MathUtils.lerp(from.r, to.r, w),
        look: from.look.clone().lerp(to.look, w),
      });
      if (t === 1) transition = null;
    } else if (rotating && !drag) {
      const step = clamp((now - last) / 1000, 0, 0.06);
      const v = current();
      v.ray.applyAxisAngle(up, step * 0.17);
      const yaw = Math.atan2(v.ray.y, v.ray.x) / rad;
      const need = destination([yaw, Math.asin(v.ray.z) / rad]).r;
      v.r = T.MathUtils.lerp(v.r, need * 1.04, clamp(step * 4, 0, 1));
      apply(v);
    }
    last = now;
    if (dirty) draw();
    if (rotating || transition) wake();
  };
  function wake() {
    if (!frame && active && !manual) frame = requestAnimationFrame(update);
  }
  orbit.addEventListener("start", () => {
    transition = null;
    autoFit = false;
    drag = true;
  });
  orbit.addEventListener("end", () => {
    drag = false;
    last = performance.now();
  });
  orbit.addEventListener("change", () => {
    dirty = true;
    wake();
  });
  showTest(false);
  resize();
  const observer = manual
    ? null
    : new ResizeObserver(() => {
        resize();
        wake();
      });
  observer?.observe(canvas);
  const unbind =
    !manual && bindExits ? bindExits(canvas, cam, assembly.items) : null;
  if (!manual) wake();
  return {
    view: (v, s = true) => {
      view(v, s);
      wake();
    },
    rotate: (v) => {
      rotate(v);
      wake();
    },
    shell: (v) => {
      tintShell(v);
      wake();
    },
    showTest: (v) => {
      showTest(v);
      wake();
    },
    activate(v) {
      active = v;
      if (v) {
        resize();
        wake();
      }
    },
    // Deterministic camera capture uses the same meshes and shader as the explorer.
    still({
      camera,
      shot = "rear",
      wire = 1,
      test = shot === "floor",
      grid = true,
      distance,
      tilt = 0,
    } = {}) {
      const v = camera ?? presets[shot];
      pose(v);
      if (distance) apply({ ...current(), r: distance });
      if (tilt) {
        cam.rotateZ(tilt * rad);
        cam.updateMatrixWorld();
      }
      tintShell(wire);
      showTest(test);
      dots.visible = grid;
      draw();
      const { calls, triangles, lines } = gl.info.render;
      return {
        calls,
        triangles,
        lines,
        items: assembly.items.length,
        study: assembly.study,
      };
    },
    resize,
    dispose() {
      active = false;
      unbind?.();
      observer?.disconnect();
      cancelAnimationFrame(frame);
      orbit.dispose();
      world.traverse((m) => {
        m.geometry?.dispose();
        m.material?.dispose();
      });
      env.dispose();
      gl.dispose();
    },
  };
}

function fetch(req){const s=typeof req==='string'?req:req.url;return globalThis.readEmbedded(s.startsWith('./')?'https://local.invalid/web/v3/'+s.slice(2):s)}
