import * as THREE from "./vendor/three-r170.js?v=19";
import { Path, V3, aim, band, bakeEnv, clamp, cue, ease, ease2, fit, lightCard, loadModel, modelUrl, sharedModel, NOISE, rbox, tall, wordTexture } from "./kit.js?v=19";
import { copyPorsche, loadPorsche, LENGTH, PROFILE } from "./porsche.js?v=19";

const STEP = 13, SPAN = 0.94 / 5, WALL = 11, SUN = 7.6, SKY = 0.85;

export function createObjects({ renderer, lite, calm, prepare }) {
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
  const plaster = new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.94, envMapIntensity: 0.32 });
  plaster.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt;\n${NOISE}`)
      .replace("#include <color_fragment>", `
        vec2 q = vec2(vAt.x, vAt.y - vAt.z);
        float cloud = fbm(q*0.7), fine = vnoise(q*vec2(70.0, 34.0));
        diffuseColor.rgb *= 0.9 + 0.13*cloud + 0.035*(fine - 0.5);
        float cut = min(abs(fract(q.x/6.5 + 0.5) - 0.5)*6.5, abs(vAt.y - 5.6));
        diffuseColor.rgb *= 1.0 - 0.45*smoothstep(0.014, 0.006, cut);`);
  };
  const room = new THREE.Mesh(sweep, plaster);
  room.receiveShadow = true;
  scene.add(room);

  const DIR = V3(-0.78, 0.62, 0.8).normalize();
  const sun = new THREE.DirectionalLight(0xffecd2, SUN);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(lite ? 1024 : 3072);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 9, bottom: -9, near: 1, far: 60 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = lite ? 1.5 : 2.2;
  sun.shadow.autoUpdate = false;
  const sky = new THREE.HemisphereLight(0xdbe5f3, 0xb9a992, SKY);
  scene.add(sun, sun.target, sky);

  // i keep these openings behind the camera, they only exist to cut the sun before it lands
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
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt;\n${NOISE}`)
      .replace("#include <color_fragment>", `
        vec2 q = abs(normalize(cross(dFdx(vAt), dFdy(vAt))).y) > 0.5 ? vAt.xz : vec2(vAt.x + vAt.z, vAt.y);
        float pit = smoothstep(0.8, 0.88, vnoise(q*58.0))*smoothstep(0.35, 0.65, vnoise(q*2.0));
        diffuseColor.rgb *= (0.8 + 0.34*fbm(q*2.4))*(0.95 + 0.1*vnoise(q*190.0))*(1.0 - 0.55*pit);`);
  };
  const slate = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.36, metalness: 0.2, envMapIntensity: 0.6 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe4e5e8, roughness: 0.09, metalness: 1, envMapIntensity: 1.25 });

  const pieces = window.takeProfile?.pieces || [];
  const spots = [
    { block: [3.4, 0.62, 2.5], z: 3.1, yaw: -0.42, word: [0.35, 2.85], load: () => loadModel(modelUrl("ps2")).then((m) => fit(m, 2.85, "x")) },
    { block: [3.1, 1.05, 1.5], z: 3.0, yaw: 0.34, word: [0, 2.75], load: () => loadModel(modelUrl("hdd")).then(drive) },
    { block: [2.3, 0.95, 2.3], z: 2.9, yaw: -0.3, word: [0, 3.1], dark: true, load: () => loadPorsche().then(steering) },
    { block: null, z: 0, yaw: 0, word: [0, 2.5], load: () => sharedModel("huracan").then((m) => parked(m.clone(true))) },
    { block: [4.4, 0.3, 2.6], z: 2.9, yaw: -Math.PI / 2, word: [0.2, 2.75], load: () => loadPorsche().then(miniature) },
  ];
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9b8b4, metalness: 1, roughness: 0.28 });
  const lathe = (r, h, x, y, z, target) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 40), steel); m.position.set(x, y, z); target.add(m); return m; };
  // it stands on its long edge the way an opened drive ends up on a bench, and the arm keeps looking for a track
  let arm = null, platter = null;
  function drive(model) {
    model.rotation.x = Math.PI / 2;
    arm = model.getObjectByName("arm"); platter = model.getObjectByName("platter");
    // the baked shade belongs to a disc that stands still, on a mirror that spins it would go round with it
    platter.traverse((o) => { if (o.isMesh && o.material.name === "mirror") { o.material.aoMap = null; o.material.roughness = 0.07; } });
    return fit(model, 2.75, "x");
  }
  // the wheel comes out of the car that closes the shelf, so it costs no download and it is the same part to the last screw
  let wheel = null;
  const HUB = V3(0.288, 0.677, 0.259), RAKE = 0.206;
  function steering(source) {
    const g = new THREE.Group(), part = new THREE.Group(), box = new THREE.Box3(), own = new THREE.Box3();
    source.children.forEach((m) => { if (/steer/i.test(m.material.name)) box.expandByObject(m); });
    box.expandByScalar(0.03);
    source.children.forEach((m) => { if (!box.containsBox(own.setFromObject(m))) return; const c = m.clone(); c.material = m.material.clone(); c.position.sub(HUB); part.add(c); });
    const flat = new THREE.Group(), column = new THREE.Group();
    part.rotation.y = Math.PI; flat.rotation.x = RAKE; flat.add(part); flat.scale.setScalar(8.6);
    wheel = new THREE.Group(); wheel.add(flat);
    column.add(wheel); column.rotation.x = -0.1; column.position.set(0, 1.62, 0.25);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.045, 18, 60), steel); ring.position.z = -0.5; column.add(ring);
    g.add(column);
    lathe(0.05, 1.32, 0, 0.66, -0.25, g); lathe(0.3, 0.05, 0, 0.025, -0.25, g); g.traverse((o) => { if (o.material === steel) o.material = chrome; });
    return g;
  }
  function parked(model) {
    const g = fit(model, 4.6, "max"), hung = new THREE.Group();
    g.rotation.set(Math.PI / 2, 0, 0);
    g.position.y = 0;
    hung.add(g);
    return hung;
  }
  const MINI = 3.5 / LENGTH;
  function miniature(source) {
    const g = new THREE.Group(), car = copyPorsche(source);
    car.scale.setScalar(MINI);
    g.add(car);
    return g;
  }

  let narrow = false, path = null, moved = true, focus = -1, passed = -1;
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
    scene.add(spot.sign);
  });
  const ready = (i) => {
    const spot = spots[i];
    spot.job ||= spot.load().then(async (g) => {
      g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
      await prepare(g, camera, scene);
      spot.stand.add(g);
      moved = true;
    }).catch((error) => console.warn("object", i, error));
    return spot.job;
  };

  const turn = { x: 0, v: 0 };
  function spin(dx) { turn.v = clamp(turn.v + dx * 1.5, -0.25, 0.25); }

  function plot() {
    const n = narrow, keys = [];
    const shot = (i, a, b) => {
      const from = i * SPAN, x = i * STEP;
      const place = ([dx, y, z], [lx, ly], fov) => ({ pos: V3(x + dx, y, z), look: V3(x + lx, ly, 1.4), fov });
      keys.push({ p: from + SPAN * (i ? 0.22 : 0.02), ...place(...a), curve: i > 0 }, { p: from + SPAN * (i === 4 ? 0.62 : 0.8), ...place(...b) });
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

  function update(seg, p, t, dt, pointer) {
    if (!path) return;
    const q = Math.max(0, p), at = clamp(Math.floor(q / SPAN), 0, 4), own = clamp((q - at * SPAN) / SPAN);
    ready(at); if (own > 0.2 && at < 4) ready(at + 1);
    if (focus !== at) { focus = at; turn.x = turn.v = 0; moved = true; }
    if (at !== passed) { if (passed >= 0 && Math.abs(at - passed) === 1) cue("step"); passed = at; }
    turn.x += turn.v; turn.v *= 0.93;
    if (Math.abs(turn.v) < 1e-4) turn.v = 0;
    const settle = at === 4 ? 1 - ease(band(own, 0.45, 0.8)) : 1;
    spots.forEach((spot, i) => {
      const seen = i === at || (i === at + 1 && own > 0.5) || (i === at - 1 && own < 0.5);
      if (seen !== spot.stand.visible) { spot.stand.visible = seen; moved = true; }
      if (!spot.stand.visible) return;
      const swing = calm || i === 4 ? 0 : (clamp((q - i * SPAN) / SPAN, -0.3, 1.3) - 0.5) * (i === 3 ? 0.16 : 0.5);
      const yaw = spot.yaw + swing + (i === at ? turn.x * 9 * settle : 0);
      if (i === 3) {
        if (Math.abs(spot.stand.rotation.z - yaw) > 1e-4) { spot.stand.rotation.z = yaw; moved = true; }
        spot.stand.position.set(3 * STEP, 2.75, 0.02);
      } else {
        const turned = i === 2 ? spot.yaw + swing : yaw;
        if (Math.abs(spot.stand.rotation.y - turned) > 1e-4) { spot.stand.rotation.y = turned; moved = true; }
      }
    });
    if (at === 1 && arm && !calm) {
      platter.rotation.y = t * 2.6;
      const beat = Math.floor(t * 1.4), track = (k) => Math.sin(k * 12.9898) * 0.11 - 0.02, k = ease(clamp((t * 1.4 - beat) * 5));
      if (k < 1) moved = true;
      arm.rotation.y = track(beat - 1) + (track(beat) - track(beat - 1)) * k;
    }
    if (at === 2 && wheel) {
      const lock = clamp((own - 0.5) * 0.7, -0.35, 0.35) + (calm ? 0 : turn.x * -9);
      if (Math.abs(wheel.rotation.z - lock) > 1e-4) { wheel.rotation.z = lock; moved = true; }
    }

    const v = path.at(q);
    if (p < 0) v.pos.z += -p * 1.6;
    const still = 1 - ease(band(q, 0.86, 0.95));
    aim(camera, v, pointer, 0.28 * still, narrow ? 0 : -0.045 * still, 0);

    const off = ease2(band(q, 0.9, 0.962));
    sun.intensity = SUN * (1 - off); sky.intensity = SKY * (1 - off);
    scene.environmentIntensity = 1 - off;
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
    plot();
  }
  ready(0);
  return { scene, camera, post, update, resize, spin, get ready() { return Boolean(spots[0].stand.children.length); }, loadAll: () => Promise.all(spots.map((_, i) => ready(i))) };
}
