import * as THREE from "./vendor/three-r170.js?v=28";
import { Path, V3, aim, band, bakeEnv, canvasTexture, clamp, crossing, cue, ease, follow, lightCard, mirrorFloor, mix, mono, sharedModel, tall, tune, view as frame, walnut } from "./kit.js?v=28";

const SCALE = 1.8707, REACH = 0.888, HUB = 0.316, TOP = 0.0606, BORE = 0.092, CAP = 0.1036, LIFT = 0.095;
const PIVOT = V3(1.0957, 0, -0.266), ARM = 0.7964, REST = 0.612;
const RINGS = [0.79, 0.62, 0.45], MARKS = [0.06, 0.34, 0.6, 0.86], SLOTS = 10, STEP = (Math.PI * 2) / SLOTS;
const CELL = { w: 680, h: 380, cols: 4, rows: 3 }, SHAPE = CELL.h / CELL.w;

const D = PIVOT.length(), angleAt = (r) => Math.acos((D * D + ARM * ARM - r * r) / (2 * D * ARM));
const headAt = (r) => Math.atan2(PIVOT.z, PIVOT.x) + Math.acos((D * D + r * r - ARM * ARM) / (2 * D * r));

export function createEvidence({ renderer, lite, calm, prepare, dive }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 60);
  const post = { bloom: 0.3, k: 0.03, ca: 0.35, vig: 0.85, grain: 0.03, fade: 0 };

  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.BoxGeometry(12, 8, 12), new THREE.MeshBasicMaterial({ color: 0x0b0908, side: THREE.BackSide })));
  lightCard(env, 2, 2, [-3.4, 3, -2.6], 9, [1, 0.76, 0.5]);
  lightCard(env, 5, 1.6, [2, 1.2, -5], 1.6, [0.72, 0.84, 1]);
  lightCard(env, 0.4, 7, [5.4, 1, 3], 1.4, [1, 0.86, 0.7]);
  scene.environment = bakeEnv(renderer, env);

  const lampAt = V3(-4.4, 3.7, -3.5), aimAt = V3(0.12, 0, -0.1), away = aimAt.clone().sub(lampAt).normalize();
  const lamp = new THREE.SpotLight(0xffd3a0, 0, 18, 0.32, 1, 1.1);
  lamp.position.copy(lampAt); lamp.target.position.copy(aimAt);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 1.06, 1.5, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0xff4a12, roughness: 0.42, side: THREE.DoubleSide, emissive: 0xff5a1a, emissiveIntensity: 0 }));
  shade.position.copy(lampAt).addScaledVector(away, -0.4); shade.quaternion.setFromUnitVectors(V3(0, -1, 0), away);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16), new THREE.MeshBasicMaterial({ color: 0 }));
  bulb.position.copy(lampAt).addScaledVector(away, 0.12);
  scene.add(lamp, lamp.target, shade, bulb);

  const table = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), walnut(0.0535));
  table.rotation.x = -Math.PI / 2;
  scene.add(table);

  const look = { uTurn: { value: 0 }, uHead: { value: new THREE.Vector2(RINGS[0], 0) }, uGlow: { value: 0 }, uOn: { value: 0 }, uUp: { value: V3() }, uBusy: { value: 0 }, uLeak: { value: 0 } };
  const surface = mirrorFloor({
    w: 1.8, d: 1.8, y: TOP, scale: lite ? 0.5 : 0.75, strength: 0.92, uniforms: look,
    ground: `
      uniform float uTurn, uGlow, uOn, uBusy, uLeak; uniform vec2 uHead; uniform vec3 uUp;
      vec4 ground(vec3 p){
        float r = length(p.xz), a = atan(p.x, p.z), local = a - uTurn;
        if (r > ${REACH.toFixed(3)} || r < ${HUB.toFixed(3)}) discard;
        float fine = 1.0 - smoothstep(0.0012, 0.006, fwidth(r));
        float grain = vnoise(vec2(r*760.0, 3.0))*fine + 0.5*(1.0 - fine);
        vec3 c = vec3(0.0042, 0.0044, 0.005)*(0.5 + grain)*(0.25 + uOn);
        float sheen = pow(abs(cos(a + 2.25)), 26.0);
        c += vec3(1.0, 0.8, 0.58)*sheen*0.02*uOn*(0.55 + 0.9*grain);
        for (int i = 0; i < 3; i++) {
          float rail = i == 0 ? ${RINGS[0].toFixed(2)} : i == 1 ? ${RINGS[1].toFixed(2)} : ${RINGS[2].toFixed(2)}, up = i == 0 ? uUp.x : i == 1 ? uUp.y : uUp.z, d = r - rail;
          float away = abs(mod(a - uHead.y + 3.14159, 6.28318) - 3.14159), here = smoothstep(0.0, 0.25, up*3.6 - away);
          float lane = floor(d/0.0042), bit = step(0.46, hash21(vec2(floor(local*rail/0.0062), lane + float(i)*31.0)));
          float inside = smoothstep(0.027, 0.02, abs(d)), sharp = 1.0 - smoothstep(0.0014, 0.004, fwidth(d));
          c += mix(vec3(0.95, 0.8, 0.62), vec3(1.0, 0.36, 0.1), exp(-away*away*60.0))*inside*mix(0.45, bit, sharp)*here*(0.05 + 0.34*exp(-away*2.6));
          c += vec3(1.0, 0.86, 0.7)*0.05*uOn*smoothstep(fwidth(d)*1.4, 0.0, abs(d))*(1.0 - here);
        }
        float near_ = length(p.xz - uHead.x*vec2(sin(uHead.y), cos(uHead.y)));
        c += vec3(1.0, 0.3, 0.07)*uGlow*(exp(-near_*30.0)*0.5 + exp(-near_*7.0)*0.05);
        c += vec3(1.0, 0.96, 0.9)*uLeak*exp(-(r - ${HUB.toFixed(3)})*5.0)*0.6;
        mirrorK = 0.92*(0.4 + 0.6*grain);
        return vec4(c, 0.02);
      }`,
  });
  scene.userData.floor = surface;
  scene.add(surface);

  const atlas = canvasTexture(CELL.w * CELL.cols, CELL.h * CELL.rows, (g, c, books) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height);
    if (!books) return;
    g.globalCompositeOperation = "lighter"; g.textBaseline = "alphabetic";
    books.forEach((rows, ring) => rows.forEach((row, i) => {
      const x = (i % CELL.cols) * CELL.w + 44, y = Math.floor(i / CELL.cols) * CELL.h, wide = CELL.w - 88, ink = ["#f00", "#0f0", "#00f"][ring];
      g.fillStyle = ink;
      if (row.gone) {
        for (let k = 0; k < 900; k++) { const h = Math.abs(Math.sin(k * 91.7 + i * 7.3) * 4375.5) % 1; if (h > 0.45) g.fillRect(x + (k % 60) * (wide / 60), y + 96 + Math.floor(k / 60) * 11, (wide / 60) * 0.8 * h, 6); }
      } else {
        let size = 190;
        const words = row.name.toUpperCase().split(" "), two = words.length > 1 && row.name.length > 9;
        const split = two ? words.reduce((best, _, k) => { const pair = [words.slice(0, k).join(" "), words.slice(k).join(" ")], long = Math.max(pair[0].length, pair[1].length); return k && long < best.long ? { pair, long } : best; }, { pair: [row.name.toUpperCase()], long: 99 }).pair : [row.name.toUpperCase()];
        if (two) size = 122;
        g.font = tall(size, 800);
        size *= Math.min(1, wide / Math.max(...split.map((t) => g.measureText(t).width)));
        g.font = tall(size, 800);
        const base = y + (split.length > 1 ? 94 + size * 0.76 : 179 + size * 0.37);
        split.forEach((t, k) => g.fillText(t, x - size * 0.02, base + k * size * 0.9));
      }
      g.font = mono(31, 500);
      g.fillText(row.lines[0], x, y + 66);
      if (row.lines[1]) { g.textAlign = "right"; g.fillText(row.lines[1], x + wide, y + 66); g.textAlign = "left"; }
      if (row.info) g.fillText(row.info, x, y + 330);
      if (row.ticks) for (let k = 0; k < 8; k++) { g.globalAlpha = k < row.ticks ? 1 : 0.22; g.fillRect(x + k * 34, y + 306, 20, 24); g.globalAlpha = 1; }
    }));
  }, THREE.NoColorSpace);

  const wipe = { uSlot: { value: -1 }, uGone: { value: 0 }, uTime: { value: 0 } };
  const rings = RINGS.map((r, i) => {
    const h = r * STEP * SHAPE, u = { ...wipe, uOn: look.uOn, tText: { value: atlas }, uCount: { value: 0 }, uUp: { value: 0 }, uFace: { value: 0 }, uPick: { value: V3(+(i === 0), +(i === 1), +(i === 2)) } };
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, lite ? 160 : 240, 1, true).translate(0, h / 2, 0), new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      vertexShader: `
        uniform float uUp, uFace; varying vec2 vUv; varying float vOff, vUp; varying vec3 vN, vW;
        void main(){
          vUv = uv; vOff = mod(uv.x*6.28318 - uFace + 3.14159, 6.28318) - 3.14159;
          float late = abs(vOff)/3.14159, k = clamp((uUp*1.5 - late*0.9)/0.6, 0.0, 1.0); vUp = k*k*(3.0 - 2.0*k);
          float lean = (1.0 - vUp)*1.45; vec3 out_ = normalize(vec3(position.x, 0.0, position.z));
          vec3 p = vec3(position.x, 0.0, position.z) - out_*sin(lean)*position.y; p.y = position.y*cos(lean);
          vN = mat3(modelMatrix)*out_; vec4 w = modelMatrix*vec4(p, 1.0); vW = w.xyz;
          gl_Position = projectionMatrix*viewMatrix*w;
        }`,
      fragmentShader: `
        uniform sampler2D tText; uniform vec3 uPick; uniform float uCount, uSlot, uGone, uTime, uOn; varying vec2 vUv; varying float vOff, vUp; varying vec3 vN, vW;
        float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
        void main(){
          float s = vUv.x*${SLOTS.toFixed(1)}, id = floor(s); vec2 f = vec2(fract(s), vUv.y);
          vec2 at = vec2((mod(id, ${CELL.cols.toFixed(1)}) + f.x)/${CELL.cols.toFixed(1)}, 1.0 - (floor(id/${CELL.cols.toFixed(1)}) + 1.0 - f.y)/${CELL.rows.toFixed(1)});
          float has = step(id, uCount - 0.5), ink = dot(textureLod(tText, at, clamp(log2(max(length(dFdx(f)), length(dFdy(f)))*${CELL.w.toFixed(1)}), 0.0, 3.0)).rgb, uPick)*has;
          if (abs(id - uSlot) < 0.5) {
            float front = uGone*1.25 - 0.1 - f.x + 0.05*hash(vec2(floor(f.y*34.0), 2.0)), band_ = step(0.25, f.y)*step(f.y, 0.78);
            vec2 cell = floor(f*vec2(76.0, 34.0)); float dust = step(0.5, hash(cell + floor(uTime*14.0)*0.37))*step(0.45, hash(cell.yx));
            ink = mix(ink, dust*0.7*step(0.06, f.x)*step(f.x, 0.94), step(0.0, front)*band_);
            ink += exp(-front*front*900.0)*band_*step(0.001, uGone)*1.4;
          }
          float focus = exp(-vOff*vOff*13.0), side = gl_FrontFacing ? 1.0 : 0.0;
          float edge = exp(-pow((1.0 - vUv.y)*150.0, 2.0)) + 0.7*exp(-pow(vUv.y*110.0, 2.0)), cut = smoothstep(0.004, 0.0015, min(f.x, 1.0 - f.x))*step(0.86, vUv.y);
          vec3 eye = normalize(cameraPosition - vW), n = normalize(vN)*(side*2.0 - 1.0);
          float rim = pow(1.0 - max(dot(n, eye), 0.0), 3.0), gleam = pow(max(dot(reflect(-eye, n), normalize(vec3(-3.1, 2.4, 2.5))), 0.0), 40.0);
          vec3 warm = vec3(1.0, 0.94, 0.85);
          vec3 c = warm*ink*mix(0.16, 1.5, focus)*mix(0.12, 1.0, side) + warm*(edge*mix(0.1, 0.75, focus) + cut*0.5)*mix(0.35, 1.0, side) + warm*(rim*0.05 + gleam*0.12)*uOn;
          float a = max(mix(0.1, mix(0.72, 0.95, focus), side), clamp(ink*mix(0.4, 1.0, focus) + edge*0.6, 0.0, 1.0));
          gl_FragColor = vec4(c*vUp, a*vUp);
        }`,
    }));
    mesh.position.y = LIFT; mesh.renderOrder = 3 + i; mesh.visible = false; mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, u, r, h, up: 0, at: 0 };
  });

  const books = () => [0, 1, 2].map((i) => window.takeTrail?.read(i) || []);
  let rows = [[], [], []], rev = -1;
  const list = document.getElementById("traceList");
  function reread(track) {
    const now = window.takeTrail?.rev ?? 0;
    if (now !== rev) {
      rev = now;
      const before = rows.map((r) => r.length);
      rows = books();
      atlas.userData.redraw(rows);
      rings.forEach((ring, i) => {
        ring.u.uCount.value = rows[i].length;
        if (Math.round(ring.at) >= before[i] - 1 || !before[i]) ring.want = rows[i].length - 1;
      });
      list.dataset.track = "";
    }
    if (list.dataset.track !== String(track) && track >= 0) {
      list.dataset.track = track;
      list.replaceChildren(...rows[track].slice().reverse().map((row) => Object.assign(document.createElement("li"), { textContent: [row.gone ? "deleted" : row.name, ...row.lines, row.info].filter(Boolean).join(", ") })));
    }
  }

  // el tope del brazo queda justo delante de lo que se lee, en esta copia lo quito
  function clearFront(body, box) {
    const v = V3();
    body.traverse((o) => {
      if (!o.isMesh || !/dark|screw/.test(o.material.name)) return;
      const g = o.geometry, at = g.attributes.position, keep = [];
      const inside = (i) => box.containsPoint(v.fromBufferAttribute(at, i).applyMatrix4(o.matrix).applyMatrix4(body.matrix));
      for (let i = 0; i < g.index.count; i += 3) { const t = [0, 1, 2].map((k) => g.index.getX(i + k)); if (!inside(t[0])) keep.push(...t); }
      o.geometry = g.clone().setIndex(keep);
    });
  }
  let drive = null, ready = false;
  sharedModel("hdd").then(async (source) => {
    const model = source.clone(true), twins = new Map();
    model.traverse((o) => {
      if (!o.isMesh) return;
      if (!twins.has(o.material)) { const m = o.material.clone(), dim = { mirror: 0.03, machined: 0.1, steel: 0.42, arm: 0.42, cast: 0.5, screw: 0.4 }[m.name] || 1; m.color.multiplyScalar(dim); m.envMapIntensity = 0.8; if (m.name === "mirror") m.aoMap = null; else m.roughness = Math.max(m.roughness, 0.44); twins.set(o.material, m); }
      o.material = twins.get(o.material);
    });
    const arm = model.getObjectByName("arm"), platter = model.getObjectByName("platter");
    clearFront(model.getObjectByName("body"), new THREE.Box3(V3(0.355, -1, 0.235), V3(0.462, 1, 0.33)).translate(platter.position));
    model.scale.setScalar(SCALE); model.position.copy(platter.position).multiplyScalar(-SCALE);
    table.position.y = new THREE.Box3().setFromObject(model).min.y;
    await prepare(model, camera, scene);
    scene.add(model);
    drive = { arm, platter };
    ready = true;
  }).catch((error) => console.warn("evidence", error));

  let narrow = false, path = null;
  const heading = (az, u) => V3(-Math.cos(az), 0, -Math.sin(az)).lerp(V3(0, 1, 0), u).normalize();
  function plot() {
    const start = dive.start(narrow), keys = [{ p: 0, pos: start.pos, look: start.look, fov: start.fov }];
    const seat = (p, i, swing, near_, up, more = {}) => {
      const r = RINGS[i], az = headAt(r) + swing, d = r * (narrow ? 1.88 : 1.75) * near_, tilt = up * (narrow ? 1 : 0.9), y = LIFT + (r * STEP * SHAPE) / 2;
      const out = r + d * Math.cos(tilt);
      keys.push({ p, pos: V3(Math.cos(az) * out, y + d * Math.sin(tilt), Math.sin(az) * out), look: V3(Math.cos(headAt(r)) * r, y - d * (narrow ? 0.115 : 0.02), Math.sin(headAt(r)) * r), fov: narrow ? 44 : 38, ...more });
    };
    seat(0.105, 0, 0.1, 1.06, 0.36, { curve: false }); seat(0.31, 0, -0.08, 0.98, 0.3);
    seat(0.38, 1, 0.1, 1.05, 0.38); seat(0.575, 1, -0.08, 0.98, 0.32);
    seat(0.64, 2, 0.12, 1.06, 0.42); seat(0.835, 2, -0.06, 0.98, 0.36);
    keys.push({ p: 0.94, pos: V3(0.02, CAP + 1.05, 0.01), look: V3(0, 0, 0), fov: narrow ? 44 : 38, curve: true }, { p: 1, pos: V3(0, CAP + 0.05, 0), look: V3(0, 0, 0), fov: narrow ? 44 : 38 });
    path = new Path(keys);
  }

  const S = { track: -1, slot: -1, since: -99, clock: 0, p: 0, angle: 0, vel: 0, spin: 0, facing: 0, head: headAt(RINGS[0]) };
  const hand = { on: false, x: 0, x0: 0, moved: false, since: 0, v: 0, hold: 0, done: false };
  const cell = () => { const r = RINGS[Math.max(0, S.track)], d = r * (narrow ? 1.88 : 1.75); return (r * STEP * frame.h) / (2 * d * Math.tan(((narrow ? 44 : 38) * Math.PI) / 360)); };
  const last = (i) => Math.max(0, rows[i].length - 1);
  function grab(x) {
    if (S.track < 0) return false;
    Object.assign(hand, { on: true, x, x0: x, moved: false, since: S.clock, v: 0, done: false });
    return true;
  }
  function drag(x) {
    const ring = rings[S.track];
    if (!hand.on || !ring) return;
    if (Math.abs(x - hand.x0) > 7) hand.moved = true;
    if (!hand.moved) return;
    const over = ring.at < 0 || ring.at > last(S.track) ? 0.3 : 1, step = (-(x - hand.x) / cell()) * over;
    hand.x = x; ring.at += step; ring.want = null; hand.v = mix(hand.v, step, 0.5);
  }
  function drop() {
    const ring = rings[S.track];
    if (hand.on && hand.moved && ring) ring.want = clamp(Math.round(ring.at + clamp(hand.v * 9, -2.4, 2.4)), 0, last(S.track));
    hand.on = false;
  }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function find(x, y) {
    const ring = rings[S.track];
    if (!ring || ring.up < 0.9) return null;
    ray.setFromCamera(ndc.set((x / frame.w) * 2 - 1, 1 - (y / frame.h) * 2), camera);
    const { origin: o, direction: d } = ray.ray, a = d.x * d.x + d.z * d.z, b = o.x * d.x + o.z * d.z, k = b * b - a * (o.x * o.x + o.z * o.z - ring.r * ring.r);
    if (k < 0) return null;
    const t = (-b - Math.sqrt(k)) / a, at = V3().copy(o).addScaledVector(d, t), h = at.y - ring.mesh.position.y;
    if (h < -0.03 || h > ring.h + 0.03) return null;
    const slot = Math.floor(((((Math.atan2(at.x, at.z) - ring.mesh.rotation.y) / (Math.PI * 2)) % 1) + 1) % 1 * SLOTS);
    return slot < rows[S.track].length ? slot : null;
  }
  function click(x, y) {
    if (hand.done) return;
    const slot = find(x, y);
    if (slot !== null) rings[S.track].want = slot;
  }

  function update(seg, p, t, dt, pointer) {
    if (!path) return;
    const q = Math.max(0, p), u = ease(band(q, 0.01, 0.1)) * (1 - ease(band(q, 0.85, 0.93)));
    S.clock = t; S.p = p;
    reread(S.track);

    const v = path.at(q), settled = band(q, 0.06, 0.12) * (1 - band(q, 0.84, 0.9));
    if (p <= 0) { dive.eye.decompose(camera.position, camera.quaternion, camera.scale); camera.scale.setScalar(1); camera.fov = dive.fov; camera.updateProjectionMatrix(); }
    else {
      aim(camera, v, pointer, 0.05 * settled, narrow ? 0 : 0.12 * settled, narrow ? 0.03 * settled : 0.06 * settled);
      const az = q < 0.12 ? mix(Math.PI / 2, headAt(RINGS[0]), ease(band(q, 0, 0.1))) : headAt(RINGS[2]) - 0.06;
      camera.up.copy(heading(az, u)); camera.lookAt(v.look); camera.up.set(0, 1, 0);
    }

    const track = q < MARKS[0] || q >= MARKS[3] || !ready ? -1 : q < MARKS[1] ? 0 : q < MARKS[2] ? 1 : 2;
    if (track !== S.track) {
      if (track >= 0) { rings[track].at = rings[track].want = last(track); S.spin = calm ? 0 : Math.PI * 2; cue("seek"); }
      if (S.track >= 0) Object.assign(hand, { on: false, hold: 0 });
      S.track = track; S.since = t;
    }
    const r = track >= 0 ? RINGS[track] : q >= MARKS[3] ? RINGS[2] : RINGS[0], want = angleAt(r) - REST_AT;
    S.vel += ((want - S.angle) * 260 - S.vel * 24) * Math.min(dt, 0.033); S.angle += S.vel * Math.min(dt, 0.033);
    if (calm) S.angle = want;
    if (drive) drive.arm.rotation.y = S.angle;
    S.head += (headAt(r) - S.head) * Math.min(1, dt * 12);

    S.spin *= Math.pow(0.035, dt);
    if (track >= 0) {
      const ring = rings[track];
      if (ring.want !== null && ring.want !== undefined && !hand.on) {
        ring.at += (ring.want - ring.at) * (calm ? 1 : Math.min(1, dt * 7));
      }
      const still = hand.on && !hand.moved && track === 1, slot = Math.round(ring.at), row = rows[1][slot];
      if (slot !== S.slot && ring.up > 0.8) cue("tick", { rate: tune(slot), gain: 0.6 });
      S.slot = slot;
      hand.hold = still && row && !row.gone && t - hand.since > 0.28 && !hand.done ? hand.hold + dt / 1.05 : Math.max(0, hand.hold - dt * 3);
      if (still && hand.hold > 0) { wipe.uSlot.value = slot; follow("glide", 0.7, 0.75 + 1.1 * hand.hold); }
      if (hand.hold >= 1) { hand.done = true; hand.hold = 0; wipe.uSlot.value = -1; window.takeTrail?.erase(slot); cue("erase"); }
      wipe.uGone.value = Math.min(1, hand.hold);
      if (!hand.hold) wipe.uSlot.value = -1;
    }
    wipe.uTime.value = t % 60;
    const face = Math.PI / 2 - S.head;
    rings.forEach((ring, i) => {
      const down = ring.up === 0;
      ring.up = calm ? +(i === track) : clamp(ring.up + (i === track && t - S.since > 0.2 ? dt / 1.15 : -dt / 0.5));
      if (down && ring.up > 0) cue("unroll");
      ring.mesh.visible = ring.up > 0.001;
      if (i === track || ring.mesh.visible) ring.mesh.rotation.y = face - STEP * (ring.at + 0.5) + (i === track ? S.spin : 0);
      ring.u.uUp.value = ring.up; ring.u.uFace.value = face - ring.mesh.rotation.y;
      look.uUp.value.setComponent(i, ring.up);
      if (i === track) S.facing = ring.mesh.rotation.y;
    });
    look.uTurn.value = S.facing; look.uHead.value.set(r, face);
    if (drive) drive.platter.rotation.y = S.facing;

    step.move(q);
    if (step.up(0.008)) cue("switch", { pan: -0.4 });
    const start = band(q, 0.006, 0.022), on = start >= 1 || start <= 0 || calm ? start : Math.sin(t * 70) > 0 ? 1 : 0.2, lit = on * (1 - ease(band(q, 0.88, 0.96)));
    lamp.intensity = 11 * lit; look.uOn.value = lit; look.uGlow.value = +(track >= 0);
    shade.material.emissiveIntensity = 0.24 * lit; bulb.material.color.setRGB(7 * lit, 4.9 * lit, 2.7 * lit);
    look.uLeak.value = ease(band(q, 0.94, 1));
    scene.environmentIntensity = mix(0.12, 0.4, lit);
  }
  const step = crossing(), REST_AT = angleAt(REST), tip = V3();
  function holeAt(out) {
    camera.updateMatrixWorld();
    tip.set(0, CAP, 0).project(camera);
    out.set(tip.x * 0.5 + 0.5, tip.y * 0.5 + 0.5, BORE / (Math.max(0.01, camera.position.y - CAP) * 2 * Math.tan((camera.fov * Math.PI) / 360)));
  }
  function resize(w, h, dpr) {
    narrow = w / h < 0.9;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    surface.userData.resize(w, h, dpr);
    plot();
  }
  return { scene, camera, post, update, resize, holeAt, grab, drag, drop, click, hover: (x, y) => find(x, y) !== null, get ready() { return ready; } };
}
