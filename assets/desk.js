import * as THREE from "./vendor/three-r170.js?v=18";
import { text as plain, Path, V3, aim, asset, band, bakeEnv, canvasTexture, clamp, cue, ease, ease2, lightCard, mix, mono, NOISE, rbox, tall } from "./kit.js?v=18";
import { createThings } from "./things.js?v=18";
import { CMD, createLinks, drawTerminal, K as INNER } from "./portal.js?v=18";

const html = document.documentElement;
const SCREEN = { w: 1.05, h: 0.536, y: 0.47, z: -0.52 };
const WING = { w: 0.257, gap: 0.03, yaw: 0.26 };
// one car, three frames: where each display reads inside the sheet, which holds the same shot under three separate lights
const FRAMES = [[0, 441 / 2701], [449 / 2701, 1803 / 2701], [2260 / 2701, 441 / 2701]];
// how a pin like this comes to rest when it is dropped: on the edge of its clutch and two of its points
const REST = [-0.98649, 0.16380, 0.00000, 0.00000, 0.02836, 0.17077, 0.98490, 0.00471, 0.16133, 0.97160, -0.17311, -0.00000, 0, 0, 0, 1], PIN = { size: 0.028002, x: 0.001108, z: 0.007766 };
const LAMP = 5;
const INK = "#15130f", PAPER = "#efeadd";

const image = (url) => new Promise((resolve) => {
  if (!url) return resolve(null);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => resolve(img); img.onerror = () => resolve(null);
  img.src = url;
});
function lines(g, text, width) {
  const out = [];
  let row = "";
  for (const word of String(text).split(/\s+/)) {
    const next = row ? `${row} ${word}` : word;
    if (row && g.measureText(next).width > width) { out.push(row); row = word; } else row = next;
  }
  if (row) out.push(row);
  return out;
}
function fibre(g, w, h, tone) {
  g.fillStyle = tone; g.fillRect(0, 0, w, h);
  g.globalAlpha = 0.05;
  for (let i = 0; i < (w * h) / 900; i++) { g.fillStyle = i % 2 ? "#000" : "#fff"; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1); }
  g.globalAlpha = 1;
}

const MM = 7;
const SHEETS = {
  now: { w: 210, h: 297, draw(g, c, data) {
    fibre(g, c.width, c.height, PAPER);
    const m = 15 * MM, w = c.width - m * 2;
    g.fillStyle = INK; g.textBaseline = "alphabetic";
    g.font = tall(96 * MM, 800);
    g.fillText("Now", m - 6, 84 * MM);
    let y = 108 * MM;
    for (const [kind, title, text] of data.now) {
      g.fillRect(m, y, w, 2);
      g.font = mono(4.4 * MM, 400); g.fillStyle = "#d8420f"; g.fillText(kind, m, y + 7.6 * MM);
      g.fillStyle = INK; g.font = plain(8.6 * MM, 700); g.fillText(title, m + 34 * MM, y + 9.4 * MM);
      g.font = plain(6.6 * MM);
      lines(g, text, w - 34 * MM).forEach((l, i) => g.fillText(l, m + 34 * MM, y + (19.6 + i * 8.6) * MM));
      y += 58 * MM;
    }
  } },
  uses: { w: 92, h: 196, torn: true, draw(g, c, data) {
    fibre(g, c.width, c.height, "#f3f3ef");
    const m = 8 * MM, w = c.width - m * 2;
    g.fillStyle = "#1c1c20"; g.textBaseline = "alphabetic"; g.textAlign = "center";
    g.font = tall(27 * MM, 800); g.fillText("USES", c.width / 2, 30 * MM);
    g.textAlign = "left";
    let y = 44 * MM;
    const rule = () => { g.font = mono(3.6 * MM); g.fillText("-".repeat(60).slice(0, Math.floor(w / g.measureText("-").width)), m, y); y += 8 * MM; };
    rule();
    data.uses.forEach(([title, text], i) => {
      g.font = mono(4.7 * MM, 600); g.fillText(String(i + 1).padStart(2, "0"), m, y);
      lines(g, title, w - 13 * MM).forEach((l) => { g.fillText(l, m + 13 * MM, y); y += 5.8 * MM; });
      g.font = mono(4 * MM); lines(g, text, w - 13 * MM).forEach((l) => { g.fillText(l, m + 13 * MM, y); y += 5.2 * MM; });
      y += 4.4 * MM;
    });
    rule();
    g.font = mono(4.7 * MM, 600); g.fillText("items", m, y); g.textAlign = "right"; g.fillText(String(data.uses.length), c.width - m, y); g.textAlign = "left";
    g.globalCompositeOperation = "destination-out";
    g.beginPath(); g.moveTo(0, c.height);
    for (let i = 0, n = 26; i <= n; i++) g.lineTo((i / n) * c.width, c.height - (i % 2 ? 0 : 2.4 * MM));
    g.lineTo(c.width, c.height); g.fill();
    g.globalCompositeOperation = "source-over";
  } },
  photo: { w: 100, h: 122, draw(g, c, data, art) {
    fibre(g, c.width, c.height, "#f6f4ee");
    const m = 7 * MM, s = c.width - m * 2;
    g.fillStyle = "#141416"; g.fillRect(m, m, s, s);
    if (art.avatar) g.drawImage(art.avatar, m, m, s, s);
    if (art.decor) g.drawImage(art.decor, m - s * 0.02, m - s * 0.02, s * 1.04, s * 1.04);
    g.fillStyle = INK; g.textBaseline = "alphabetic";
    g.font = tall(13 * MM, 800); g.fillText(data.name, m, c.height - 9.5 * MM);
    const at = m + g.measureText(data.name).width + 4 * MM;
    g.font = mono(4.1 * MM); g.fillText(data.handle, at, c.height - 13.6 * MM);
    if (data.status) { g.fillStyle = "#d8420f"; g.fillText(data.status, at, c.height - 8.6 * MM); }
  } },
  note: { w: 78, h: 78, draw(g, c, data) {
    fibre(g, c.width, c.height, "#ff7a2e");
    const text = data.custom || "", m = 7 * MM, room = c.width - m * 2;
    let size = 24 * MM, rows = [];
    for (; size > 6 * MM; size *= 0.93) { g.font = tall(size, 800); rows = lines(g, text, room); if (rows.length * size * 0.92 < room && rows.every((r) => g.measureText(r).width <= room)) break; }
    g.fillStyle = INK; g.textBaseline = "alphabetic";
    rows.forEach((r, i) => g.fillText(r, m, m + size * 0.76 + i * size * 0.92));
  } },
  envelope: { w: 186, h: 124, draw(g, c, data) {
    const W = c.width, H = c.height, flap = H * 0.57;
    fibre(g, W, H, "#ddd0b6");
    for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(70, 48, 24, ${0.03 + Math.random() * 0.05})`; g.lineWidth = 1; const x = Math.random() * W, y = Math.random() * H, a = Math.random() * 7; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * 14, y + Math.sin(a) * 9, x + Math.cos(a) * 30, y + Math.sin(a) * 26); g.stroke(); }
    const fold = (points, dark) => { g.save(); g.shadowColor = "rgba(50, 30, 10, 0.5)"; g.shadowBlur = 16; g.shadowOffsetY = 5; g.fillStyle = dark; g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.restore(); };
    fold([[0, 0], [W * 0.5, H * 0.6], [0, H]], "rgba(226, 214, 190, 0.55)"); fold([[W, 0], [W * 0.5, H * 0.6], [W, H]], "rgba(226, 214, 190, 0.55)");
    fold([[0, H], [W * 0.5, H * 0.47], [W, H]], "#dfd2b8"); fold([[-6, -8], [W / 2, flap], [W + 6, -8]], "#e4d8bf");
    g.fillStyle = INK; g.font = tall(15 * MM, 700); g.textBaseline = "alphabetic"; g.fillText(data.letter, 11 * MM, H - 10 * MM);
    const sw = 21 * MM, sh = 26 * MM, x = W - sw - 7 * MM, y = H - sh - 7 * MM, emblem = document.getElementById("markPath")?.getAttribute("d");
    g.save(); g.translate(x + sw / 2, y + sh / 2); g.rotate(0.05);
    g.fillStyle = "#f4efe4"; g.fillRect(-sw / 2, -sh / 2, sw, sh);
    g.globalCompositeOperation = "source-over"; g.fillStyle = "#dfd2b8";
    for (let i = 0; i <= 10; i++) for (const e of [-1, 1]) { g.beginPath(); g.arc(-sw / 2 + (i / 10) * sw, (e * sh) / 2, 0.75 * MM, 0, 7); g.arc((e * sw) / 2, -sh / 2 + (i / 10) * sh, 0.75 * MM, 0, 7); g.fill(); }
    g.fillStyle = "#17120d"; g.fillRect(-sw / 2 + 1.8 * MM, -sh / 2 + 1.8 * MM, sw - 3.6 * MM, sh - 3.6 * MM);
    if (emblem) { g.save(); g.translate(0, -0.8 * MM); g.scale(0.0082 * sw / 1.75, 0.0082 * sw / 1.75); g.fillStyle = "#f1e9da"; g.fill(new Path2D(emblem), "evenodd"); g.restore(); }
    g.restore();
    g.save(); g.translate(x - 3 * MM, y + 6 * MM); g.rotate(-0.22); g.strokeStyle = g.fillStyle = "rgba(38, 30, 24, 0.62)"; g.lineWidth = 3;
    for (const r of [9.5, 6.6]) { g.beginPath(); g.arc(0, 0, r * MM, 0, 7); g.stroke(); }
    for (let i = -1; i <= 2; i++) { g.beginPath(); g.moveTo(10 * MM, i * 2.6 * MM); for (let k = 1; k < 5; k++) g.quadraticCurveTo((10 + k * 5 - 2.5) * MM, (i * 2.6 + (k % 2 ? 1.5 : -1.5)) * MM, (10 + k * 5) * MM, i * 2.6 * MM); g.stroke(); }
    const place = (window.takeProfile?.place || "").toUpperCase(); g.font = mono(2.1 * MM, 600); g.textAlign = "center";
    [...place].forEach((ch, i) => { g.save(); g.rotate((i - (place.length - 1) / 2) * 0.28); g.fillText(ch, 0, -7.2 * MM); g.restore(); });
    g.font = tall(6 * MM, 700); g.fillText("TAKE", 0, 2.1 * MM); g.restore(); g.textAlign = "left";
  } },
};
const PRINT = { w: 172, h: 104, draw(g, c, data, art) {
  fibre(g, c.width, c.height, "#f6f4ee");
  const m = 5.5 * MM, w = c.width - m * 2, h = c.height - m * 2;
  if (!art) return;
  const k = Math.max(w / art.width, h / art.height), sw = w / k, sh = h / k;
  g.drawImage(art, (art.width - sw) / 2, (art.height - sh) / 2, sw, sh, m, m, w, h);
} };

const SPOT = {
  wide: { sleeve: [-0.575, 0.075, -0.09], photo: [-0.335, 0.2, 0.13], note: [-0.35, 0.01, -0.12], now: [-0.135, 0.078, -0.03], uses: [0.112, 0.045, 0.05], print0: [0.36, -0.005, 0.16], print1: [0.44, 0.12, -0.09], print2: [0.335, 0.225, 0.05], envelope: [0.585, 0.235, -0.24], mark: [0.04, 0.205, 2.75] },
  tall: { sleeve: [-0.1, 0.07, -0.1], photo: [-0.2, 0.45, 0.12], note: [0.135, 0.06, -0.12], now: [0.09, 0.42, -0.045], uses: [0.29, 0.39, 0.09], print0: [0.06, 0.67, 0.1], print1: [0.18, 0.76, -0.13], print2: [0.02, 0.83, 0.07], envelope: [0.02, 1.05, -0.09], mark: [-0.105, 0.31, 2.75] },
};

export function createDesk({ renderer, coarse, lite, calm, blank, markGeometry, prepare }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 40);
  const post = { bloom: 0.22, k: 0.03, ca: 0.3, vig: 0.75, grain: 0.028, fade: 0 };

  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.BoxGeometry(12, 8, 12), new THREE.MeshBasicMaterial({ color: 0x0b0908, side: THREE.BackSide })));
  lightCard(env, 1.3, 1.3, [-3.4, 3.2, -1], 9, [1, 0.76, 0.5]);
  lightCard(env, 5, 2.2, [0, 1.6, -5], 2.6, [0.72, 0.84, 1]);
  lightCard(env, 0.4, 7, [5.4, 1, 3], 1.6, [1, 0.86, 0.7]);
  const envMap = bakeEnv(renderer, env);
  scene.environment = envMap;
  scene.environmentIntensity = 0.4;

  const wood = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0 });
  wood.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = (modelMatrix*vec4(position, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt;\n${NOISE}`)
      .replace("#include <color_fragment>", `
        float board = floor((vAt.z + 3.0)/0.235), off = hash21(vec2(board, 4.0))*40.0;
        float along = vAt.x + off, across = vAt.z + vAt.y;
        float bow = (fbm(vec2(along*1.3, across*4.0 + off)) - 0.5)*0.16 + (vnoise(vec2(along*5.0, across*12.0)) - 0.5)*0.012;
        float rings = (across + bow)*46.0, year = fract(rings);
        float late = smoothstep(0.0, 0.72, year)*smoothstep(1.0, 0.9, year);
        float fibre = vnoise(vec2(along*9.0, (across + bow*0.7)*620.0)), fleck = vnoise(vec2(along*60.0, across*900.0));
        float pore = smoothstep(0.7, 0.86, vnoise(vec2(along*34.0, (across + bow*0.5)*1150.0)));
        float wide = clamp(length(fwidth(vAt.xz))*420.0 - 0.35, 0.0, 1.0);
        vec3 base = mix(vec3(0.155, 0.083, 0.041), vec3(0.06, 0.029, 0.014), late*0.62 + 0.2*fbm(vec2(along*2.0, across*9.0)));
        base *= 0.84 + 0.22*mix(fibre, 0.5, wide) + 0.1*mix(fleck, 0.5, wide);
        base *= (0.78 + 0.44*hash21(vec2(board, 9.0)))*(1.0 - 0.5*mix(pore, 0.12, wide));
        float gap = abs(fract((vAt.z + 3.0)/0.235) - 0.5);
        diffuseColor.rgb = base*(1.0 - 0.8*smoothstep(0.4955, 0.4985, gap));`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness + 0.2*pore + 0.08*late;");
  };
  const table = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.05, 2.12), wood);
  table.position.set(0, -0.025, 0.24);
  table.receiveShadow = true;
  scene.add(table);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), new THREE.MeshStandardMaterial({ color: 0x3b332c, roughness: 0.95 }));
  wall.position.set(0, 1.5, -1.15);
  wall.receiveShadow = true;
  scene.add(wall);

  const metal = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.36, metalness: 0.75 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 1, envMapIntensity: 2.6 });
  const solid = (geometry, material, x, y, z, target = scene) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; target.add(m); return m; };
  const rod = (a, b, r, target) => { const d = b.clone().sub(a), m = solid(new THREE.CylinderGeometry(r, r, d.length(), 14), metal, 0, 0, 0, target); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize()); return m; };

  const lampAt = V3(-1.04, 0.7, -0.12), lampTo = V3(-0.02, 0, 0.1);
  const lampRig = new THREE.Group();
  scene.add(lampRig);
  solid(new THREE.CylinderGeometry(0.085, 0.09, 0.022, 40), metal, -1.3, 0.011, -0.42, lampRig);
  rod(V3(-1.3, 0.02, -0.42), V3(-1.42, 0.5, -0.4), 0.007, lampRig);
  rod(V3(-1.42, 0.5, -0.4), V3(-1.08, 0.78, -0.14), 0.007, lampRig);
  const head = solid(new THREE.CylinderGeometry(0.028, 0.092, 0.13, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0xff4a12, roughness: 0.42, side: THREE.DoubleSide }), 0, 0, 0, lampRig);
  head.position.copy(lampAt); head.quaternion.setFromUnitVectors(V3(0, -1, 0), lampTo.clone().sub(lampAt).normalize());
  head.castShadow = false;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.026, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6.2, 3.4) }));
  bulb.position.copy(lampAt).addScaledVector(lampTo.clone().sub(lampAt).normalize(), 0.02);
  lampRig.add(bulb);
  const lamp = new THREE.SpotLight(0xffd3a0, LAMP, 6, 1.12, 0.9, 1.2);
  lamp.position.copy(lampAt); lamp.target.position.copy(lampTo);
  lamp.castShadow = true;
  lamp.shadow.mapSize.setScalar(2048);
  lamp.shadow.camera.near = 0.08; lamp.shadow.camera.far = 3.2;
  lamp.shadow.bias = -0.0004; lamp.shadow.normalBias = 0.002; lamp.shadow.radius = 3;
  lamp.shadow.autoUpdate = false; lamp.shadow.needsUpdate = true;
  const glare = new THREE.PointLight(0xe9f0f6, 0.5, 3, 1.6);
  glare.position.set(0, 0.42, -0.34);
  const over = new THREE.DirectionalLight(0xffe3c2, 0.42);
  over.position.set(0.6, 2, 1);
  // i need this strip behind the monitor, without it the screen has no edge against the wall
  const strip = new THREE.PointLight(0xff5a1f, 0.55, 2.2, 1.6);
  strip.position.set(0, SCREEN.y + 0.02, SCREEN.z - 0.24);
  scene.add(lamp, lamp.target, glare, over, strip);

  const screenRig = new THREE.Group();
  scene.add(screenRig);
  screenRig.position.set(0, SCREEN.y, SCREEN.z);
  solid(rbox(SCREEN.w + 0.008, SCREEN.h + 0.008, 0.014, 0.004), metal, 0, 0, -0.0085, screenRig);
  solid(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 20), metal, 0, -0.32, -0.06, screenRig);
  solid(rbox(0.3, 0.012, 0.2, 0.005), metal, 0, -0.464, -0.03, screenRig);
  let rows = (window.takeProfile?.links || []).map((l) => ({ ...l }));
  const term = canvasTexture(1024, 523, (g, c, typed = "") => drawTerminal(g, c, rows, -1, typed));
  const resolution = new THREE.Vector2(1, 1);
  const lights = ["key", "rim", "car"].map((name) => {
    const uniform = { value: blank };
    new THREE.TextureLoader().load(asset(`triptych/${name}.webp`), (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; uniform.value = t; });
    return uniform;
  });
  const display = (frame) => new THREE.ShaderMaterial({
    uniforms: { tKey: lights[0], tRim: lights[1], tCar: lights[2], uLit: { value: V3() }, uFrame: { value: new THREE.Vector2(...FRAMES[frame]) }, tTerm: { value: term }, tPortal: { value: null }, uTerm: { value: 0 }, uMix: { value: 0 }, uRes: { value: resolution } },
    vertexShader: "varying vec2 vUv; varying vec3 vN, vView; void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position, 1.0); vN = normalize(mat3(modelMatrix)*normal); vView = cameraPosition - w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }",
    fragmentShader: `
      uniform sampler2D tKey, tRim, tCar, tTerm, tPortal; uniform vec3 uLit; uniform vec2 uFrame, uRes; uniform float uTerm, uMix; varying vec2 vUv; varying vec3 vN, vView;
      void main(){
        if (uMix > 0.5) { gl_FragColor = vec4(texture2D(tPortal, gl_FragCoord.xy/uRes).rgb, 1.0); return; }
        vec2 q = vec2(uFrame.x + vUv.x*uFrame.y, vUv.y);
        vec3 col = (texture2D(tKey, q).rgb*2.0*uLit.x + texture2D(tRim, q).rgb*4.0*uLit.y + texture2D(tCar, q).rgb*6.0*uLit.z)*0.9;
        col = mix(col, texture2D(tTerm, vUv).rgb*1.3, uTerm);
        float glass = pow(1.0 - max(dot(normalize(vN), normalize(vView)), 0.0), 4.0);
        gl_FragColor = vec4(col + vec3(0.0035, 0.0038, 0.0042) + vec3(0.05)*glass, 1.0);
      }`,
  });
  const panels = [0, 1, 2].map((i) => {
    const side = i - 1, w = side ? WING.w : SCREEN.w, rig = new THREE.Group();
    if (side) {
      rig.rotation.y = -side * WING.yaw;
      rig.position.set(side * (SCREEN.w / 2 + WING.gap + Math.cos(WING.yaw) * WING.w / 2), 0, Math.sin(WING.yaw) * WING.w / 2);
      solid(rbox(w + 0.008, SCREEN.h + 0.008, 0.014, 0.004), metal, 0, 0, -0.0085, rig);
    }
    rig.add(new THREE.Mesh(new THREE.PlaneGeometry(w, SCREEN.h), display(i)));
    screenRig.add(rig);
    return rig.children.at(-1);
  });
  rod(V3(-0.62, -0.06, 0.0), V3(0, -0.06, -0.07), 0.009, screenRig); rod(V3(0.62, -0.06, 0.0), V3(0, -0.06, -0.07), 0.009, screenRig);
  const screen = panels[1], screenMat = screen.material;
  // the presentation starts dark: the lamps of the car first, then the edge light, then the room
  function light(at, term_, t, pointer) {
    panels.forEach((panel, i) => {
      const u = panel.material.uniforms, k = at - [0, 0.12, 0.06][i], lamps = band(k, 0.06, 0.12) * (k < 0.2 && !calm ? 0.55 + 0.45 * Math.sign(Math.sin(k * 260)) : 1), sway = calm ? 0 : pointer.x * 0.35 + Math.sin(t * 0.22 + i * 0.5) * 0.14;
      const dim = 1 - (i === 1 ? band(term_, 0, 0.5) : term_ * 0.7);
      u.uLit.value.set(ease(band(k, 0.42, 0.88)) * (0.86 - sway) * dim, ease(band(k, 0.22, 0.55)) * (0.92 + sway) * dim, lamps * dim);
      if (i === 1) u.uTerm.value = band(term_, 0.55, 1);
    });
    glare.intensity = 0.15 + 1.1 * ease(band(at, 0.3, 0.9)) * (1 - term_ * 0.4);
  }

  solid(rbox(0.86, 0.004, 0.2, 0.002), new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.86 }), 0.06, 0.002, -0.215);
  const board = solid(rbox(0.36, 0.022, 0.125, 0.006), new THREE.MeshStandardMaterial({ color: 0xd6d2c8, roughness: 0.55 }), 0.02, 0.016, -0.215);
  const caps = new THREE.InstancedMesh(rbox(0.0165, 0.009, 0.0165, 0.0025, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), 18 * 6);
  const m4 = new THREE.Matrix4(), tone = new THREE.Color();
  for (let r = 0, i = 0; r < 6; r++) for (let c = 0; c < 18; c++, i++) {
    caps.setMatrixAt(i, m4.makeTranslation(-0.1615 + c * 0.019, 0.0145, -0.0475 + r * 0.019));
    caps.setColorAt(i, tone.set(r === 0 && c === 0 ? 0xff4a12 : c > 14 || r === 0 || c === 0 ? 0x8f8b82 : 0xeeeae0));
  }
  caps.castShadow = caps.receiveShadow = true;
  board.add(caps);
  const mouse = solid(new THREE.SphereGeometry(0.034, 30, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x19191b, roughness: 0.4 }), 0.33, 0.004, -0.205);
  mouse.scale.set(0.92, 0.95, 1.6);

  const things = createThings({ scene, calm, lamp, prepare, camera, wallZ: -1.15 });
  {
    const pts = [V3(-0.17, 0.016, 0), V3(-0.2, 0.006, -0.05)];
    for (let i = 0; i <= 150; i++) { const a = (i / 150) * Math.PI * 2 * 13; pts.push(V3(-0.205 + 0.0085 * Math.cos(a) - i * 0.00015, 0.0105 + 0.0085 * Math.sin(a), -0.07 - i * 0.00062)); }
    pts.push(V3(-0.225, 0.004, -0.19), V3(-0.14, 0.003, -0.26), V3(-0.02, 0.003, -0.33));
    const cord = solid(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 900, 0.0021, 7), new THREE.MeshStandardMaterial({ color: 0x151516, roughness: 0.6 }), 0.02, 0, -0.215);
    cord.castShadow = true;
  }

  const papers = {};
  let pile = 0;
  function paper(name, w, h, material, thick = 0.0012) {
    const group = new THREE.Group();
    const g = new THREE.PlaneGeometry(w, h, 14, 14);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, curl = thick > 0.002 ? 0 : 0.0018;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) / w, z = p.getZ(i) / h; p.setY(i, curl * (Math.pow(Math.abs(x + z), 4) * 1.6 + 0.3 * Math.pow(Math.abs(x * 2), 6))); }
    g.computeVertexNormals();
    const sheet = new THREE.Mesh(g, material);
    sheet.position.y = thick;
    sheet.castShadow = sheet.receiveShadow = true;
    group.add(sheet);
    scene.add(group);
    papers[name] = { name, group, sheet, w, h, order: ++pile, at: V3(), yaw: 0, lift: 0, held: 0, dx: 0, dz: 0, top: 0, thick: thick + curl * 1.9 };
    return papers[name];
  }
  const inked = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.86, side: THREE.DoubleSide, ...extra });
  // the record still needs a sleeve when the music api does not answer
  const plainSleeve = canvasTexture(880, 880, (g, c) => {
    const emblem = document.getElementById("markPath")?.getAttribute("d");
    fibre(g, c.width, c.height, "#d8d0c0");
    if (!emblem) return;
    g.translate(440, 440); g.rotate(-0.12); g.scale(5.2, 5.2); g.fillStyle = "#15120f"; g.fill(new Path2D(emblem), "evenodd"); g.setTransform(1, 0, 0, 1, 0, 0);
  });
  const sleeveMat = new THREE.MeshStandardMaterial({ map: plainSleeve, roughness: 0.42 });
  const sleeve = paper("sleeve", 0.315, 0.315, sleeveMat, 0.0052);
  solid(new THREE.BoxGeometry(0.315, 0.005, 0.315), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 }), 0, 0.0026, 0, sleeve.group);
  const groove = canvasTexture(1024, 1024, (g) => {
    g.fillStyle = "#070708"; g.fillRect(0, 0, 1024, 1024);
    for (let r = 176; r < 506; r += 1.5) { const song = Math.abs(Math.sin(r * 0.031 + 0.6)) < 0.045; g.strokeStyle = song ? "rgba(0, 0, 0, 0.9)" : `rgba(255, 255, 255, ${0.035 + 0.075 * Math.abs(Math.sin(r * 0.37) * Math.sin(r * 0.051))})`; g.lineWidth = song ? 2 : 1; g.beginPath(); g.arc(512, 512, r, 0, 7); g.stroke(); }
    // light combs a record into two bright fans, that is what tells vinyl from a black circle
    for (const [a, wide, k] of [[-0.75, 0.34, 0.5], [2.39, 0.4, 0.42], [0.55, 0.16, 0.18], [3.7, 0.16, 0.16]]) for (let i = -24; i <= 24; i++) { const f = i / 24; g.fillStyle = `rgba(214, 222, 232, ${(k * Math.pow(1 - f * f, 2)) / 22})`; g.beginPath(); g.moveTo(512, 512); g.arc(512, 512, 504, a + f * wide - 0.09, a + f * wide + 0.09); g.fill(); }
    g.fillStyle = "#070708"; g.beginPath(); g.arc(512, 512, 176, 0, 7); g.fill();
  });
  const disc = solid(new THREE.CylinderGeometry(0.15, 0.15, 0.0022, 96), [metal, new THREE.MeshStandardMaterial({ map: groove, roughness: 0.34, metalness: 0.1 }), metal], 0, 0.0028, -0.004, sleeve.group);
  const labelMat = new THREE.MeshStandardMaterial({ map: plainSleeve, roughness: 0.6 }), label = new THREE.Mesh(new THREE.CircleGeometry(0.05, 64), labelMat);
  label.rotation.x = -Math.PI / 2; label.rotation.z = 0.5; label.position.y = 0.00135; label.receiveShadow = true;
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.0036, 24), new THREE.MeshBasicMaterial({ color: 0x050303 })); hole.rotation.x = -Math.PI / 2; hole.position.y = 0.0016;
  disc.add(label, hole);

  const drawn = {};
  for (const [name, spec] of Object.entries(SHEETS)) {
    drawn[name] = canvasTexture(spec.w * MM, spec.h * MM, (g, c, data, art) => data && spec.draw(g, c, data, art || {}));
    paper(name, spec.w / 1000, spec.h / 1000, inked(drawn[name], spec.torn ? { alphaTest: 0.5 } : {}));
  }
  const prints = [0, 1, 2].map((i) => {
    const map = canvasTexture(PRINT.w * MM, PRINT.h * MM, (g, c, data, art) => PRINT.draw(g, c, data, art));
    paper(`print${i}`, PRINT.w / 1000, PRINT.h / 1000, inked(map, { roughness: 0.34 }));
    return map;
  });
  const wax = new THREE.MeshStandardMaterial({ color: 0x8e1d08, roughness: 0.34, envMapIntensity: 1.6 }), puddle = new THREE.CylinderGeometry(0.0132, 0.0148, 0.0036, 48, 1);
  { const p = puddle.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.055 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 7); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } puddle.computeVertexNormals(); }
  solid(puddle, wax, 0, 0.003, 0.008, papers.envelope.group);
  if (markGeometry) { const press = solid(markGeometry, wax, 0, 0.0048, 0.008, papers.envelope.group); press.scale.set(0.0098, 0.0098, 0.007); press.rotation.x = -Math.PI / 2; }
  if (markGeometry) {
    const pin = paper("mark", 0.03, 0.03, chrome, 0.0002), body = new THREE.Group();
    const face = solid(markGeometry, chrome, 0, 0, 0, body);
    face.scale.setScalar(PIN.size);
    const post_ = solid(new THREE.CylinderGeometry(0.0007, 0.0007, 0.004, 14), metal, PIN.x, PIN.z, -0.0029, body), clutch = solid(new THREE.CylinderGeometry(0.0046, 0.0046, 0.0021, 40), new THREE.MeshStandardMaterial({ color: 0xc9a05a, roughness: 0.26, metalness: 1 }), PIN.x, PIN.z, -0.0043, body);
    post_.rotation.x = clutch.rotation.x = Math.PI / 2;
    body.matrixAutoUpdate = false; body.matrix.set(...REST);
    // the shadow map is too coarse for something this small, its shadow is baked with the lamp where it really is
    body.traverse((o) => { o.castShadow = false; });
    pin.group.add(body, things.stain("pin-shadow.webp", 0.1));
  }

  let revision = 0;
  async function setDesk(data) {
    const id = ++revision;
    for (const name of ["now", "uses", "note", "envelope", "photo"]) { drawn[name].userData.redraw(data); await new Promise(requestAnimationFrame); if (id !== revision) return; }
    things.setData(data);
    papers.note.group.visible = Boolean(data.custom);
    papers.photo.group.visible = Boolean(data.avatar);
    papers.envelope.group.visible = Boolean(data.letter);
    lamp.shadow.needsUpdate = true;
    const [avatar, decor, ...shots] = await Promise.all([image(data.avatar), image(data.decor), ...data.captures.slice(0, 3).map(image)]);
    if (id !== revision) return;
    drawn.photo.userData.redraw(data, { avatar, decor });
    prints.forEach((map, i) => map.userData.redraw(data, shots[i]));
  }
  function setCover(texture) {
    sleeveMat.map = texture || plainSleeve;
    sleeveMat.needsUpdate = true;
    labelMat.map = sleeveMat.map; labelMat.needsUpdate = true;
  }

  let narrow = false, path = null;
  const spotOf = (name) => SPOT[narrow ? "tall" : "wide"][name];
  function lay(force) {
    for (const p of Object.values(papers)) {
      const [x, z, yaw] = spotOf(p.name);
      if (force) p.dx = p.dz = 0;
      p.at.set(x + p.dx, 0, z + p.dz); p.yaw = yaw;
    }
    things.lay(narrow, SCREEN);
    lamp.shadow.needsUpdate = true;
  }
  const inFront = (d, dy = 0, side = 0) => V3(side, SCREEN.y + dy, SCREEN.z + d);
  const SEAT = () => (narrow ? { d: 3.15, side: 0, rise: 0.86, dip: 0.3, fov: 50 } : { d: 1.9, side: 0.14, rise: 0.38, dip: 0.015, fov: 43.5 });
  const seatPose = () => { const s = SEAT(); return { pos: inFront(s.d, s.rise, s.side), look: V3(s.side * 0.12, SCREEN.y - s.dip, SCREEN.z), fov: s.fov }; };
  function plot() {
    const [sx, sz] = spotOf("sleeve"), t = Math.tan(THREE.MathUtils.degToRad(19));
    const fill = Math.min(0.315 / (2 * t * camera.aspect), 0.315 / (2 * t)) * 0.98;
    const down = (p, x, z, h, tilt, fov, extra) => ({ p, pos: V3(x, h, z + tilt), look: V3(x, 0, z), fov, ...extra });
    const seat = seatPose();
    path = new Path(narrow
      ? [down(0, sx, sz, fill, 0.012, 38), down(0.05, sx, sz, fill * 1.06, 0.014, 38), down(0.16, -0.17, 0.13, 1.12, 0.2, 42), down(0.29, 0.085, 0.415, 0.7, 0.13, 42, { curve: true }), down(0.37, 0.085, 0.42, 0.67, 0.13, 42), down(0.49, -0.17, 0.66, 0.84, 0.17, 42), down(0.6, 0.09, 0.79, 0.88, 0.18, 42), down(0.7, 0.02, 1.0, 0.86, 0.17, 42), { p: 0.94, ...seat }, { p: 1, ...seat }]
      : [down(0, sx, sz, fill, 0.012, 38), down(0.05, sx, sz, fill * 1.08, 0.014, 38), down(0.19, 0.01, 0.06, 1.34, 0.27, 38), down(0.26, 0, 0.06, 1.3, 0.27, 38), down(0.4, -0.16, 0.082, 0.56, 0.11, 38), down(0.5, -0.1, 0.085, 0.53, 0.11, 38), down(0.62, 0.34, 0.13, 0.56, 0.15, 38, { curve: true }), down(0.7, 0.42, 0.13, 0.56, 0.16, 38), { p: 0.94, ...seat }, { p: 1, ...seat }]);
  }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), flat = new THREE.Plane(V3(0, 1, 0), 0), hit = V3();
  let hand = null;
  const point = (x, y) => ray.setFromCamera(ndc.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera);
  function pick(x, y) {
    if (phase.seg !== "desk" || camera.position.y > 2 || phase.p > 0.84 || phase.p < 0.08) return null;
    point(x, y);
    const list = Object.values(papers).filter((p) => p.group.visible);
    const found = ray.intersectObjects(list.map((p) => p.group), true)[0];
    if (!found) return null;
    return list.find((p) => { let o = found.object; while (o) { if (o === p.group) return true; o = o.parent; } return false; });
  }
  function grab(x, y) {
    if (coarse) return false;
    const p = pick(x, y);
    if (!p || !ray.ray.intersectPlane(flat, hit)) return false;
    hand = { p, x: p.at.x - hit.x, z: p.at.z - hit.z };
    p.order = ++pile; p.held = 1;
    cue("paper");
    return true;
  }
  function drag(x, y) {
    if (!hand) return;
    point(x, y);
    if (!ray.ray.intersectPlane(flat, hit)) return;
    const [bx, bz] = spotOf(hand.p.name);
    hand.p.at.x = clamp(hit.x + hand.x, -1.2, 1.2); hand.p.at.z = clamp(hit.z + hand.z, 0, 1.1);
    hand.p.dx = hand.p.at.x - bx; hand.p.dz = hand.p.at.z - bz;
  }
  function drop() { if (hand) { hand.p.held = 0; hand = null; cue("paper"); } }
  function click(x, y) {
    if (phase.inside || (phase.seg === "links" && phase.p > 0.1)) return;
    if (things.click(x, y)) return;
    const p = pick(x, y);
    const to = { envelope: "#letterOpen", now: '.room-fallback a[href="/now"]', uses: '.room-fallback a[href="/uses"]', photo: "#links a" }[p?.name];
    if (to) document.querySelector(to)?.click();
  }

  const inner = createLinks({ lite, calm });
  inner.setRows(rows);
  function setRows(next) { rows = next; term.userData.redraw(typed); inner.setRows(next); }
  screen.updateWorldMatrix(true, false);
  const toInner = new THREE.Matrix4().makeScale(INNER * (0.88 / SCREEN.w), INNER * (0.88 / SCREEN.w), INNER * (0.88 / SCREEN.w)).multiply(screen.matrixWorld.clone().invert());
  const sigma = INNER * (0.88 / SCREEN.w);
  const Q = { type0: 0.06, type1: 0.18, portal: 0.2, open0: 0.22, cross: 0.52, arrive: 0.87 }, CLOSE = 0.12;
  const sm = (v) => ease(clamp(v));
  function mirror() {
    const c = inner.camera;
    c.position.copy(camera.position).applyMatrix4(toInner);
    c.quaternion.copy(camera.quaternion);
    c.fov = camera.fov; c.near = camera.near * sigma; c.far = camera.far * sigma;
    c.updateProjectionMatrix(); c.updateMatrixWorld(true);
  }
  let typed = "", lastQ = -1, view = { scene, camera };
  const phase = { seg: "desk", p: 0, inside: false, here: 0 };
  function type(text, audible) {
    if (text === typed) return;
    if (audible && text.length > typed.length) cue("key");
    typed = text;
    term.userData.redraw(text);
    inner.setTyped(text);
  }
  function dive(q, t, dt, pointer) {
    const forward = lastQ >= 0 && q > lastQ && q - lastQ < 0.08;
    if (forward) { if (lastQ < Q.portal && q >= Q.portal) cue("screen"); if (lastQ < Q.cross && q >= Q.cross) cue("through"); }
    lastQ = q;
    const seat = SEAT(), pose = seatPose(), fin = inner.final;
    type(CMD.slice(0, Math.floor(clamp((q - Q.type0) / (Q.type1 - Q.type0)) * CMD.length + 1e-4)), forward);
    const reveal = clamp((q - Q.open0) / (0.62 - Q.open0)), space = clamp((q - Q.open0 - 0.02) / 0.14);
    let inside = false, here = 0;
    if (calm) {
      inside = q >= 0.45;
      Object.assign(post, { fade: sm(1 - Math.abs(q - 0.45) / 0.13), bloom: inside ? 0.5 : 0.22, k: inside ? 0 : 0.03, ca: inside ? 0.12 : 0.3, vig: 0.75 });
      if (inside) { const c = inner.camera; c.position.copy(fin.pos); c.fov = fin.fov; c.near = 0.3; c.far = 600; c.updateProjectionMatrix(); c.lookAt(fin.look); here = 1; }
      else aim(camera, pose, pointer);
      inner.pose({ reveal: inside ? 1 : 0, space: inside ? 1 : 0, here, t, dt, pointer });
    } else if (q < Q.cross) {
      const u = clamp((q - Q.type0) / (Q.cross - Q.type0)), d = seat.d - (seat.d - CLOSE) * Math.pow(u, 1.5);
      const off = seat.side * Math.pow(1 - sm(u * 1.15), 1.4);
      aim(camera, { pos: inFront(d, seat.rise * (1 - sm(u)), off), look: V3(off * 0.12, SCREEN.y - seat.dip * (1 - sm(u * 1.5)), SCREEN.z), fov: seat.fov }, pointer);
      mirror();
      inner.pose({ reveal, space, here: 0, t, dt, pointer });
      Object.assign(post, { bloom: 0.26, k: 0.03 * sm((d - 0.15) / 0.6), ca: 0.3 + 0.9 * Math.exp(-Math.pow((d - 0.25) / 0.14, 2)), fade: 0, vig: 0.75 });
    } else {
      inside = true;
      const v = clamp((q - Q.cross) / (Q.arrive - Q.cross)), from = inFront(CLOSE).applyMatrix4(toInner), c = inner.camera;
      c.position.set(mix(from.x, fin.pos.x, ease(v)) + pointer.x * 0.25 * ease(v), mix(from.y, fin.pos.y, sm(v * 1.3)) - pointer.y * 0.12 * ease(v), mix(from.z, fin.pos.z, 1 - Math.pow(1 - v, 2.4)));
      c.fov = mix(seat.fov, fin.fov, ease(v)) + 11 * Math.sin(Math.PI * clamp(v * 2.4)) * (1 - clamp(v * 2.4)) * 1.6;
      c.near = 0.3; c.far = 600; c.updateProjectionMatrix();
      c.up.set(Math.sin(v * Math.PI) * 0.04, 1, 0).normalize();
      c.lookAt(from.clone().add(V3(0, 0, -45)).lerp(fin.look, sm(v * 1.4)));
      c.up.set(0, 1, 0);
      here = v;
      inner.pose({ reveal, space, here, t, dt, pointer });
      Object.assign(post, { bloom: mix(0.26, 0.55, ease(v)), k: 0, ca: mix(1, 0.12, sm(v * 2)), fade: 0, vig: 0.9 });
    }
    screenMat.uniforms.uMix.value = q >= Q.portal ? 1 : 0;
    light(1, calm ? 1 : sm(band(q, 0.01, 0.05)), t, pointer);
    view = inside ? inner : { scene, camera };
    Object.assign(phase, { seg: "links", p: q, inside, here });
    if (inside || q < Q.portal) return;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(inner.rt);
    renderer.clear();
    renderer.render(inner.scene, inner.camera);
    renderer.setRenderTarget(prev);
    screenMat.uniforms.tPortal.value = inner.rt.texture;
  }

  const nav = document.getElementById("diveLinks");
  let placed = "";
  function placeLinks() {
    html.classList.toggle("links-ready", phase.inside && phase.here > 0.97);
    if (!nav) return;
    if (!phase.inside || phase.here < 0.6) { if (placed) { placed = ""; nav.classList.remove("placed"); } return; }
    const boxes = inner.rects(innerWidth, innerHeight), key = boxes.map((b) => `${b.x | 0},${b.y | 0},${b.w | 0},${b.h | 0}`).join(";");
    if (key === placed) return;
    placed = key;
    nav.querySelectorAll("a").forEach((a, i) => {
      const b = boxes[i];
      if (!b) return;
      a.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px)`;
      a.style.width = `${b.w.toFixed(1)}px`; a.style.height = `${b.h.toFixed(1)}px`;
    });
    nav.classList.add("placed");
  }
  if (nav) {
    const index = (e) => { const a = e.target.closest("a"); return a ? [...nav.querySelectorAll("a")].indexOf(a) : -1; };
    let row = -1;
    nav.addEventListener("pointerover", (e) => { const i = index(e); if (i >= 0 && i !== row) cue("tick"); row = i; inner.setHover(i); });
    nav.addEventListener("pointerleave", () => { row = -1; inner.setHover(-1); });
    nav.addEventListener("focusin", (e) => inner.setHover(index(e)));
    nav.addEventListener("focusout", () => inner.setHover(-1));
  }

  function update(seg, p, t, dt, pointer) {
    if (!path) return;
    if (seg === "links") dive(p, t, dt, pointer);
    else {
      const q = Math.max(0, p);
      lastQ = -1;
      type("", false);
      aim(camera, path.at(q), pointer, 0.045 * hump3(q));
      screenMat.uniforms.uMix.value = 0;
      light(calm ? 1 : band(q, 0.66, 0.95), 0, t, pointer);
      view = { scene, camera };
      Object.assign(phase, { seg, p, inside: false, here: 0 });
      Object.assign(post, { bloom: 0.22, k: 0.03 * band(q, 0.04, 0.16), ca: 0.3 * band(q, 0.04, 0.16), vig: 0.75, fade: 0 });
      const drop_ = ease2(band(q, 0.03, 0.17));
      sleeve.yaw = spotOf("sleeve")[2] * drop_;
      disc.position.x = -0.196 * drop_; disc.rotation.y = drop_ * 2.2;
      lamp.intensity = LAMP * mix(0.7, 1, drop_);
      over.intensity = mix(1.9, 0.34, drop_);
    }
    placeLinks();
    if (phase.inside) return;
    things.update(t, dt, glare.intensity, camera.position.z > 0.55 || phase.p > 0.7);
    let moved = false;
    const order = Object.values(papers).sort((a, b) => a.order - b.order), under = [...things.solids];
    order.forEach((item) => {
      const y = rest(item, under);
      item.top = y + item.thick; under.push(item);
      item.lift += ((item.held ? 0.03 : 0) - item.lift) * Math.min(1, dt * 14);
      const g = item.group;
      if (Math.abs(g.position.x - item.at.x) + Math.abs(g.position.z - item.at.z) + Math.abs(g.position.y - y - item.lift) + Math.abs(g.rotation.y - item.yaw) > 1e-5) moved = true;
      g.position.set(item.at.x, y + item.lift, item.at.z);
      g.rotation.y = item.yaw;
    });
    if (moved) lamp.shadow.needsUpdate = true;
  }
  // everything rests on what is really under it, so no sheet can cut through another, wherever it is dropped
  function rest(item, under) {
    let y = 0;
    for (const o of under) if (o.group.visible && covers(item, o)) y = Math.max(y, o.top);
    return y;
  }
  function covers(a, b) {
    const dx = b.at.x - a.at.x, dz = b.at.z - a.at.z;
    for (const yaw of [a.yaw, b.yaw]) for (const turn of [0, Math.PI / 2]) {
      const x = Math.cos(yaw + turn), z = -Math.sin(yaw + turn);
      const reach = (o) => (o.w * Math.abs(Math.cos(o.yaw) * x - Math.sin(o.yaw) * z) + o.h * Math.abs(Math.sin(o.yaw) * x + Math.cos(o.yaw) * z)) / 2;
      if (Math.abs(dx * x + dz * z) > reach(a) + reach(b)) return false;
    }
    return true;
  }
  const hump3 = (q) => band(q, 0.1, 0.2) * (1 - band(q, 0.9, 0.95));
  function resize(w, h, dpr) {
    const was = narrow;
    narrow = w / h < 0.9;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    resolution.set(Math.round(w * dpr), Math.round(h * dpr));
    inner.resize(w, h, dpr);
    lay(was !== narrow || !path);
    plot();
  }
  return { scene, camera, post, update, resize, setRows, setDesk, setCover, grab, drag, drop, click, hover: (x, y) => Boolean(pick(x, y)) || (phase.seg === "desk" && Boolean(things.find(x, y))), view: () => view, views: () => [{ scene, camera }, inner], ready: true };
}
