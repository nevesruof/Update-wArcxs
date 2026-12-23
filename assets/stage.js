import * as THREE from "./vendor/three-r170.js?v=28";
import { band, canvasTexture, clamp, follow, FONT, lift, mono, share, spend, tall, text, useRenderer, V3, view } from "./kit.js?v=28";
import { createHall } from "./hall.js?v=28";

const html = document.documentElement;
const canvas = document.getElementById("stage");
const coarse = matchMedia("(pointer: coarse)").matches;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  if (!renderer.getContext()) throw new Error("no gl");
} catch (error) {
  html.classList.add("stage-off");
  throw error;
}
const software = /swiftshader|llvmpipe|software/i.test((() => {
  const gl = renderer.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "";
})());
const lite = coarse || (software && !/[?&]full\b/.test(location.search));
const PIXELS = coarse ? 2e6 : 3.3e6;
let scale = 1;
const density = () => (software ? 1 : Math.min(devicePixelRatio || 1, coarse ? 2.5 : 1.75, Math.sqrt(PIXELS / (view.w * view.h))) * scale);
let DPR = 0;
renderer.setClearColor(0x000000, 1);
useRenderer(renderer);
// lo que dibuje a mano ya no esta en memoria cuando el contexto vuelve, recargar es lo unico limpio que encontre
renderer.domElement.addEventListener("webglcontextrestored", () => location.reload());
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.debug.checkShaderErrors = false;

const blank = new THREE.DataTexture(new Uint8Array([14, 16, 20, 255]), 1, 1);
blank.needsUpdate = true;

const loader = new THREE.TextureLoader();
loader.setCrossOrigin("anonymous");
const weight = ({ image }) => (image?.width ? image.width * image.height * 4 : 0);
const pictures = new Map();
function picture(url) {
  if (!url) return Promise.resolve(null);
  let entry = pictures.get(url);
  if (!entry) {
    entry = { refs: 0 };
    entry.job = loader.loadAsync(url).then(async (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      await t.image.decode?.().catch(() => {});
      await share(weight(t));
      if (pictures.get(url) !== entry) return t;
      renderer.initTexture(t);
      t.userData.lift = lift(t);
      return t;
    }).catch(() => null);
    pictures.set(url, entry);
  }
  entry.refs++;
  return entry.job;
}
function release(list) {
  for (const { image, texture } of list) {
    const entry = pictures.get(image);
    if (entry && --entry.refs === 0) pictures.delete(image);
    if (texture && (!entry?.refs || texture.isCanvasTexture)) texture.dispose();
  }
}
const sleeve = (title, artist) => canvasTexture(1024, 1024, (g) => {
  g.fillStyle = "#0b0c0d"; g.fillRect(0, 0, 1024, 1024);
  g.fillStyle = "#e9e6df"; g.textBaseline = "top";
  const words = String(title || "").split(/\s+/);
  g.font = tall(300);
  const size = Math.min(300, (300 * 900) / Math.max(...words.map((w) => g.measureText(w).width), 1), 860 / Math.max(1, words.length));
  g.font = tall(size);
  words.forEach((w, i) => g.fillText(w, 60, 50 + i * size * 0.92));
  g.font = mono(26); g.fillStyle = "#ff5a1f";
  g.fillText(String(artist || "").slice(0, 48), 62, 940);
});

class Director extends THREE.Pass {
  constructor() {
    super();
    this.a = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: lite ? (coarse ? 2 : 0) : 4 });
    this.b = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.copy = new THREE.FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tA: { value: this.a.texture } }, depthTest: false, depthWrite: false,
      vertexShader: "void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: "uniform sampler2D tA; void main(){ gl_FragColor = texelFetch(tA, ivec2(gl_FragCoord.xy), 0); }",
    }));
    this.shot = { a: null, b: null, mode: 0, k: 0 };
    this.uniforms = {
      tA: { value: this.a.texture }, tB: { value: this.b.texture }, tStill: { value: blank }, uWipe: { value: 1 }, uUp: { value: 1 }, uMode: { value: 0 }, uK: { value: 0 }, uAspect: { value: 1 }, uAt: { value: 0.5 }, uHole: { value: V3(0.5, 0.5, 0) },
    };
    this.quad = new THREE.FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false,
      vertexShader: "varying vec2 vAt; void main(){ vAt = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: `
        uniform sampler2D tA, tB, tStill; uniform int uMode; uniform float uK, uAspect, uAt, uWipe, uUp; uniform vec3 uHole; varying vec2 vAt;
        void main(){
          float edge = uUp > 0.0 ? vAt.y - uWipe : 1.0 - vAt.y - uWipe; bool old = edge > 0.0;
          vec2 vUv = vAt; vUv.y += old ? -uUp*uWipe*0.35 : uUp*(1.0 - uWipe)*0.35;
          vec3 col;
          if (uMode == 0) col = texture2D(tA, vUv).rgb;
          else if (uMode == 2) col = mix(texture2D(tA, vUv).rgb, texture2D(tB, vUv).rgb, uK);
          else if (uMode == 3) {
            float d = abs(vUv.x - uAt)*uAspect, half_ = uK*uK*uAspect*1.02 + 0.0012;
            float push = (1.0 - uK)*0.05;
            vec3 room = texture2D(tB, vec2(uAt + (vUv.x - uAt)*(1.0 - push), vUv.y)).rgb;
            float glow = exp(-max(d - half_, 0.0)*mix(38.0, 9.0, uK))*(1.0 - uK);
            col = d < half_ ? room*mix(2.2, 1.0, smoothstep(0.0, 0.5, uK)) : texture2D(tA, vUv).rgb + vec3(1.0, 0.985, 0.96)*glow*1.1;
          } else if (uMode == 5) {
            vec2 q = (vUv - uHole.xy)*vec2(uAspect, 1.0); float d = length(q), over = d - uHole.z, open = smoothstep(0.0, 0.3, uK);
            vec3 room = texture2D(tB, uHole.xy + (vUv - uHole.xy)*mix(0.72, 1.0, uK)).rgb*mix(2.4, 1.0, open);
            float lip = smoothstep(uHole.z*0.16 + 0.003, 0.0, abs(over + uHole.z*0.05)), turn = 0.35 + 0.65*pow(0.5 + 0.5*sin(atan(q.y, q.x)*2.0 + 0.9), 3.0);
            col = over < 0.0 ? mix(texture2D(tA, vUv).rgb, room, smoothstep(0.0, 0.12, uK)) + vec3(1.0, 0.97, 0.92)*lip*turn*0.7*(1.0 - uK) : texture2D(tA, vUv).rgb + vec3(1.0, 0.96, 0.9)*exp(-over*mix(16.0, 5.0, uK))*0.5*smoothstep(0.0, 0.2, uK);
          } else {
            float d = abs(vUv.y - uAt), half_ = uK*uK*1.02 + 0.0016;
            float ends = smoothstep(0.0, 0.05, vUv.x)*smoothstep(1.0, 0.95, vUv.x);
            ends = mix(ends, 1.0, smoothstep(0.02, 0.2, uK));
            float glow = exp(-max(d - half_, 0.0)*mix(70.0, 14.0, uK))*(1.0 - uK);
            vec3 red = vec3(1.0, 0.012, 0.004);
            vec3 hot = mix(red*2.2, texture2D(tB, vUv).rgb, smoothstep(0.02, 0.32, uK));
            col = d < half_ ? mix(texture2D(tA, vUv).rgb, hot, ends) : texture2D(tA, vUv).rgb*(1.0 - smoothstep(0.0, 0.25, uK)) + red*glow*ends*0.9;
          }
          if (old) col = texture2D(tStill, clamp(vUv, 0.0, 1.0)).rgb*(1.0 - 0.6*uWipe);
          // un solo pixel roto me deja todo el bloom en negro
          if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);
          col = min(col, vec3(14.0));
          gl_FragColor = vec4(col, 1.0);
        }`,
    }));
  }
  setSize(w, h) { this.a.setSize(w, h); this.b.setSize(w, h); this.still?.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); }
  hold(r) {
    this.still ||= new THREE.WebGLRenderTarget(Math.ceil(this.a.width / 2), Math.ceil(this.a.height / 2), { type: THREE.HalfFloatType, depthBuffer: false });
    this.uniforms.tStill.value = blank; this.uniforms.uWipe.value = 1;
    r.setRenderTarget(this.still);
    this.quad.render(r);
    r.setRenderTarget(null);
    this.uniforms.tStill.value = this.still.texture;
  }
  draw(r, { scene, camera }) {
    scene.updateMatrixWorld();
    scene.userData.floor?.userData.reflect(r, scene, camera);
    r.setRenderTarget(this.a);
    r.render(scene, camera);
  }
  // el antialias pesa mucho en memoria, por eso las dos salas usan el mismo y de la que entra guardo una copia
  render(r, write) {
    const { a, b, mode, k } = this.shot;
    if (b) this.draw(r, b);
    if (a && b) { r.setRenderTarget(this.b); this.copy.render(r); }
    if (a) this.draw(r, a);
    this.uniforms.uMode.value = a && b ? mode : 0;
    this.uniforms.uK.value = k;
    r.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.render(r);
  }
}
const composer = new THREE.EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
const director = new Director();
composer.addPass(director);
const bloom = new THREE.UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.5, 1.0);
for (const target of [bloom.renderTargetBright, ...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical]) target.depthBuffer = false;
composer.addPass(bloom);
const lens = new THREE.ShaderPass(new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3,
  uniforms: { toneMappingExposure: { value: 1 }, tDiffuse: { value: null }, uAspect: { value: 1 }, uK: { value: 0.22 }, uCA: { value: 1 }, uTime: { value: 0 }, uVig: { value: 1 }, uGrain: { value: 0.03 }, uFade: { value: 0 }, uPulse: { value: new THREE.Vector4(0.5, 0.5, 0, 0) } },
  vertexShader: "in vec3 position; in vec2 uv; out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `
    precision highp float; precision highp int;
    uniform sampler2D tDiffuse; uniform float uAspect, uK, uCA, uTime, uVig, uGrain, uFade; uniform vec4 uPulse; in vec2 vUv; out vec4 ink;
    #include <tonemapping_pars_fragment>
    #include <colorspace_pars_fragment>
    vec2 pulse(vec2 uv, float k){
      vec2 q = (uv - uPulse.xy)*vec2(uAspect, 1.0);
      float r = length(q) + 0.0001, x = (r - uPulse.z)/0.36;
      return uv - q/r*uPulse.w*k*x*exp(-x*x)*1.6/vec2(uAspect, 1.0);
    }
    // con senos el telefono me dibujaba ondas en vez de ruido
    float hash(uvec2 p, uint t){ uint h = p.x*1597334677u ^ p.y*3812015801u ^ t*2654435761u; h = (h ^ (h >> 15))*2246822519u; h ^= h >> 13; return float(h & 65535u)/65535.0; }
    vec2 barrel(vec2 uv, float k){
      vec2 d = (uv-0.5)*vec2(uAspect,1.0);
      float rmax = dot(vec2(uAspect,1.0)*0.5, vec2(uAspect,1.0)*0.5);
      d *= (1.0 + k*dot(d,d))/(1.0 + k*rmax);
      return d/vec2(uAspect,1.0) + 0.5;
    }
    void main(){
      vec2 d = vUv - 0.5;
      float r = length(d*vec2(uAspect,1.0));
      float ca = uCA*0.006*r*r;
      vec3 col;
      vec2 a = vUv, b = vUv, c = vUv;
      if (uPulse.w > 0.0005) { a = pulse(vUv, 1.07); b = pulse(vUv, 1.0); c = pulse(vUv, 0.93); }
      col.r = texture(tDiffuse, barrel(a, uK*(1.0+ca*8.0))).r;
      col.g = texture(tDiffuse, barrel(b, uK)).g;
      col.b = texture(tDiffuse, barrel(c, uK*(1.0-ca*8.0))).b;
      col *= mix(1.0, smoothstep(1.25, 0.2, length(d*vec2(uAspect*0.9,1.0))*1.35), uVig);
      col += (hash(uvec2(gl_FragCoord.xy), uint(uTime*24.0)) - 0.5)*uGrain*(0.4 + col);
      ink = sRGBTransferOETF(vec4(ACESFilmicToneMapping(col*(1.0 - uFade)), 1.0));
    }`,
}));
composer.addPass(lens);

const nextFrame = () => new Promise(requestAnimationFrame);
const quiet = async () => { while (hall.igniting && at().name === "kv") await nextFrame(); };

const ASIDE = 30, corner = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: director.a.samples }), eye = new THREE.PerspectiveCamera(), nothing = () => {};
eye.layers.set(ASIDE);
function aside(target, job) {
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  try { return job(); } finally { renderer.setRenderTarget(before); }
}
// compilar no me alcanza, el telefono termina el shader en el primer dibujo: por eso dibujo todo una vez donde no se ve
function rehearse(meshes, scene, shadows) {
  const loose = new Set(), hidden = [], lamps = [];
  for (const mesh of meshes) {
    let top = mesh;
    for (let o = mesh; o; o = o.parent) { top = o; if (!o.visible) { hidden.push(o); o.visible = true; } }
    if (top !== scene) loose.add(top);
  }
  const was = meshes.map((mesh) => [mesh.layers.mask, mesh.frustumCulled, mesh.onBeforeRender]);
  meshes.forEach((mesh) => { mesh.layers.set(ASIDE); mesh.frustumCulled = false; mesh.onBeforeRender = nothing; });
  scene.traverse((o) => { if (!o.isLight) return; o.layers.enable(ASIDE); if (o.castShadow) lamps.push([o.shadow, o.shadow.needsUpdate]); });
  loose.forEach((o) => scene.add(o));
  lamps.forEach(([shadow]) => { shadow.needsUpdate = shadows; });
  aside(corner, () => renderer.render(scene, eye));
  lamps.forEach(([shadow, asked]) => { shadow.needsUpdate = asked || shadows; });
  loose.forEach((o) => scene.remove(o));
  meshes.forEach((mesh, i) => { [mesh.layers.mask, mesh.frustumCulled, mesh.onBeforeRender] = was[i]; });
  hidden.forEach((o) => { o.visible = false; });
}
const buffers = new WeakSet();
function bulk({ geometry }) {
  let bytes = 0;
  for (const part of [geometry.index, ...Object.values(geometry.attributes)]) {
    const store = part?.data || part;
    if (store && !buffers.has(store)) { buffers.add(store); bytes += store.array.byteLength; }
  }
  return bytes;
}
async function prepare(things, camera, scene) {
  await quiet();
  const meshes = [], textures = new Set(), kinds = new Map(), cast = new Map();
  for (const thing of [].concat(things)) thing.traverse((o) => {
    if (!o.material) return;
    meshes.push(o);
    for (const m of [].concat(o.material)) {
      if (!kinds.has(m)) kinds.set(m, o);
      if (o.castShadow) cast.set([m.side, m.alphaTest > 0, Boolean(m.map), Boolean(m.alphaMap), Boolean(o.isInstancedMesh)].join(), o);
      for (const v of [...Object.values(m), ...Object.values(m.uniforms || {}).map((u) => u.value)]) if (v?.isTexture && !v.isRenderTargetTexture && v.version && v.image) textures.add(v);
    }
  });
  const inTurn = (list, bytes, job) => Promise.all([...list].map(async (it) => { await share(bytes(it)); job(it); }));
  await Promise.all([
    inTurn(new Set(kinds.values()), () => 2e6, (mesh) => aside(corner, () => renderer.compile(mesh, camera, scene))),
    inTurn(textures, weight, (t) => renderer.initTexture(t)),
  ]);
  let pending = [...kinds.keys()];
  while ((pending = pending.filter((m) => renderer.properties.get(m).currentProgram?.isReady() === false)).length) await nextFrame();
  const groups = [{ list: [], bytes: 0 }];
  for (const mesh of meshes) {
    if (groups.at(-1).bytes > 2.5e6) groups.push({ list: [], bytes: 0 });
    groups.at(-1).list.push(mesh);
    groups.at(-1).bytes += bulk(mesh) + 2.5e5;
  }
  await inTurn(groups, ({ bytes }) => bytes, ({ list }) => rehearse(list, scene, false));
  // three solo revisa el shader de las sombras al pasar de una malla repetida a una normal, asi que las alterno
  const many = [...cast.values()].find((o) => o.isInstancedMesh);
  await inTurn([...cast.values()].flatMap((o) => (many ? [many, o] : [o, o])), () => 2e6, (mesh) => rehearse([mesh], scene, true));
}
const shared = { renderer, coarse, software, lite, calm, blank, prepare, markGeometry: null, seam: { x: 0, y: 0, h: 0.25 } };
shared.dive = { eye: new THREE.Matrix4(), fov: 34, start: (narrow) => ({ pos: V3(0.24, narrow ? 1.62 : 1.5, 0.1), look: V3(0.24, 0, 0.1), up: V3(0, 0, -1), fov: narrow ? 44 : 38 }) };
const hall = createHall(shared);
shared.hall = hall;
const rooms = { hall };
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
const lists = { skell: [], playing: [], listening: [] };
const loadFonts = (...fonts) => Promise.all(fonts.map((font) => document.fonts.load(font))).catch(() => {});
const makers = {
  skell: () => import("./skell.js?v=28").then((m) => m.createSkell(shared)),
  music: () => import("./music.js?v=28").then((m) => m.createMusic(shared)),
  games: () => import("./games.js?v=28").then((m) => m.createGames(shared)),
  objects: () => import("./objects.js?v=28").then((m) => m.createObjects(shared)),
  evidence: () => import("./evidence.js?v=28").then((m) => m.createEvidence(shared)),
  garage: () => import("./garage.js?v=28").then((m) => m.createGarage(shared)),
  desk: () => Promise.all([import("./desk.js?v=28"), loadFonts(`400 200px ${FONT.wide}`, '500 30px "Geist Mono"')]).then(([m]) => m.createDesk(shared)),
  last: () => import("./last.js?v=28").then((m) => m.createLast(shared)),
};
const roomOf = (name) => ({ kv: "hall", shelf: "objects", listening: "music", links: "desk", end: "desk" })[name] || name;
const jobs = new Map();
function room(name) {
  if (rooms[name]?.drawn) return Promise.resolve(rooms[name]);
  if (!jobs.has(name)) jobs.set(name, makers[name]().then(async (made) => {
    rooms[name] = made;
    made.resize(view.w, view.h, DPR);
    feed(name);
    await share();
    const views = made.views ? made.views() : [made];
    views.forEach(({ scene }) => { scene.matrixWorldAutoUpdate = false; });
    await Promise.all(views.map(({ scene, camera }) => prepare(scene, camera, scene)));
    made.drawn = true;
    return made;
  }).catch((error) => { jobs.delete(name); console.warn(name, error); }));
  return jobs.get(name);
}
const extras = { rows: null, desk: null, live: false };
function feed(name, kind) {
  const it = rooms[name];
  if (!it) return;
  if (name === "skell" && lists.skell.length) it.setCaptures(lists.skell);
  if (name === "games") { if (kind !== "playing" && lists.skell.length) it.setLast(lists.skell[0]); if (kind !== "skell" && lists.playing.length) it.setGames(lists.playing); }
  if (name === "desk") { if (extras.rows) it.setRows(extras.rows); if (extras.desk) it.setDesk(extras.desk); it.setCover(lists.listening.at(-1)?.texture || null); }
  if (name === "music") { if (lists.listening.length) it.setCovers(lists.listening, release); it.setLive(extras.live); }
}
const here = (name) => (rooms[name]?.drawn ? rooms[name] : null);
const FADE = 2, SLIT = 3, LINE = 4, IRIS = 5;
const plan = {
  kv: (p) => ({ a: p > 0.5 && here("skell") ? ["skell", "skell", band(p, 0.5, 1) - 1] : ["hall", "kv", p] }),
  skell: (p) => ({ a: p > 0.976 && here("games")?.ready ? ["games", "games", 0] : ["skell", "skell", p] }),
  games: (p) => { const out = rooms.games?.out(p) || 0; return { a: ["games", "games", p], b: out > 0.286 ? ["objects", "objects", band(out, 0.286, 1) - 1] : null, mode: SLIT, k: band(out, 0.32, 1) }; },
  objects: (p) => ({ a: ["objects", "objects", p], b: p > 0.9 ? ["evidence", "evidence", band(p, 0.9, 1) - 1] : null, mode: FADE, k: band(p, 0.955, 1) }),
  evidence: (p) => ({ a: ["evidence", "evidence", p], b: p > 0.94 ? ["objects", "shelf", band(p, 0.94, 1) - 1] : null, mode: IRIS, k: band(p, 0.94, 1) }),
  shelf: (p) => ({ a: ["objects", "shelf", p], b: p > 0.92 ? ["garage", "garage", band(p, 0.92, 1) - 1] : null, mode: FADE, k: band(p, 0.944, 1) }),
  garage: (p) => ({ a: ["garage", "garage", p], b: p > 0.982 ? ["music", "music", 0] : null, mode: LINE, k: band(p, 0.984, 1) }),
  listening: (p) => ({ a: ["music", "music", p], b: p > 0.9 ? ["desk", "desk", band(p, 0.9, 1) - 1] : null, mode: FADE, k: band(p, 0.92, 1) }),
  desk: (p) => ({ a: ["desk", "desk", p] }),
  links: (p) => ({ a: ["desk", "links", p] }),
  end: (p) => ({ a: ["desk", "end", p], b: p > 0.58 ? ["last", "end", p] : null, mode: FADE, k: band(p, 0.6, 0.67) }),
};
const ahead = { kv: ["skell"], skell: ["games", "objects"], games: ["objects", "garage"], objects: ["evidence", "garage"], evidence: ["objects", "garage"], shelf: ["garage", "music"], garage: ["music", "desk"], listening: ["desk"], desk: [], links: ["last"], end: ["last"] };

const S = { ignited: false, at: 0 };
function pose([name, seg, p], t, dt) {
  const it = here(name);
  if (!it) return null;
  for (const one of [hall, it]) if (one.stale) { one.stale = false; one.resize(view.w, view.h, DPR); }
  if (seg === "kv") it.updateKv(p, t, dt, pointer, S.ignited || calm);
  else it.update(seg, p, t, dt, pointer);
  return it;
}
let segment = "", gate = 0;
function show(flow, t, dt) {
  const shot = (plan[flow.name] || plan.kv)(flow.p);
  const k = shot.b ? shot.k : 0;
  const next = k > 0 && here(shot.b[0]), a = !next || k < 1 ? pose(shot.a, t, dt) : null;
  const b = next ? pose(shot.b, t, dt) : null;
  if (!a && !b) return;
  director.shot = { a: a && viewOf(a), b: b && viewOf(b), mode: shot.mode || 0, k };
  if (shot.mode > FADE && k !== gate && Math.abs(k - gate) < 0.3) follow("glide", (0.7 * Math.abs(k - gate)) / Math.max(dt, 0.008), 0.75 + 0.75 * k);
  gate = k;
  if (shot.mode === SLIT || shot.mode === LINE) director.uniforms.uAt.value = a?.doorAt ? a.doorAt() : 0.5;
  if (shot.mode === IRIS && a) a.holeAt(director.uniforms.uHole.value);
  const pa = a ? a.post : b.post, pb = b ? b.post : pa;
  const blend = (key) => pa[key] + (pb[key] - pa[key]) * (a ? k : 1);
  bloom.strength = blend("bloom");
  bloom.enabled = bloom.strength > 0.005;
  lens.uniforms.uK.value = blend("k");
  lens.uniforms.uCA.value = blend("ca");
  lens.uniforms.uVig.value = blend("vig");
  lens.uniforms.uGrain.value = blend("grain");
  lens.uniforms.uFade.value = blend("fade");
  lens.uniforms.uTime.value = t % 100;
  lens.uniforms.uPulse.value.set(hall.pulse.x, hall.pulse.y, hall.pulse.r, a === hall && flow.name === "kv" ? hall.pulse.a : 0);
}
function arrive(name) {
  if (segment === "kv") hall.winter?.leave(); else if (segment) rooms[roomOf(segment)]?.leave?.();
  if (segment) window.takeSound?.leave();
  segment = html.dataset.room = name;
  if (name !== "links") html.classList.remove("links-ready");
  if (S.ignited) quiet().then(() => [roomOf(name), ...(ahead[name] || [])].forEach(room));
}
function viewOf(it) { return it.view ? it.view() : it; }

function resize() {
  const w = innerWidth, h = canvas.clientHeight || innerHeight, was = [view.w, view.h, DPR].join();
  Object.assign(view, { w, h });
  DPR = density();
  if ([w, h, DPR].join() === was) return;
  renderer.setPixelRatio(DPR);
  composer.setPixelRatio(DPR);
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.setSize(Math.round(w * DPR * 0.5), Math.round(h * DPR * 0.5));
  lens.uniforms.uAspect.value = director.uniforms.uAspect.value = w / h;
  Object.values(rooms).forEach((it) => { it.stale = true; });
}

// si faltan cuadros bajo la resolucion y si no ayuda la regreso, porque un iphone ahorrando bateria va a 30 haga lo que haga
const beat = { sum: 0, n: 0, tried: 0, held: 0 };
let settled = 0;
function pace(dt, now) {
  if (software || !S.ignited || now < settled) return;
  beat.sum += dt;
  if (++beat.n < 50) return;
  const mean = beat.sum / beat.n;
  beat.sum = beat.n = 0;
  if (beat.tried) {
    const helped = mean < beat.tried * 0.88;
    beat.tried = 0;
    if (!helped) { scale /= 0.84; beat.held = mean; settled = now + 2500; return resize(); }
  }
  if (mean < 0.024 || scale <= 0.6 || mean < beat.held * 1.15) return;
  beat.tried = mean; scale *= 0.84; settled = now + 1500;
  resize();
}

const ORDER = Object.keys(plan), WIPE = 620, look = { name: null, want: null, p: 0, ask: 0, at: -1e9 };
async function peek(name, p = 0) {
  const ask = ++look.ask;
  look.want = name;
  if (name) {
    const made = await room(roomOf(name));
    for (let i = 0; i < 180 && made?.ready === false; i++) await nextFrame();
    if (ask !== look.ask) return;
  }
  const from = look.name ? { ...look } : at(), to = name ? { name, p } : at();
  Object.assign(look, { name, p });
  if (from.name === to.name && Math.abs(from.p - to.p) < 0.01) return;
  director.hold(renderer);
  director.uniforms.uUp.value = ORDER.indexOf(to.name) < ORDER.indexOf(from.name) ? -1 : 1;
  look.at = performance.now();
  if (!calm) while (performance.now() - look.at < WIPE && ask === look.ask) await nextFrame();
}

let last = performance.now(), started = false;
function frame(now) {
  const gap = now - last, dt = Math.min(0.05, gap / 1000), flow = at(), wanted = here(roomOf(look.want || flow.name));
  last = now;
  if (!wanted || wanted.ready === false) spend(8, Math.max(12, gap / 2));
  else if (!hall.igniting || flow.name !== "kv") spend(clamp(gap / 16, 1, 4), Math.max(4, gap / 4));
  if (!started) return;
  const near = 1 - Math.pow(0.94, dt * 60), wipe = calm ? 1 : band(now - look.at, 0, WIPE);
  pointer.x += (pointer.tx - pointer.x) * near;
  pointer.y += (pointer.ty - pointer.y) * near;
  director.uniforms.uWipe.value = 1 - Math.pow(1 - wipe, 3.2);
  show(look.name ? look : flow, now / 1000, dt);
  if (flow.name !== segment) arrive(flow.name);
  composer.render(dt);
  pace(dt, now);
}

const revision = { skell: 0, playing: 0, listening: 0 };
async function fill(kind, items) {
  const id = ++revision[kind];
  const list = items.map((it) => ({ ...it, texture: null }));
  await Promise.all(list.map(async (it) => {
    it.texture = await picture(it.image);
    if (!it.texture && kind !== "skell") it.texture = sleeve(it.title, it.artist);
  }));
  if (id !== revision[kind]) return release(list);
  const before = lists[kind];
  lists[kind] = list;
  if (kind === "listening") { if (rooms.music) rooms.music.setCovers(list, release); else release(before); rooms.desk?.setCover(list.at(-1)?.texture || null); return; }
  if (kind === "skell") feed("skell");
  feed("games", kind);
  release(before);
}

const at = () => window.takeScroll || { name: "kv", p: 0 };
const free = (e) => !e.target.closest("a,button,input,[data-ui]");
const touch = { on: false, x: 0, y: 0, x0: 0, y0: 0 }, turning = ["objects", "shelf", "garage"];
const roomHere = () => rooms[roomOf(at().name)];
addEventListener("pointermove", (e) => {
  pointer.tx = e.clientX / innerWidth - 0.5;
  pointer.ty = e.clientY / view.h - 0.5;
  if (!touch.on) return;
  const dx = (e.clientX - touch.x) / innerWidth, dy = (e.clientY - touch.y) / view.h, it = roomHere();
  touch.x = e.clientX; touch.y = e.clientY;
  if (it?.drag) it.drag(e.clientX, e.clientY); else it?.spin?.(dx, dy);
}, { passive: true });
addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !free(e)) return;
  const name = at().name;
  Object.assign(touch, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  touch.on = name === "desk" || name === "evidence" ? Boolean(roomHere()?.grab(e.clientX, e.clientY)) : turning.includes(name) || (!coarse && name === "kv");
  html.classList.toggle("dragging", touch.on);
});
function release_() {
  Object.values(rooms).forEach((it) => it.drop?.());
  touch.on = false;
  html.classList.remove("dragging");
}
addEventListener("pointercancel", release_);
addEventListener("pointerup", (e) => {
  release_();
  if (Math.hypot(e.clientX - touch.x0, e.clientY - touch.y0) >= 8 || !free(e)) return;
  if (at().name === "kv") hall.touch(e.clientX, e.clientY);
  else roomHere()?.click?.(e.clientX, e.clientY);
});
let hoverFrame = 0;
addEventListener("pointermove", (e) => {
  if (coarse || hoverFrame) return;
  hoverFrame = requestAnimationFrame(() => {
    hoverFrame = 0;
    html.classList.toggle("pointing", at().name !== "kv" && Boolean(roomHere()?.hover?.(e.clientX, e.clientY)));
  });
}, { passive: true });

const api = {
  ignite() {
    if (S.ignited) return;
    S.ignited = true;
    hall.ignite(Boolean(document.getElementById("ignite")?.classList.contains("quick")));
    settled = performance.now() + 9000;
  },
  skell: (items) => fill("skell", items),
  playing: (items) => fill("playing", items),
  listening: (items) => fill("listening", items),
  peek,
  contact(rows) { extras.rows = rows; rooms.desk?.setRows(rows); },
  desk(data) { extras.desk = data; extras.live = Boolean(data.song?.live); rooms.desk?.setDesk(data); rooms.music?.setLive(extras.live); },
};

async function boot() {
  window.takeFrame = frame;
  resize();
  await loadFonts(tall(200, 800), text(40), mono(40));
  shared.markGeometry = await hall.load();
  hall.drawn = true;
  hall.scene.matrixWorldAutoUpdate = false;
  const passes = new THREE.Group();
  for (const material of [director.quad.material, director.copy.material, bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial, lens.material]) passes.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
  await Promise.all([prepare(hall.scene, hall.camera, hall.scene), prepare(passes, eye, new THREE.Scene())]);
  hall.updateEnv(new THREE.Vector3(0, -0.3, -2), true);
  addEventListener("resize", resize);
  window.takeStage = api;
  (window.stageQueue || []).forEach(([m, ...args]) => api[m](...args));
  started = true;
  html.classList.add("stage-on");
  if (window.takeSeason) import("./winter.js?v=28").then((m) => m.createWinter(shared)).then(async (it) => { await prepare(it.parts, hall.camera, hall.scene); hall.winter = it; }).catch((error) => console.warn("winter", error));
  const { fetchPorsche, loadPorsche } = await import("./porsche.js?v=28");
  fetchPorsche();
  await quiet();
  await room("skell");
  await quiet();
  await loadPorsche().catch(() => {});
  await quiet();
  await room("games");
  room("garage");
}
boot();
