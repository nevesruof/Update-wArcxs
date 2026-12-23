import * as THREE from "./vendor/three-r170.js?v=28";
import { Path, V3, aim, band, bakeEnv, canvasTexture, clamp, cue, decay, ease, ease2, fit, lightCard, loadModel, mix, modelUrl, note, sharedModel, NOISE, rbox, tall, view as frame, weld, wordTexture } from "./kit.js?v=28";
import { copyPorsche, loadPorsche, LENGTH, LENS, PROFILE } from "./porsche.js?v=28";

const STEP = 13, SPAN = 0.94 / 5, WALL = 16, SUN = 7.6, SKY = 0.85;
const LAMPS = new Set(["Object_72", "Object_147", "Object_150"]);

const BUTTONS = [
  [["F-", -0.543, -0.296], ["F+", 0.543, -0.296]], [["RVS", -0.565, -0.132], ["DRK", 0.565, -0.132]], [["OK", -0.582, 0.03], ["FCY", 0.582, 0.03]],
  [["CRK", -0.659, 0.366], ["WIP", 0.659, 0.366]], [["RAD", -0.8, 0.445], ["DISPLAY", 0.8, 0.445]], [["HB", -0.944, 0.527], ["PIT", 0.944, 0.527]],
].flat();

const SCALE = [1, 1.335, 1.5, 2, 2.245, 2.67], HEAD = { arm: 0.4257, at: 0.327 };

const DRIFT = [
  [0, 0, 0, 0], [0.24, -0.04, 0.05, 4.4], [0.53, 0.42, 0.52, -35.6], [0.82, 0.73, 0.76, -107.6], [1.05, 0.37, 0.76, -165.6], [1.26, -0.25, 0.9, -207.6],
  [1.48, -0.75, 1.4, -244.6], [1.69, -0.85, 2.12, -282.6], [1.91, -0.47, 2.82, -325.6], [2.12, 0.15, 3.12, -372.6], [2.34, 0.67, 2.9, -420.6], [2.55, 0.69, 2.42, -462.6],
  [2.77, 0.23, 2.12, -485.6], [2.98, -0.35, 2, -459.6], [3.2, -0.75, 1.62, -409.6], [3.41, -0.75, 1.02, -371.6], [3.63, -0.43, 0.46, -354.6], [3.87, -0.09, 0.08, -357.1], [4.13, 0, 0, -360],
];
const NOSE = -0.74, AXLE = 1.35, TRACK = 0.82, RUN = DRIFT.at(-1)[0];

function curve(times, values) {
  const last = times.length - 1, slope = new Array(last + 1).fill(0), c = [0], d = [0], h = times.map((t, i) => times[i + 1] - t);
  for (let i = 1; i < last; i++) {
    const a = 1 / h[i - 1], b = 1 / h[i], m = 2 * (a + b) - a * c[i - 1];
    c[i] = b / m; d[i] = (3 * ((values[i] - values[i - 1]) * a * a + (values[i + 1] - values[i]) * b * b) - a * d[i - 1]) / m;
  }
  for (let i = last - 1; i > 0; i--) slope[i] = d[i] - c[i] * slope[i + 1];
  return (t) => {
    let i = 0;
    while (i < last - 1 && t > times[i + 1]) i++;
    const w = h[i], u = clamp((t - times[i]) / w), rise = (values[i + 1] - values[i]) / w, p = slope[i], q = slope[i + 1], b = 3 * rise - 2 * p - q, a = p + q - 2 * rise;
    return { at: values[i] + w * u * (p + u * (b + u * a)), speed: p + u * (2 * b + 3 * u * a), push: (2 * b + 6 * u * a) / w };
  };
}

export function createObjects({ renderer, lite, calm, prepare, dive }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 90);
  const post = { bloom: 0.07, k: 0.03, ca: 0.25, vig: 0.4, grain: 0.022, fade: 0 };

  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.BoxGeometry(24, 14, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.52, 0.51, 0.49), side: THREE.BackSide })));
  lightCard(env, 24, 24, [0, -4, 0], 0.34, [1, 0.97, 0.93], [0, 0, 0.001]);
  [-9, -4.6, -0.2].forEach((x) => lightCard(env, 2, 9, [x, 3, 11], 9, [1, 0.95, 0.86], [0, 2, 0]));
  lightCard(env, 10, 3, [0, 6.9, 0], 2.4, [0.86, 0.93, 1]);
  lightCard(env, 2.2, 12, [6, 0, 8], 0.015);
  lightCard(env, 1.6, 12, [-10, 0, 1], 0.015);
  lightCard(env, 14, 1, [0, 0.4, -11], 0.015);
  scene.environment = bakeEnv(renderer, env);
  const bend = 1.5, line = [[13, 0]];
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 0.5; line.push([bend - Math.sin(a) * bend, bend - Math.cos(a) * bend]); }
  line.push([0, WALL]);
  const sweep = new THREE.BufferGeometry(), X0 = -14, X1 = STEP * 4 + 16, pos = [], nor = [], idx = [];
  line.forEach(([z, y], i) => {
    const [za, ya] = line[Math.max(0, i - 1)], [zb, yb] = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(zb - za, yb - ya);
    const n = i === 0 ? [0, 1, 0] : i === line.length - 1 ? [0, 0, 1] : [0, -(zb - za) / l, (yb - ya) / l];
    pos.push(X0, y, z, X1, y, z); nor.push(...n, ...n);
    if (i) { const a = i * 2 - 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  sweep.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  sweep.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  sweep.setIndex(idx);
  const MINI = 3.5 / LENGTH, NEST = V3(STEP * 4, 0.3, 2.9), spill = { uSpill: { value: 0 }, uHeading: { value: new THREE.Vector2(0, 1) } };
  const LAMPLIGHT = `
    uniform float uSpill; uniform vec2 uHeading;
    vec3 lamplight(vec3 at, vec3 n){
      vec3 q = at - vec3(${NEST.toArray().map((v) => v.toFixed(3)).join(", ")});
      q = vec3(q.x*uHeading.y - q.z*uHeading.x, q.y, q.x*uHeading.x + q.z*uHeading.y);
      n = vec3(n.x*uHeading.y - n.z*uHeading.x, n.y, n.x*uHeading.x + n.z*uHeading.y);
      float sum = 0.0;
      for (int i = 0; i < 2; i++) {
        vec3 d = q - vec3(i == 0 ? ${(LENS.x * MINI).toFixed(4)} : ${(-LENS.x * MINI).toFixed(4)}, ${(LENS.y * MINI).toFixed(4)}, ${(LENS.z * MINI).toFixed(4)});
        float ahead = max(d.z, 0.0), r = length(d);
        vec2 off = vec2(d.y + ahead*0.13, d.x*0.62)/(0.05 + ahead*0.4);
        sum += smoothstep(0.0, 0.12, ahead)*exp(-dot(off, off))*clamp(dot(n, -d/r)*1.4 + 0.05, 0.0, 1.0)/(0.16 + r*r*0.3);
      }
      return vec3(0.92, 0.96, 1.0)*sum*uSpill;
    }`;
  const lampOn = (sh, n) => {
    Object.assign(sh.uniforms, spill);
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `if (uSpill > 0.001) outgoingLight += diffuseColor.rgb*lamplight(vAt, ${n});\n#include <opaque_fragment>`);
  };
  const plaster = new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.94, envMapIntensity: 0.32 });
  plaster.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt;\n${NOISE}${LAMPLIGHT}`)
      .replace("#include <color_fragment>", `
        vec2 q = vec2(vAt.x, vAt.y - vAt.z);
        float cloud = fbm(q*0.7), fine = vnoise(q*vec2(70.0, 34.0));
        diffuseColor.rgb *= 0.9 + 0.13*cloud + 0.035*(fine - 0.5);
        float cut = min(abs(fract(q.x/6.5 + 0.5) - 0.5)*6.5, abs(vAt.y - 5.6));
        diffuseColor.rgb *= 1.0 - 0.45*smoothstep(0.014, 0.006, cut);`);
    lampOn(sh, "normalize(cross(dFdx(vAt), dFdy(vAt)))");
  };
  const room = new THREE.Mesh(sweep, plaster);
  room.receiveShadow = true;
  scene.add(room);

  const DIR = V3(-0.78, 0.62, 0.8).normalize();
  const sun = new THREE.DirectionalLight(0xffecd2, SUN);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(lite ? 1024 : 3072);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 10.5, bottom: -7.5, near: 1, far: 60 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = lite ? 1.5 : 2.2;
  sun.shadow.autoUpdate = false;
  const sky = new THREE.HemisphereLight(0xdbe5f3, 0xb9a992, SKY);
  scene.add(sun, sun.target, sky);

  const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const shutter = new THREE.Group();
  const Z = 12, throwX = (DIR.x / DIR.z) * (Z - 2.4), throwY = (DIR.y / DIR.z) * (Z - 2.4);
  for (let i = -1; i <= 5; i++) {
    const open = i * STEP + throwX;
    const post_ = new THREE.Mesh(new THREE.BoxGeometry(STEP - 6.6, 30, 0.2), unseen);
    post_.position.set(open + STEP / 2, 8, Z);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 30, 0.2), unseen);
    bar.position.set(open + 1.35, 8, Z);
    shutter.add(post_, bar);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(STEP * 9, 10, 0.2), unseen);
  lintel.position.set(STEP * 2, throwY + 5.6 + 5, Z);
  shutter.add(lintel);
  shutter.traverse((o) => { o.castShadow = Boolean(o.isMesh); o.frustumCulled = false; });
  scene.add(shutter);

  const concrete = new THREE.MeshStandardMaterial({ color: 0x8d887e, roughness: 0.92, envMapIntensity: 0.4 });
  concrete.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = (modelMatrix*vec4(position, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt;\n${NOISE}${LAMPLIGHT}`)
      .replace("#include <color_fragment>", `
        vec2 q = abs(normalize(cross(dFdx(vAt), dFdy(vAt))).y) > 0.5 ? vAt.xz : vec2(vAt.x + vAt.z, vAt.y);
        float pit = smoothstep(0.8, 0.88, vnoise(q*58.0))*smoothstep(0.35, 0.65, vnoise(q*2.0));
        diffuseColor.rgb *= (0.8 + 0.34*fbm(q*2.4))*(0.95 + 0.1*vnoise(q*190.0))*(1.0 - 0.55*pit);`);
    lampOn(sh, "normalize(cross(dFdx(vAt), dFdy(vAt)))");
  };
  const slate = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.36, metalness: 0.2, envMapIntensity: 0.6 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe4e5e8, roughness: 0.09, metalness: 1, envMapIntensity: 1.25 });

  const pieces = window.takeProfile?.pieces || [];
  const spots = [
    { block: [3.4, 0.62, 2.5], z: 3.1, yaw: -0.42, word: [0.35, 2.85], load: () => loadModel(modelUrl("ps2")).then(console_) },
    { block: [3.1, 1.05, 1.5], z: 3.0, yaw: 0.34, word: [0, 2.75], load: () => sharedModel("hdd").then((m) => drive(m.clone(true))) },
    { block: [2.3, 0.95, 2.3], z: 2.9, yaw: -0.3, word: [0, 3.1], dark: true, load: () => loadPorsche().then(steering) },
    { block: null, z: 0, yaw: 0, word: [0, 2.5], load: () => sharedModel("huracan").then((m) => parked(m.clone(true))) },
    { block: [4.4, NEST.y, 2.6], z: NEST.z, yaw: -Math.PI / 2, word: [0.2, 2.75], load: () => loadPorsche().then(miniature) },
  ];
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9b8b4, metalness: 1, roughness: 0.28 });
  const lathe = (r, h, x, y, z, target) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 40), steel); m.position.set(x, y, z); target.add(m); return m; };
  let tray = null, led = null;
  function console_(model) {
    const g = fit(model, 2.85, "x"), whole = model.getObjectByName("PS2_Body_M_PS2_Details_0"), { geometry } = whole, { index } = geometry, at = geometry.attributes.position;
    g.updateMatrixWorld(true);
    const box = new THREE.Box3(V3(0.238, 0.321, -1.107), V3(1.072, 0.432, 0.012)), v = V3(), inside = new Uint8Array(at.count), lists = [[], []];
    for (let i = 0; i < at.count; i++) inside[i] = box.containsPoint(v.fromBufferAttribute(at, i).applyMatrix4(whole.matrixWorld)) ? 1 : 0;
    for (let i = 0; i < index.count; i += 3) { const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]; lists[inside[t[0]] & inside[t[1]] & inside[t[2]]].push(...t); }
    const [rest, own] = lists.map((list) => { const n = new THREE.BufferGeometry(); Object.entries(geometry.attributes).forEach(([k, a]) => n.setAttribute(k, a)); n.setIndex(list); return n; });
    const drawer = new THREE.Mesh(own, whole.material), slide = new THREE.Group();
    whole.geometry = rest;
    drawer.applyMatrix4(whole.matrixWorld);
    const emblem = new Path2D(document.getElementById("markPath").getAttribute("d"));
    const label = canvasTexture(768, 768, (c) => {
      c.translate(384, 384);
      c.fillStyle = "#d8d0c0"; c.beginPath(); c.arc(0, 0, 384, 0, 7); c.fill();
      c.save(); c.beginPath(); c.arc(0, 0, 366, 0, 7); c.clip(); c.rotate(-0.12); c.scale(4.3, 4.3); c.fillStyle = "#15120f"; c.fill(emblem, "evenodd"); c.restore();
      c.strokeStyle = "rgba(20, 16, 12, 0.35)"; c.lineWidth = 2; for (const r of [78, 134]) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); }
    });
    const shape = new THREE.Shape(), hole = new THREE.Path();
    shape.absarc(0, 0, 0.38, 0, Math.PI * 2); hole.absarc(0, 0, 0.048, 0, Math.PI * 2, true); shape.holes.push(hole);
    const face = new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: false, curveSegments: 60 }), uv = face.attributes.uv, p = face.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 0.76 + 0.5, p.getY(i) / 0.76 + 0.5);
    const disc = new THREE.Mesh(face, [new THREE.MeshStandardMaterial({ map: label, roughness: 0.34, envMapIntensity: 0.8 }), steel]);
    disc.rotation.x = -Math.PI / 2; disc.position.set(0.655, 0.395, -0.476);
    slide.add(drawer, disc);
    led = new THREE.Mesh(new THREE.CircleGeometry(0.0075, 16), new THREE.MeshBasicMaterial({ color: 0x14306a })); led.position.set(1.162, 0.274, 0.0155);
    g.add(slide, led);
    tray = { slide, disc };
    return g;
  }
  let hdd = null;
  function drive(model) {
    model.rotation.x = Math.PI / 2;
    const arm = model.getObjectByName("arm"), platter = model.getObjectByName("platter"), body = model.getObjectByName("body");
    platter.traverse((o) => { if (o.isMesh && o.material.name === "mirror") { o.material = o.material.clone(); o.material.aoMap = null; o.material.roughness = 0.07; } });
    hdd = { arm, platter, body, spin: 0, pull: 0, angle: 0, want: null, until: 0 };
    return fit(model, 2.75, "x");
  }
  let wheel = null;
  const HUB = V3(0.288, 0.677, 0.259), RAKE = 0.206;
  const board = { uBack: { value: new THREE.Matrix4() }, uKeys: { value: BUTTONS.map(([, x, y]) => V3(x, y, 0)) } };
  const backlit = (m) => {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, board);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform mat4 uBack; varying vec3 vKey;").replace("#include <fog_vertex>", "#include <fog_vertex>\nvKey = (uBack*modelMatrix*vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nuniform vec3 uKeys[${BUTTONS.length}]; varying vec3 vKey;`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          for (int i = 0; i < ${BUTTONS.length}; i++) { vec3 k = uKeys[i]; float d = length(vKey.xy - k.xy); totalEmissiveRadiance += diffuseColor.rgb*(6.0*smoothstep(0.056, 0.05, d) + 2.6*exp(-max(d - 0.05, 0.0)*40.0))*k.z*step(0.6, vKey.z); }`);
    };
    return m;
  };
  function steering(source) {
    const g = new THREE.Group(), part = new THREE.Group(), box = new THREE.Box3(), own = new THREE.Box3();
    source.children.forEach((m) => { if (/steer/i.test(m.material.name)) box.expandByObject(m); });
    box.expandByScalar(0.03);
    source.children.forEach((m) => { if (!box.containsBox(own.setFromObject(m))) return; const c = m.clone(); c.material = backlit(m.material.clone()); c.position.sub(HUB); part.add(c); });
    const flat = new THREE.Group(), column = new THREE.Group();
    part.rotation.y = Math.PI; flat.rotation.x = RAKE; flat.add(part); flat.scale.setScalar(8.6);
    wheel = new THREE.Group(); wheel.add(flat);
    column.add(wheel); column.rotation.x = -0.1; column.position.set(0, 1.62, 0.25);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.045, 18, 60), steel); ring.position.z = -0.5; column.add(ring);
    g.add(column);
    lathe(0.05, 1.32, 0, 0.66, -0.25, g); lathe(0.3, 0.05, 0, 0.025, -0.25, g); g.traverse((o) => { if (o.material === steel) o.material = chrome; });
    return g;
  }
  const beams = { toy: [], mini: [] }, glow = (list, k) => list.forEach(({ m, power }) => { m.emissiveIntensity = power * k; });
  const lampOf = (list, o, power, color) => { const m = o.material = o.material.clone(); m.emissive.set(...color); m.emissiveMap = null; m.emissiveIntensity = 0; list.push({ m, power }); };
  const drift = { route: null, tracks: null, uT: { value: 0 }, uFade: { value: 0 } };
  function parked(model) {
    const g = fit(model, 4.6, "max"), ride = new THREE.Group(), lean = new THREE.Group(), hung = new THREE.Group();
    g.traverse((o) => { if (o.isMesh && /drlwhite|xenonhead/.test(o.material.name)) lampOf(beams.toy, o, 6, [1, 0.97, 0.9]); });
    g.rotation.set(Math.PI / 2, 0, 0);
    g.position.y = 0;
    const tracks = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      uniforms: { uT: drift.uT, uFade: drift.uFade }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: "attribute vec3 aMark; varying vec3 vMark; varying vec2 vAt; void main(){ vMark = aMark; vAt = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }",
      fragmentShader: `uniform float uT, uFade; varying vec3 vMark; varying vec2 vAt; ${NOISE}
        void main(){
          float side = abs(vMark.z), body = smoothstep(1.0, 0.72, side)*(0.62 + 0.38*smoothstep(0.35, 0.8, side));
          float dry = 0.55 + 0.45*vnoise(vAt*vec2(26.0, 26.0));
          gl_FragColor = vec4(vec3(0.012, 0.011, 0.01), vMark.y*body*dry*uFade*0.74*step(vMark.x, uT));
        }`,
    }));
    tracks.position.z = -0.004; tracks.visible = false; tracks.frustumCulled = false; tracks.userData.flat = true;
    const under = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 4), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: "varying vec2 vAt; void main(){ vAt = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }",
      fragmentShader: "varying vec2 vAt; void main(){ float d = length(max(abs(vAt) - vec2(2.1, 0.88), 0.0)); gl_FragColor = vec4(vec3(0.02, 0.018, 0.016), 0.66*pow(smoothstep(0.95, 0.0, d), 1.8)); }",
    }));
    under.rotation.z = NOSE; under.position.z = -0.002; under.userData.flat = true;
    ride.add(under);
    lean.add(g); ride.add(lean); hung.add(ride, tracks);
    Object.assign(drift, { ride, lean, tracks });
    lay();
    return hung;
  }
  function lay() {
    if (!drift.tracks) return;
    const [sx, sy] = narrow ? [1, 1.12] : [1.4, 0.6], times = DRIFT.map((k) => k[0]), n = 220, pos = [], mark = [], index = [];
    const x = curve(times, DRIFT.map((k) => k[1] * sx)), y = curve(times, DRIFT.map((k) => k[2] * sy)), turn_ = curve(times, DRIFT.map((k) => (k[3] * Math.PI) / 180));
    drift.route = (t) => ({ x: x(t), y: y(t), turn: turn_(t) });
    for (const side of [-1, 1]) for (let i = 0; i <= n; i++) {
      const t = (i / n) * RUN, now = drift.route(t), a = NOSE + now.turn.at, c = Math.cos(a), d = Math.sin(a), rx = -c * AXLE - d * TRACK * side, ry = -d * AXLE + c * TRACK * side;
      const vx = now.x.speed - ry * now.turn.speed, vy = now.y.speed + rx * now.turn.speed, slide = band(Math.abs(-vx * d + vy * c), 0.7, 2.8);
      const l = Math.hypot(vx, vy) || 1, wide = 0.115 + 0.05 * slide, k = pos.length / 3;
      for (const e of [-1, 1]) { pos.push(now.x.at + rx - (vy / l) * wide * e, now.y.at + ry + (vx / l) * wide * e, 0); mark.push(t, slide, e); }
      if (i) index.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
    const g = drift.tracks.geometry;
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aMark", new THREE.Float32BufferAttribute(mark, 3)); g.setIndex(index);
  }
  const tilt = new THREE.Quaternion(), length_ = V3(Math.cos(NOSE), Math.sin(NOSE), 0), width_ = V3(-Math.sin(NOSE), Math.cos(NOSE), 0);
  function slide(t) {
    const { ride, lean } = drift, now = drift.route(clamp(t, 0, RUN)), going = t > 0 && t < RUN ? band(t, 0, 0.16) * (1 - band(t, RUN - 0.2, RUN)) : 0;
    const a = NOSE + now.turn.at, c = Math.cos(a), d = Math.sin(a), rest = t >= RUN && t < RUN + 1 ? t - RUN : 0;
    const roll = 0.0062 * (now.y.push * c - now.x.push * d) * going, pitch = -0.0055 * (now.x.push * c + now.y.push * d) * going + 0.016 * Math.exp(-rest * 5.5) * Math.sin(rest * 17);
    ride.position.set(now.x.at, now.y.at, Math.abs(roll) + Math.abs(pitch) * 1.6);
    ride.rotation.z = now.turn.at;
    lean.quaternion.setFromAxisAngle(length_, roll).multiply(tilt.setFromAxisAngle(width_, pitch));
  }
  async function miniature(source) {
    const g = new THREE.Group(), car = copyPorsche(source);
    car.traverse((o) => {
      if (!o.isMesh) return;
      if (LAMPS.has(o.name)) lampOf(beams.mini, o, o.name === "Object_72" ? 0.35 : 7, [0.92, 0.96, 1]);
      else if (/Light_Rear_0/.test(o.material.name)) lampOf(beams.mini, o, 1.9, [1, 0.006, 0.002]);
    });
    await weld(car);
    car.scale.setScalar(MINI);
    g.add(car);
    return g;
  }

  spots.forEach((spot, i) => {
    const x = i * STEP, top = spot.block ? spot.block[1] : 0;
    spot.top = V3(x, top, spot.z);
    if (spot.block) {
      const [w, h, d] = spot.block, slab = (sw, sh, sd, y, material) => {
        const b = new THREE.Mesh(rbox(sw, sh, sd, 0.012, 2), material);
        b.position.set(x, y, spot.z); b.castShadow = b.receiveShadow = true; scene.add(b);
      };
      if (spot.dark) { slab(w, h - 0.17, d, (h - 0.17) / 2, slate); slab(w - 0.05, 0.05, d - 0.05, h - 0.145, chrome); slab(w, 0.12, d, h - 0.06, slate); } else slab(w, h, d, h / 2, concrete);
    }
    spot.stand = new THREE.Group();
    spot.stand.position.copy(spot.top);
    scene.add(spot.stand);
    const word = wordTexture([(pieces[i]?.word || "").toUpperCase() || " "], (px) => tall(px, 800), 900, { pad: 0.02 });
    spot.aspect = word.aspect;
    spot.sign = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x0b0a09, alphaMap: word.texture, transparent: true, depthWrite: false }));
    spot.sign.position.set(x, 3, 0.012);
    spot.sign.material.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <alphamap_fragment>", "diffuseColor.a *= texture2D(alphaMap, vAlphaMapUv).r;"); };
    scene.add(spot.sign);
  });
  const ready = (i) => {
    const spot = spots[i];
    spot.job ||= spot.load().then(async (g) => {
      g.traverse((o) => { if (o.isMesh && !o.userData.flat) o.castShadow = o.receiveShadow = true; });
      await prepare(g, camera, scene);
      spot.stand.add(g);
      moved = true;
    }).catch((error) => console.warn("object", i, error));
    return spot.job;
  };

  const turn = { x: 0, v: 0 };
  function spin(dx) { turn.x += dx * 3.6; turn.v = clamp(dx * 1.6, -0.09, 0.09); }

  const acts = spots.map(() => ({ on: false, at: -99, k: 0, met: false }));
  let clock = 0, dusk = 0, shine = 1, narrow = false, path = null, moved = true, focus = -1, away = 0;
  const once = (act, at) => { const was = act.last ?? 1e9, now = clock - act.at; return was < at && now >= at; };
  const steps = [
    (act, dt, hint) => {
      if (!tray) return;
      const was = act.k;
      act.k = clamp(act.k + (act.on ? dt : -dt) / 1.15);
      act.spin = act.on ? (act.spin ?? 9) * Math.pow(0.3, dt) : 9;
      const go = mix(act.k, ease(act.k), 0.6), busy = act.k > 0 && act.k < 1;
      tray.slide.position.z = 0.82 * go + 0.03 * Math.sin(Math.PI * hint);
      tray.disc.rotation.z += act.k > 0 && !calm ? act.spin * dt : 0;
      led.material.color.setRGB(0.12, 0.3, 1.2).multiplyScalar(busy ? 1.5 + 1.5 * Math.sign(Math.sin(clock * 26)) : 0.5 + 2.4 * act.k + 2 * Math.sin(Math.PI * hint));
      if (was !== act.k || (hint > 0 && hint < 1) || act.spin > 0.02 && act.on) moved = true;
    },
    (act, dt) => {
      if (!hdd || calm) return;
      hdd.pull *= Math.pow(0.25, dt); hdd.spin += hdd.pull * dt;
      hdd.platter.rotation.y = clock * 2.6 + hdd.spin;
      const beat = Math.floor(clock * 1.4), track = (k) => Math.sin(k * 12.9898) * 0.11 - 0.02, k = ease(clamp((clock * 1.4 - beat) * 5));
      if (clock < hdd.until) hdd.angle += (hdd.want - hdd.angle) * Math.min(1, dt * 26);
      else { const to = track(beat - 1) + (track(beat) - track(beat - 1)) * k; hdd.angle += (to - hdd.angle) * Math.min(1, dt * 18); }
      if (Math.abs(hdd.arm.rotation.y - hdd.angle) > 2e-4) { hdd.arm.rotation.y = hdd.angle; moved = true; }
    },
    (act, dt, hint) => {
      const t = clock - act.at, { uKeys, uBack } = board;
      uKeys.value.forEach((key, i) => {
        const pair = i >> 1, lit = act.on ? band(t, pair * 0.085, pair * 0.085 + 0.03) * (0.55 + 1.1 * Math.exp(-Math.max(0, t - pair * 0.085) * 7)) : key.z;
        const press = act.key === i ? 1.6 * Math.exp(-(clock - act.pressed) * 6) : 0;
        key.z = act.on ? lit + press : Math.max(0, key.z - dt * 3.4);
        if (pair === 5 && !act.on) key.z = Math.max(key.z, 0.8 * Math.sin(Math.PI * hint));
      });
      if (wheel) uBack.value.copy(wheel.matrixWorld).invert();
      if (act.on) for (let i = 0; i < 6; i++) if (once(act, i * 0.085)) cue("tick", { rate: SCALE[i], pan: 0 });
    },
    (act, dt, hint) => {
      if (!drift.ride) return;
      const t = clock - act.at, moving = !calm && t < RUN + 1;
      glow(beams.toy, band(t, 0, 0.06) * (1 - band(t, RUN + 0.2, RUN + 0.9)) * shine + 0.5 * Math.sin(Math.PI * hint));
      const nudge = moving ? 0 : Math.sin(hint * Math.PI * 2) * (1 - hint);
      if (moving || nudge || act.moved) { slide(moving ? t : RUN + 1); drift.ride.rotation.z -= 0.07 * nudge; moved = true; }
      act.moved = moving || nudge;
      drift.uT.value = t; drift.uFade.value = 1 - ease(band(t, RUN + 0.4, RUN + 3));
      drift.tracks.visible = !calm && t < RUN + 3;
    },
    (act, dt, hint) => {
      const t = clock - act.at, on = Math.max(band(t, 0, 0.03) * (1 - band(t, 0.15, 0.24)), band(t, 0.34, 0.37) * (1 - ease(band(t, 1.9, 2.6))), 0.3 * Math.sin(Math.PI * hint)) * shine;
      glow(beams.mini, on);
      spill.uSpill.value = 3.4 * on;
      act.face = calm ? 0 : ease(band(t, 0, 0.75)) * (1 - ease(band(t, 2.1, 3.2)));
      if (once(act, 0.34)) cue("blink", { rate: 1.189 });
    },
  ];
  // regreso a su sitio lo que sale de vista, si no se quedaba encendido o a medio camino
  function park(i) {
    Object.assign(acts[i], { on: false, at: -99, k: 0, last: 1e9, hint: undefined });
    steps[i](acts[i], 1, 0);
    moved = true;
  }
  function leave() {
    acts.forEach((_, i) => park(i));
    dusk = 0; turn.x = turn.v = 0;
    document.documentElement.classList.remove("dusk");
  }
  const taps = [
    (act) => { act.on = !act.on; cue(act.on ? "eject" : "insert"); note(act.on ? "tray opened" : "tray closed"); },
    () => {
      const { arm, platter } = hdd, at = V3(), axis = new THREE.Plane();
      axis.setFromNormalAndCoplanarPoint(V3(0, 1, 0).transformDirection(platter.matrixWorld), V3(0, 0.02, 0).applyMatrix4(platter.matrixWorld));
      const r = ray.ray.intersectPlane(axis, at) ? platter.worldToLocal(at).setY(0).length() : 0.3, D = Math.hypot(arm.position.x - platter.position.x, arm.position.z - platter.position.z);
      const reach = (x) => Math.acos(clamp((D * D + HEAD.arm ** 2 - x * x) / (2 * D * HEAD.arm), -1, 1));
      hdd.want = reach(clamp(r, 0.18, 0.43)) - reach(HEAD.at); hdd.until = clock + 2.6; hdd.pull = 9;
      cue("seek", { rate: 1 + (0.3 - clamp(r, 0.18, 0.43)) }); note("platter read");
    },
    (act) => {
      const at = ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(V3(0, 0, 1).transformDirection(wheel.matrixWorld), wheel.getWorldPosition(V3())), V3());
      const spot = at && wheel.worldToLocal(at), i = act.on && spot ? BUTTONS.findIndex(([, x, y]) => Math.hypot(spot.x - x, spot.y - y) < 0.085) : -1;
      if (i >= 0) { act.key = i; act.pressed = clock; cue("tick", { rate: SCALE[i >> 1] }); return note(`${BUTTONS[i][0]} pressed`); }
      act.on = !act.on; act.key = -1;
      if (!act.on) cue("tick", { rate: 0.5 });
      note(act.on ? "wheel lit" : "wheel off");
    },
    () => { cue("drift"); note("Huracán sent sideways"); },
    () => { cue("blink"); note("911 unlocked"); },
  ];
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), reach = new THREE.Box3();
  function find(x, y) {
    const spot = spots[focus];
    if (away > 0.04 || !spot?.stand.visible || !spot.stand.children.length) return false;
    ray.setFromCamera(ndc.set((x / frame.w) * 2 - 1, 1 - (y / frame.h) * 2), camera);
    return ray.ray.intersectsBox(reach.setFromObject(spot.stand).expandByScalar(0.12));
  }
  function click(x, y) {
    if (!find(x, y)) return;
    const act = acts[focus];
    if (focus > 2 && clock - act.at < (focus === 3 && !calm ? RUN + 0.3 : 1.2)) return;
    act.last = -1; act.at = clock; act.met = true;
    taps[focus](act);
  }

  function plot() {
    const n = narrow, keys = [];
    const shot = (i, a, b) => {
      const from = i * SPAN, x = i * STEP;
      const place = ([dx, y, z], [lx, ly], fov) => ({ pos: V3(x + dx, y, z), look: V3(x + lx, ly, 1.4), fov });
      keys.push({ p: from + SPAN * (i % 2 ? 0.22 : 0.04), ...place(...a), curve: i > 0 && i !== 2 }, { p: from + SPAN * (i === 4 ? 0.62 : 0.8), ...place(...b) });
    };
    if (n) {
      shot(0, [[-0.8, 2.6, 12.8], [0, 3.35], 46], [[0.6, 2.3, 12.0], [0, 3.3], 46]);
      shot(1, [[-0.7, 2.6, 12.4], [0, 3.55], 46], [[0.7, 2.7, 11.6], [0, 3.6], 46]);
      shot(2, [[-0.8, 1.7, 12.2], [0, 3.6], 46], [[0.8, 1.6, 11.4], [0, 3.6], 46]);
      shot(3, [[-0.8, 2.8, 12.2], [0, 3.4], 46], [[0.8, 2.8, 11.6], [0, 3.4], 46]);
      shot(4, [[-0.6, 2.1, 13.4], [0, 3.1], 46], [[0.2, 1.8, 12.6], [0, 2.9], 46]);
    } else {
      shot(0, [[-1.9, 1.75, 10.4], [0.25, 2.05], 34], [[0.8, 1.6, 9.8], [0.15, 2.0], 34]);
      shot(1, [[-0.9, 2.0, 9.9], [0.6, 2.35], 34], [[1.5, 2.3, 9.3], [0.7, 2.4], 33]);
      shot(2, [[-1.7, 1.15, 9.6], [0, 2.75], 34], [[1.4, 1.05, 8.6], [0, 2.8], 33]);
      shot(3, [[-2.1, 2.2, 9.3], [0.2, 2.6], 34], [[1.7, 2.7, 8.7], [0.1, 2.6], 34]);
      shot(4, [[-1.2, 1.7, 10.8], [0.1, 1.95], 34], [[0.2, 1.35, 9.9], [0, 1.75], 34]);
    }
    const car = spots[4], back = (v) => V3(v[2] * -MINI, v[1] * MINI, v[0] * MINI).add(car.top);
    const wide = n ? 1.75 : 1;
    keys.push({ p: 0.955, pos: back([PROFILE.pos[0] * wide, PROFILE.pos[1], PROFILE.pos[2]]), look: back(PROFILE.look), fov: PROFILE.fov });
    keys.push({ p: 1, pos: back([PROFILE.pos[0] * wide, PROFILE.pos[1], PROFILE.pos[2]]), look: back(PROFILE.look), fov: PROFILE.fov });
    path = new Path(keys);
    spots.forEach((spot, i) => {
      const room_ = n ? 3.5 : 4.1;
      const from = [1.35, 1.9, 2.4, 0.6, 1.15][i], w = Math.min(n ? 8.3 - from : 8.7, room_ * spot.aspect), h = w / spot.aspect;
      spot.sign.scale.set(w, h, 1);
      spot.sign.rotation.z = n ? Math.PI / 2 : 0;
      spot.sign.position.set(i * STEP + (n ? 0 : spot.word[0]), n ? from + w / 2 : Math.max(spot.word[1], h / 2 + 0.55), 0.012);
    });
  }

  const from = { pos: V3(), turn: new THREE.Quaternion() }, to = { pos: V3(), turn: new THREE.Quaternion(), size: V3() }, frame_ = new THREE.Matrix4(), end = new THREE.Matrix4();
  function plunge(k) {
    const model = hdd.body.parent, s = model.scale.x;
    spots[1].stand.updateMatrixWorld(true);
    frame_.copy(model.matrixWorld).multiply(end.makeTranslation(hdd.platter.position)).multiply(end.makeScale(1 / s, 1 / s, 1 / s));
    if (k > 0) {
      const { pos, look, up, fov } = dive.start(narrow);
      end.lookAt(pos, look, up).setPosition(pos).premultiply(frame_).decompose(to.pos, to.turn, to.size);
      from.pos.copy(camera.position); from.turn.copy(camera.quaternion);
      camera.position.lerpVectors(from.pos, to.pos, k); camera.quaternion.slerpQuaternions(from.turn, to.turn, ease(k));
      camera.fov = mix(camera.fov, fov, k); camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    dive.eye.copy(frame_).invert().multiply(camera.matrixWorld); dive.fov = camera.fov;
  }

  function update(seg, p, t, dt, pointer) {
    if (!path) return;
    clock = t; away = 0;
    let q = 0;
    if (seg === "objects") { q = clamp(p / 0.73) * SPAN * 2 - 1e-6; away = band(p, 0.68, 1); } else q = 2 * SPAN + Math.max(0, p) * (1 - 2 * SPAN);
    q = Math.max(0, q);
    const at = clamp(Math.floor(q / SPAN), 0, 4), own = clamp((q - at * SPAN) / SPAN), [low, high] = seg === "objects" ? [0, 1] : [2, 4];
    ready(at); if (own > 0.2 && at < 4) ready(at + 1);
    if (focus !== at) {
      if (focus >= 0) acts[focus].on = false;
      focus = at; turn.x = turn.v = 0; moved = true;
    }
    turn.x += turn.v * dt * 60; turn.v *= decay(0.93, dt);
    if (Math.abs(turn.v) < 1e-4) turn.v = 0;
    shine = 1 - ease(band(q, 0.89, 0.935));
    const act = acts[at], settle = at === 4 ? 1 - ease(band(own, 0.45, 0.8)) : 1;
    if (!act.met && own > 0.3 && spots[at].stand.children.length) { act.met = true; act.hint = t; }
    spots.forEach((spot, i) => {
      const seen = i >= low && i <= high && (i === at || (i === at + 1 && own > 0.5) || (i === at - 1 && own < 0.5));
      if (seen !== spot.stand.visible) { spot.stand.visible = seen; moved = true; if (!seen) park(i); }
      if (!spot.stand.visible) return;
      steps[i](acts[i], dt, calm ? 0 : band(t - (acts[i].hint ?? -9), 0, 0.7)); acts[i].last = clock - acts[i].at;
      const swing = calm || i === 4 ? 0 : (clamp((q - i * SPAN) / SPAN, -0.3, 1.3) - 0.5) * (i === 3 ? 0.16 : 0.5);
      const yaw = spot.yaw + swing + (i === at ? turn.x * settle + (i === 4 ? (acts[4].face || 0) * 0.85 * (1 - ease(band(own, 0.68, 0.9))) : 0) : 0);
      if (i === 4) spill.uHeading.value.set(Math.sin(yaw), Math.cos(yaw));
      if (i === 3) {
        if (Math.abs(spot.stand.rotation.z - yaw) > 1e-4) { spot.stand.rotation.z = yaw; moved = true; }
        spot.stand.position.set(3 * STEP, 2.75, 0.02);
      } else {
        const turned = i === 2 ? spot.yaw + swing : yaw;
        if (Math.abs(spot.stand.rotation.y - turned) > 1e-4) { spot.stand.rotation.y = turned; moved = true; }
      }
    });
    if (at === 2 && wheel) {
      const lock = clamp((own - 0.5) * 0.7, -0.35, 0.35) + (calm ? 0 : -turn.x);
      if (Math.abs(wheel.rotation.z - lock) > 1e-4) { wheel.rotation.z = lock; moved = true; }
    }

    const v = path.at(seg === "objects" ? Math.min(q, SPAN * 1.8) : Math.max(q, SPAN * 2.04));
    if (p < 0) v.pos.z += -p * 1.6;
    if (acts[0].k > 0) {
      const lean = ease(acts[0].k) * (1 - ease(band(own, 0.7, 1))), [x, y, z, lx, ly] = narrow ? [0.2, 2, -3.2, 0.25, -1.75] : [0.5, 1.75, -2.6, 0.3, -0.62];
      v.pos.x += x * lean; v.pos.y += y * lean; v.pos.z += z * lean; v.look.x += lx * lean; v.look.y += ly * lean;
    }
    const run = clock - acts[3].at;
    if (!calm && run < RUN + 1) {
      const wide = ease(band(run, 0, 0.7)) * (1 - ease(band(run, RUN - 0.7, RUN + 0.7))) * (1 - ease(band(Math.abs(q / SPAN - 3.5), 0.3, 0.6)));
      const { position } = drift.ride;
      v.look.x += position.x * 0.3 * wide; v.look.y += (position.y * 0.3 + (narrow ? 0.35 : 0.75)) * wide;
      v.pos.sub(v.look).multiplyScalar(1 + (narrow ? 0.4 : 0.55) * wide).add(v.look);
    }
    const still = (1 - ease(band(q, 0.86, 0.95))) * (1 - ease(band(away, 0, 0.7)));
    aim(camera, v, pointer, 0.28 * still, narrow ? 0 : -0.045 * still, 0);
    if (seg === "objects" && hdd) plunge(ease2(away));

    const off = Math.max(ease2(band(q, 0.9, 0.962)), 0.94 * ease(band(away, 0.5, 0.95)));
    const calls = at === 2 && acts[2].on ? 0.96 : at === 4 && t - acts[4].at < 2 ? 0.7 * shine : 0;
    dusk += (calls - dusk) * Math.min(1, dt * (calls ? 9 : 2.6));
    document.documentElement.classList.toggle("dusk", dusk > 0.4);
    const day = (1 - off) * (1 - dusk);
    sun.intensity = SUN * day; sky.intensity = SKY * day;
    scene.environmentIntensity = (1 - off) * (1 - 0.8 * dusk);
    post.bloom = mix(0.07, 0.3, dusk);
    if (moved) {
      const x = at * STEP;
      sun.target.position.set(x, 1.6, 1.6); sun.target.updateMatrixWorld();
      sun.position.copy(sun.target.position).addScaledVector(DIR, 28);
      sun.shadow.needsUpdate = true;
      moved = false;
    }
  }
  function resize(w, h) {
    narrow = w / h < 0.9;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    plot(); lay();
  }
  ready(0);
  return { scene, camera, post, update, resize, spin, click, leave, hover: find, get ready() { return Boolean(spots[0].stand.children.length); } };
}
