import * as THREE from "./vendor/three-r170.js?v=20";
import { V3, asset, band, canvasTexture, clamp, cue, ease, loadModel, mix, modelUrl, sharedModel, tall, text } from "./kit.js?v=20";

// x, z and turn of each thing. the phone needs its own table, it sees a tall slice of the room
const LEFT = {
  wide: { hub: [-0.52, -0.36, 0.32], cup: [-0.86, -0.17, 0.7], sketch: [0.125, 0.335, -0.13], pencil: [0.185, 0.35, 1.2], driver: [0.42, 0.355, 0.42], screws: [0.3, 0.315, 0.4], keys: [-0.53, 0.33, 0.5], usb: [0.47, -0.2, 0.9], strip: [0.63, 0.06, -0.24], cases: [0.93, -0.36, -0.3], play: [0.74, -0.1, -0.35] },
  tall: { hub: [-0.4, -0.36, 0.34], cup: [-0.57, -0.17, 0.5], sketch: [-0.24, 0.7, 0.1], pencil: [-0.185, 0.72, 1.36], driver: [-0.33, 0.95, 0.5], screws: [-0.19, 0.9, 0.2], keys: [0.13, 1.19, -0.5], usb: [0.42, 0.2, 1.1], strip: [0.35, 0.64, -0.12], cases: [0.54, -0.37, -0.25], play: [0.42, -0.06, -0.42] },
};
const PAD_TOP = 0.0098, CASE = { w: 0.19, h: 0.0142, d: 0.135 };
// cell in stains.webp and side of the square it was baked on
const STAIN = { hub: [0, 0, 0.304], cup: [1, 0, 0.208], sketch: [2, 0, 0.2945], pencil: [3, 0, 0.2585], driver: [0, 1, 0.233], screws: [1, 1, 0.127], keys: [2, 1, 0.2111], usb: [3, 1, 0.132] };

// footprint and height, so a sheet dragged over them climbs instead of cutting through
const SOLID = { cup: [0.13, 0.13, 0.08], sketch: [0.15, 0.218, 0.0125], pencil: [0.18, 0.009, 0.0185], driver: [0.156, 0.022, 0.0125], screws: [0.08, 0.05, 0.012], keys: [0.13, 0.06, 0.006], usb: [0.055, 0.02, 0.006], strip: [0.062, 0.182, 0.004], cases: [0.2, 0.15, 0.11], play: [0.17, 0.12, 0.06] };
const COLS = 16, ROWS = 3, CELL = { w: 0.0625, h: 0.092 }, GLYPHS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:-'&!?/()";
const plain = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9.,:\-'&!?/() ]/g, " ").replace(/\s+/g, " ").trim();
// a title that does not fit loses whole words before it loses letters
function trim(s) {
  let t = plain(s);
  while (t.length > COLS && t.includes(" ")) t = t.slice(0, t.lastIndexOf(" "));
  return t.replace(/[ ,\-&(]+$/, "").slice(0, COLS);
}
function wrap(s) {
  const rows = [""];
  for (const w of plain(s).split(" ")) { const last = rows.at(-1); if (last && last.length + 1 + w.length > COLS) rows.push(w); else rows[rows.length - 1] = last ? `${last} ${w}` : w; }
  return rows.slice(0, ROWS);
}

function createBoard({ calm }) {
  const group = new THREE.Group(), W = COLS * CELL.w, H = ROWS * CELL.h, px = 96;
  const atlas = canvasTexture(8 * px, 6 * 144, (g) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, 8 * px, 6 * 144);
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.font = tall(132, 700);
    [...GLYPHS].forEach((c, i) => g.fillText(c, (i % 8 + 0.5) * px, (Math.floor(i / 8) + 0.5) * 144 + 47));
  }, THREE.NoColorSpace);
  const frame = new THREE.MeshStandardMaterial({ color: 0x0d0d0e, roughness: 0.45, metalness: 0.7 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(W + 0.05, H + 0.05, 0.05), frame);
  box.position.z = -0.027; box.castShadow = box.receiveShadow = true;
  group.add(box);
  // four pieces a cell: the halves that stay, and the one leaf that falls with the old letter in front and the new one behind
  const g = new THREE.BufferGeometry(), pos = [], uv = [], part = [], w = CELL.w * 0.9, h = CELL.h * 0.92;
  const quad = (y0, y1, z, k, flip) => [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]].forEach(([a, b]) => { pos.push((flip ? 0.5 - a : a - 0.5) * w, mix(y0, y1, b), z); uv.push(a, mix(y0, y1, b) / h + 0.5); part.push(k); });
  quad(0.0007, h / 2, 0, 0); quad(-h / 2, -0.0007, 0, 1); quad(0.0007, h / 2, 0, 2); quad(-h / 2, -0.0007, 0, 3);
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 1));
  const N = COLS * ROWS, state = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  g.setAttribute("aState", state);
  const glow = { value: 0 };
  const flaps = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
    uniforms: { tGlyph: { value: atlas }, uGlow: glow },
    vertexShader: `
      attribute float aPart; attribute vec3 aState; varying vec2 vUv; varying float vCell, vLit, vShade; varying vec3 vW;
      void main(){
        float k = aState.z, a = k*3.14159; vec3 p = position; vLit = 1.0; vCell = aState.x;
        if (aPart < 0.5) vCell = aState.y;
        if (aPart > 1.5) {
          float lean = aPart < 2.5 ? a : a - 3.14159, c = cos(lean), s = sin(lean);
          p = vec3(p.x, p.y*c, abs(p.y*s) + 0.004);
          if ((aPart < 2.5) == (k > 0.5)) p *= 0.0;
          if (aPart > 2.5) vCell = aState.y;
          vLit = 0.55 + 0.45*abs(c);
        }
        vShade = aPart > 0.5 && aPart < 1.5 ? 1.0 - 0.6*smoothstep(0.2, 0.7, k)*(1.0 - smoothstep(0.8, 1.0, k)) : 1.0;
        vUv = uv; vec4 w = modelMatrix*instanceMatrix*vec4(p, 1.0); vW = (instanceMatrix*vec4(p, 1.0)).xyz; gl_Position = projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `
      uniform sampler2D tGlyph; uniform float uGlow; varying vec2 vUv; varying float vCell, vLit, vShade; varying vec3 vW;
      void main(){
        float cell = floor(vCell + 0.5), line = floor(cell/8.0 + 0.01); vec2 at = vec2(cell - line*8.0, line), q = vec2((at.x + 0.09 + vUv.x*0.82)/8.0, 1.0 - (at.y + 1.0 - vUv.y)/6.0);
        float ink = smoothstep(0.35, 0.65, texture2D(tGlyph, q).r), fall = 0.35 + 0.65*exp(-max(${(H / 2).toFixed(3)} - vW.y, 0.0)*4.2);
        float seam = smoothstep(0.0, 0.035, abs(vUv.y - 0.5)), round_ = 0.86 + 0.14*smoothstep(0.0, 0.12, min(vUv.y, 1.0 - vUv.y));
        vec3 c = mix(vec3(0.03, 0.03, 0.031), vec3(0.93, 0.9, 0.84), ink)*(0.012 + uGlow*fall)*vLit*vShade*mix(0.45, 1.0, seam)*round_;
        gl_FragColor = vec4(c, 1.0);
      }`,
    side: THREE.DoubleSide,
  }), N);
  const m4 = new THREE.Matrix4();
  for (let r = 0, i = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++, i++) flaps.setMatrixAt(i, m4.makeTranslation((c + 0.5) * CELL.w - W / 2, H / 2 - (r + 0.5) * CELL.h, 0));
  flaps.frustumCulled = false;
  group.add(flaps);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, W * 0.62, 16), new THREE.MeshStandardMaterial({ color: 0x1b1b1c, roughness: 0.3, metalness: 0.9 })); bar.rotation.z = Math.PI / 2; bar.position.set(0, H / 2 + 0.075, 0.085);
  const lit = new THREE.Mesh(new THREE.BoxGeometry(W * 0.58, 0.003, 0.006), new THREE.MeshBasicMaterial({ color: 0 })); lit.position.set(0, H / 2 + 0.066, 0.083);
  group.add(bar, lit);
  for (const x of [-0.16, 0.16]) { const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.12, 10), bar.material); arm.position.set(x, H / 2 + 0.05, 0.034); arm.rotation.x = 1.0; group.add(arm); }

  const cells = Array.from({ length: N }, () => ({ now: 0, next: 0, goal: 0, k: 0, wait: 0, left: 0 }));
  let pages = [], page = -1, since = 0;
  const code = (ch) => Math.max(0, GLYPHS.indexOf(ch || " "));
  function show(rows) {
    cells.forEach((c, i) => {
      const goal = code((rows[Math.floor(i / COLS)] || "")[i % COLS]);
      if (goal === c.goal && c.left === 0) return;
      c.goal = goal; c.left = calm ? 1 : 3 + Math.floor(Math.random() * 4); c.wait = calm ? 0 : (i % COLS) * 0.028 + Math.floor(i / COLS) * 0.12 + Math.random() * 0.06;
    });
  }
  function turn() { if (!pages.length) return; page = (page + 1) % pages.length; since = 0; show(pages[page]); cue("flap"); }
  return {
    group, turn, hit: [box, flaps], size: { w: W + 0.05, h: H + 0.05 },
    set(next) { const same = JSON.stringify(next) === JSON.stringify(pages); pages = next; if (!same && page >= 0) { page = Math.min(page, pages.length - 1); show(pages[page] || []); } },
    update(dt, lamp, seen) {
      glow.value = 0.55 * lamp; lit.material.color.setRGB(6 * lamp, 5.2 * lamp, 4.1 * lamp);
      if (!seen) return;
      since += dt;
      if (page < 0 ? lamp > 0.4 : since > 9 && pages.length > 1) turn();
      let moved = false;
      cells.forEach((c, i) => {
        if (!c.left) return;
        moved = true;
        if (c.wait > 0) { c.wait -= dt; return; }
        if (c.k === 0) c.next = c.left === 1 ? c.goal : 1 + Math.floor(Math.random() * 36);
        c.k += dt / 0.085;
        if (c.k >= 1) { c.now = c.next; c.k = 0; c.left--; }
        state.setXYZ(i, c.now, c.k ? c.next : c.now, c.k);
      });
      if (moved) state.needsUpdate = true;
    },
  };
}

export function createThings({ scene, calm, lamp, prepare, camera, wallZ }) {
  const stains = [], atlas = new THREE.TextureLoader().load(asset("stains.webp"), () => stains.forEach((t) => { t.needsUpdate = true; }));
  const ink = (file, map) => new THREE.MeshBasicMaterial({ color: 0x050302, alphaMap: map || new THREE.TextureLoader().load(asset(file)), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  function stain(file, size, map) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), ink(file, map));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.0004;
    return m;
  }
  function cellStain(name) {
    const [x, y, size] = STAIN[name], map = atlas.clone();
    map.repeat.set(0.25, 0.5); map.offset.set(x / 4, 1 - (y + 1) / 2);
    stains.push(map); if (atlas.image) map.needsUpdate = true;
    return stain(null, size, map);
  }
  const put = {}, spots = Object.fromEntries(Object.keys(LEFT.wide).map((k) => { const g = new THREE.Group(); g.visible = false; scene.add(g); return [k, g]; }));
  Object.assign(put, spots);

  const board = createBoard({ calm });
  scene.add(board.group);

  let data = { now: [], song: null }, faceAt = 0, flash = 0;
  const zone = window.takeProfile?.timezone, place = window.takeProfile?.place || "";
  const say = (options) => { try { return new Intl.DateTimeFormat("en-GB", { timeZone: zone, ...options }).format(new Date()); } catch { return ""; } };
  const face = canvasTexture(720, 400, (g) => {
    const W = 720, H = 400, m = 66, song = data.song, mode = faceAt % (song ? 2 : 1);
    const sky = g.createRadialGradient(W * 0.72, H * 1.05, 20, W * 0.72, H * 1.05, W * 0.75);
    sky.addColorStop(0, "#3a3330"); sky.addColorStop(0.5, "#151414"); sky.addColorStop(1, "#050506");
    g.fillStyle = sky; g.fillRect(0, 0, W, H); g.textBaseline = "alphabetic";
    if (mode === 0) {
      g.fillStyle = "#fff"; g.font = text(178, 500); g.fillText(say({ hour: "2-digit", minute: "2-digit" }), m - 8, 224);
      g.fillStyle = "rgba(255,255,255,0.66)"; g.font = text(40); g.fillText(`${say({ weekday: "long" })} ${say({ day: "numeric", month: "long" })}`, m, 286);
      g.fillStyle = "rgba(255,255,255,0.42)"; g.font = text(32); g.fillText(place, m, 332);
    } else {
      g.fillStyle = "rgba(255,255,255,0.5)"; g.font = text(27); g.fillText(song.live ? "playing now" : "last played", m, 128);
      g.fillStyle = "#fff"; let size = 72; g.font = text(size, 600); while (size > 34 && g.measureText(song.title).width > W - m * 2) g.font = text(--size, 600); g.fillText(song.title, m, 214);
      g.fillStyle = "rgba(255,255,255,0.66)"; g.font = text(36); g.fillText(song.artist, m, 266);
    }
  });
  setInterval(() => face.userData.redraw(), 20000);
  // the mesh came with its uv counted from the top
  face.repeat.y = -1; face.offset.y = 1;
  const screenMat = new THREE.MeshBasicMaterial({ map: face, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, side: THREE.DoubleSide }), haloMat = new THREE.MeshBasicMaterial({ color: 0 });

  const dress = {
    fabric(m) {
      m.color.setRGB(0.05, 0.05, 0.053); m.roughness = 0.95; m.envMapIntensity = 0.7;
      m.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <color_fragment>", `
          vec2 w = vec2(atan(vAt.z, vAt.x)*34.0 + vAt.x*22.0, vAt.y*46.0); float fine = clamp(length(fwidth(w))*0.9, 0.0, 1.0);
          float knit = (0.5 + 0.5*sin(w.x*3.14159))*(0.5 + 0.5*sin(w.y*3.14159 + 1.57*mod(floor(w.x), 2.0)));
          diffuseColor.rgb *= mix(0.45 + 1.3*knit, 1.0, fine);`);
      };
    },
    glass(m) { m.color.setRGB(0.004, 0.004, 0.005); m.roughness = 0.08; m.envMapIntensity = 1.2; },
    coffee(m) { m.color.setRGB(0.05, 0.02, 0.008); m.roughness = 0.12; m.envMapIntensity = 1.4; },
    clay(m) { m.color.setRGB(0.045, 0.043, 0.042); m.roughness = 0.5; },
    steel(m) { m.color.setRGB(0.75, 0.74, 0.72); m.roughness = 0.24; m.envMapIntensity = 2; },
    brass(m) { m.envMapIntensity = 1.8; },
    black(m) { m.color.setRGB(0.045, 0.045, 0.047); m.roughness = 0.42; m.metalness = 0.6; },
    page(m) { m.color.setScalar(1); m.map = page; m.roughness = 0.92; },
    lacquer(m) { m.color.setRGB(0.03, 0.03, 0.032); m.roughness = 0.28; },
  };
  const page = new THREE.TextureLoader().load(asset("sketch.webp")); page.colorSpace = THREE.SRGBColorSpace; page.anisotropy = 8;
  function spread(g) {
    g.computeBoundingBox();
    const p = g.attributes.position, { min, max } = g.boundingBox, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) - min.x) / (max.x - min.x); uv[i * 2 + 1] = 1 - (p.getZ(i) - min.z) / (max.z - min.z); }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  }
  loadModel(modelUrl("things")).then(async (model) => {
    const parts = {};
    model.traverse((o) => { if (o.isMesh && o.material.name === "page") spread(o.geometry); if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (!o.material.userData.done) { o.material.userData.done = true; dress[o.material.name]?.(o.material); } } });
    [...model.children].forEach((o) => { parts[o.name] = o; });
    for (const name of Object.keys(STAIN)) {
      const o = parts[name];
      o.scale.multiplyScalar(0.1); o.position.multiplyScalar(0.1);
      spots[name].add(o, cellStain(name));
    }
    for (const [name, material] of [["screen", screenMat], ["halo", haloMat]]) {
      const o = parts[name]; o.scale.multiplyScalar(0.1); o.position.multiplyScalar(0.1);
      o.traverse((m) => { if (m.isMesh) { m.material = material; m.castShadow = false; } });
      spots.hub.add(o);
    }
    await prepare(model, camera, scene);
    Object.keys(STAIN).forEach((n) => { spots[n].visible = true; });
    lamp.shadow.needsUpdate = true;
  }).catch((error) => console.warn("things", error));

  const ring = new THREE.Mesh(new THREE.RingGeometry(0.0215, 0.0245, 64, 1), new THREE.MeshBasicMaterial({ color: 0x120804, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(0.085, 0.0003, 0.075); spots.cup.add(ring);

  const strip = new THREE.TextureLoader().load(asset("strip.webp")); strip.colorSpace = THREE.SRGBColorSpace; strip.anisotropy = 8;
  {
    const g = new THREE.PlaneGeometry(0.062, 0.182, 6, 18); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, 0.0022 * Math.pow(Math.abs(p.getZ(i)) / 0.091, 3) + 0.0008); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: strip, roughness: 0.3, side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true;
    spots.strip.add(m); spots.strip.visible = true;
  }

  // the titles come from what i really play, nothing here is made up
  const BACK = ["#121213", "#d9d2c4", "#23282c", "#a8391a", "#3c4038"], spines = [], pile = new THREE.Group();
  const beneath = stain("pad-shadow.webp", 0.3); spots.cases.add(pile, beneath);
  function stack(games) {
    BACK.forEach((color, i) => {
      if (!spines[i]) {
        const map = canvasTexture(1216, 92, (g, c, title = "") => {
          g.fillStyle = color; g.fillRect(0, 0, c.width, c.height); g.fillStyle = i === 1 ? "#1a1612" : "#efe9dc"; g.textBaseline = "alphabetic"; g.font = tall(62, 700);
          g.fillText(title.toUpperCase(), 44, 68, 980); g.globalAlpha = 0.5; g.fillRect(1100, 14, 3, 64); g.globalAlpha = 1;
        });
        const shell = new THREE.MeshStandardMaterial({ color, roughness: 0.42 }), spine = new THREE.MeshStandardMaterial({ map, roughness: 0.42 });
        const box = new THREE.Mesh(new THREE.BoxGeometry(CASE.w, CASE.h * 0.95, CASE.d), [shell, shell, shell, shell, spine, shell]);
        box.position.set([0, 0.006, -0.007, 0.003, -0.002][i], CASE.h * (i + 0.5), [0, -0.004, 0.003, 0.005, -0.002][i]); box.rotation.y = [0, 0.05, -0.09, 0.03, -0.05][i]; box.castShadow = box.receiveShadow = true;
        pile.add(box); spines[i] = { box, map };
      }
      spines[i].box.visible = i < games.length;
      if (games[i]) spines[i].map.userData.redraw(plain(games[i].title));
    });
    roof.position.y = CASE.h * Math.min(games.length, BACK.length);
    // with no games to show the car simply sits on the wood
    beneath.scale.setScalar(games.length ? 1 : 0.55); beneath.scale.y *= games.length ? 0.78 : 0.62; beneath.rotation.z = games.length ? 0 : roof.rotation.y;
    spots.cases.visible = true; lamp.shadow.needsUpdate = true;
  }
  const roof = new THREE.Group(); spots.cases.add(roof);
  sharedModel("huracan").then(async (model) => {
    const metal = new THREE.MeshStandardMaterial({ color: 0xc9cbce, metalness: 0.65, roughness: 0.3, envMapIntensity: 2.4 }), body = model.clone(true), size = new THREE.Box3().setFromObject(body).getSize(V3()), k = 0.115 / Math.max(size.x, size.z);
    body.traverse((o) => { if (o.isMesh) { o.material = metal; o.castShadow = o.receiveShadow = true; } });
    body.scale.multiplyScalar(k);
    const box = new THREE.Box3().setFromObject(body), c = box.getCenter(V3()); body.position.set(body.position.x - c.x, body.position.y - box.min.y, body.position.z - c.z);
    await prepare(body, camera, scene);
    roof.add(body); roof.rotation.y = 0.5; lamp.shadow.needsUpdate = true;
  }).catch((error) => console.warn("car", error));

  loadModel(modelUrl("pad")).then(async (m) => {
    const card = m.getObjectByName("card"), solid = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.5 });
    m.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.material.color.setScalar(2.1); o.material.roughness = 0.8; o.material.envMapIntensity = 1.6; } });
    card.position.set(-0.145, card.position.y, 0.06); card.rotation.y += 0.5;
    const cable = new THREE.CatmullRomCurve3([V3(0.032, 0.0225, -0.018), V3(0.047, 0.02, -0.05), V3(0.075, 0.0026, -0.09), V3(0.15, 0.0026, -0.1), V3(0.19, 0.0026, -0.02), V3(0.12, 0.0026, 0.02), V3(0.1, 0.0066, -0.06), V3(0.03, 0.0026, -0.14), V3(-0.09, 0.0026, -0.25), V3(-0.2, 0.0026, -0.42), V3(-0.3, 0.0026, -0.8)]);
    const cord = new THREE.Mesh(new THREE.TubeGeometry(cable, 160, 0.0024, 10), solid); cord.castShadow = cord.receiveShadow = true; m.add(cord);
    await prepare(m, camera, scene);
    spots.play.add(m, stain("pad-shadow.webp", 0.24)); spots.play.visible = true;
    lamp.shadow.needsUpdate = true;
  }).catch((error) => console.warn("pad", error));

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function find(x, y) {
    ray.setFromCamera(ndc.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera);
    if (ray.intersectObjects(board.hit, false).length) return "board";
    return spots.hub.visible && ray.intersectObject(spots.hub, true).length ? "hub" : null;
  }
  const solids = Object.entries(SOLID).map(([name, [w, h, top]]) => ({ name, w, h, top, group: spots[name], at: spots[name].position, yaw: 0 }));
  return {
    stain, solids,
    lay(narrow, screen) {
      for (const [name, [x, z, turn]] of Object.entries(LEFT[narrow ? "tall" : "wide"])) { spots[name].position.set(x, name === "pencil" ? PAD_TOP : 0, z); spots[name].rotation.y = turn; }
      for (const s of solids) s.yaw = s.group.rotation.y;
      board.group.position.set(0, screen.y + screen.h / 2 + (narrow ? 0.15 : 0.035) + board.size.h / 2, wallZ + 0.056);
    },
    setData(next) {
      data = next;
      const pages = [], game = next.games?.[0], build = next.now?.[0];
      if (window.takeSeason) pages.push(window.takeSeason);
      if (next.song) pages.push([next.song.live ? "PLAYING NOW" : "LAST PLAYED", trim(next.song.title), trim(next.song.artist)]);
      if (game) pages.push([game.active ? "IN GAME" : "LATELY", trim(game.title), trim(game.time)]);
      if (build) pages.push([trim(build[0]), trim(build[1]), ""]);
      const line = window.takeProfile?.tagline;
      if (line) pages.push(wrap(line));
      board.set(pages);
      face.userData.redraw();
      stack(next.games || []);
    },
    find,
    click(x, y) {
      const hit = find(x, y);
      if (hit === "board") board.turn();
      if (hit === "hub") { faceAt++; flash = 1; face.userData.redraw(); cue("tick"); }
      return Boolean(hit);
    },
    update(t, dt, light, seen) {
      flash = Math.max(0, flash - dt * 1.4);
      const beat = data.song?.live && !calm ? 0.55 + 0.45 * Math.sin(t * 2.2) : 0.5, k = 0.35 + 0.5 * beat + flash * 2.2;
      haloMat.color.setRGB(k, k * mix(0.9, 0.5, data.song?.live ? 1 : 0), k * mix(0.82, 0.24, data.song?.live ? 1 : 0));
      screenMat.color.setScalar(1.15);
      board.update(dt, ease(clamp(band(light, 0.1, 0.7))), seen);
    },
  };
}
