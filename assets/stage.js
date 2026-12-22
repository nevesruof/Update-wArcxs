import * as THREE from "./vendor/three-r170.js?v=20";
import { EffectComposer, Pass, FullScreenQuad, ShaderPass, UnrealBloomPass, OutputPass } from "./vendor/three-r170.js?v=20";
import { band, canvasTexture, clock, FONT, mono, tall, text, useRenderer } from "./kit.js?v=20";
import { createHall } from "./hall.js?v=20";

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
// i size the picture by how many pixels it holds, a 4k monitor does not need sixteen times the work of a phone
const PIXELS = coarse ? 2e6 : 3.3e6;
let scale = 1;
const density = () => (software ? 1 : Math.min(devicePixelRatio || 1, coarse ? 2.5 : 1.75, Math.sqrt(PIXELS / (innerWidth * innerHeight))) * scale);
let DPR = density();
renderer.setClearColor(0x000000, 1);
useRenderer(renderer);
// everything i drew by hand is gone from memory by then, starting over is the only clean way back
renderer.domElement.addEventListener("webglcontextrestored", () => location.reload());
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.debug.checkShaderErrors = false;

const blank = new THREE.DataTexture(new Uint8Array([14, 16, 20, 255]), 1, 1);
blank.needsUpdate = true;
const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 800 }) : setTimeout(fn, 60));

const loader = new THREE.TextureLoader();
loader.setCrossOrigin("anonymous");
const pictures = new Map();
function picture(url) {
  if (!url) return Promise.resolve(null);
  let entry = pictures.get(url);
  if (!entry) {
    entry = { refs: 0 };
    entry.job = new Promise((resolve) => loader.load(url, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      // i decode before handing it over and upload while idle, so a new picture never stalls the frame it first shows up in
      Promise.resolve(t.image?.decode?.()).catch(() => {}).then(() => {
        resolve(t);
        idle(() => pictures.get(url) === entry && renderer.initTexture(t));
      });
    }, undefined, () => resolve(null)));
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

class Director extends Pass {
  constructor() {
    super();
    const options = { type: THREE.HalfFloatType, samples: lite ? (coarse ? 2 : 0) : 4 };
    this.a = new THREE.WebGLRenderTarget(1, 1, options);
    this.b = new THREE.WebGLRenderTarget(1, 1, options);
    this.shot = { a: null, b: null, mode: 0, k: 0 };
    this.uniforms = {
      tA: { value: this.a.texture }, tB: { value: this.b.texture }, tStill: { value: blank }, uWipe: { value: 1 }, uUp: { value: 1 }, uMode: { value: 0 }, uK: { value: 0 }, uAspect: { value: 1 }, uAt: { value: 0.5 },
    };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false,
      vertexShader: "varying vec2 vAt; void main(){ vAt = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: `
        uniform sampler2D tA, tB, tStill; uniform int uMode; uniform float uK, uAspect, uAt, uWipe, uUp; varying vec2 vAt;
        void main(){
          // the menu changes rooms like pages: the next one slides over a still of the last, and both move a little slower than the edge
          float edge = uUp > 0.0 ? vAt.y - uWipe : 1.0 - vAt.y - uWipe; bool old = edge > 0.0;
          vec2 vUv = vAt; vUv.y += old ? -uUp*uWipe*0.35 : uUp*(1.0 - uWipe)*0.35;
          vec3 col;
          if (uMode == 0) col = texture2D(tA, vUv).rgb;
          else if (uMode == 1) col = texture2D(tB, vUv).rgb;
          else if (uMode == 2) col = mix(texture2D(tA, vUv).rgb, texture2D(tB, vUv).rgb, uK);
          else if (uMode == 3) {
            float d = abs(vUv.x - uAt)*uAspect, half_ = uK*uK*uAspect*1.02 + 0.0012;
            float push = (1.0 - uK)*0.05;
            vec3 room = texture2D(tB, vec2(uAt + (vUv.x - uAt)*(1.0 - push), vUv.y)).rgb;
            float glow = exp(-max(d - half_, 0.0)*mix(38.0, 9.0, uK))*(1.0 - uK);
            col = d < half_ ? room*mix(2.2, 1.0, smoothstep(0.0, 0.5, uK)) : texture2D(tA, vUv).rgb + vec3(1.0, 0.985, 0.96)*glow*1.1;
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
          // one bad pixel is enough for the bloom to turn the whole frame black
          if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);
          col = min(col, vec3(14.0));
          gl_FragColor = vec4(col, 1.0);
        }`,
    }));
  }
  setSize(w, h) { this.a.setSize(w, h); this.b.setSize(w, h); this.still?.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); }
  // the small frame of the menu never shows more than half the pixels, so half of them is all i keep
  hold(r) {
    this.still ||= new THREE.WebGLRenderTarget(Math.ceil(this.a.width / 2), Math.ceil(this.a.height / 2), { type: THREE.HalfFloatType, depthBuffer: false });
    this.uniforms.tStill.value = blank; this.uniforms.uWipe.value = 1;
    r.setRenderTarget(this.still);
    this.quad.render(r);
    r.setRenderTarget(null);
    this.uniforms.tStill.value = this.still.texture;
  }
  render(r, write) {
    const { a, b, mode, k } = this.shot;
    clock.frame++;
    if (a) { r.setRenderTarget(this.a); r.render(a.scene, a.camera); }
    if (b) { r.setRenderTarget(this.b); r.render(b.scene, b.camera); }
    this.uniforms.uMode.value = a && b ? mode : b ? 1 : 0;
    this.uniforms.uK.value = k;
    r.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.render(r);
  }
}
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
const director = new Director();
composer.addPass(director);
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.5, 1.0);
for (const target of [bloom.renderTargetBright, ...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical]) target.depthBuffer = false;
composer.addPass(bloom);
const lens = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uAspect: { value: 1 }, uK: { value: 0.22 }, uCA: { value: 1 }, uTime: { value: 0 }, uVig: { value: 1 }, uGrain: { value: 0.03 }, uFade: { value: 0 }, uPulse: { value: new THREE.Vector4(0.5, 0.5, 0, 0) } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uAspect, uK, uCA, uTime, uVig, uGrain, uFade; uniform vec4 uPulse; varying vec2 vUv;
    vec2 pulse(vec2 uv, float k){
      vec2 q = (uv - uPulse.xy)*vec2(uAspect, 1.0);
      float r = length(q) + 0.0001, x = (r - uPulse.z)/0.36;
      return uv - q/r*uPulse.w*k*x*exp(-x*x)*1.6/vec2(uAspect, 1.0);
    }
    // with sines a phone draws waves instead of noise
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
      col.r = texture2D(tDiffuse, barrel(a, uK*(1.0+ca*8.0))).r;
      col.g = texture2D(tDiffuse, barrel(b, uK)).g;
      col.b = texture2D(tDiffuse, barrel(c, uK*(1.0-ca*8.0))).b;
      col *= mix(1.0, smoothstep(1.25, 0.2, length(d*vec2(uAspect*0.9,1.0))*1.35), uVig);
      col += (hash(uvec2(gl_FragCoord.xy), uint(uTime*24.0)) - 0.5)*uGrain*(0.4 + col);
      col *= 1.0 - uFade;
      gl_FragColor = vec4(col, 1.0);
    }`,
});
composer.addPass(lens);
composer.addPass(new OutputPass());

const nextFrame = () => new Promise(requestAnimationFrame);
// nothing heavy may land on top of the wave, unless the visitor already jumped to another room
const quiet = async () => { while (hall.igniting && at().name === "kv") await nextFrame(); };
// i compile against the buffer the rooms really draw into: three keys its programs by it, and a wrong guess compiles twice
async function prepare(object, camera, scene = null) {
  await quiet();
  const prev = renderer.getRenderTarget(), hidden = [], textures = new Set();
  object.traverse((o) => {
    if (!o.visible && !o.isLight) { hidden.push(o); o.visible = true; }
    for (const m of [].concat(o.material || [])) for (const v of [...Object.values(m), ...Object.values(m.uniforms || {}).map((u) => u.value)]) if (v?.isTexture && !v.isRenderTargetTexture && v.image) textures.add(v);
  });
  let pending;
  try { renderer.setRenderTarget(director.b); pending = [...renderer.compile(object, camera, scene)]; }
  finally { hidden.forEach((o) => { o.visible = false; }); renderer.setRenderTarget(prev); }
  // three's compileAsync never answers if a material is disposed halfway, and the captures do that when the list changes
  while ((pending = pending.filter((m) => renderer.properties.get(m).currentProgram?.isReady() === false)).length) await nextFrame();
  // waiting for an idle moment per texture kept the car hidden for half a minute, so i give uploads a slice of every frame
  let since = performance.now();
  for (const t of textures) {
    if (performance.now() - since > 5) { await nextFrame(); since = performance.now(); }
    renderer.initTexture(t);
  }
}
const shared = { renderer, coarse, software, lite, calm, blank, prepare, markGeometry: null };
const hall = createHall(shared);
shared.hall = hall;
const rooms = { hall };
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
const lists = { skell: [], playing: [], listening: [] };
const makers = {
  skell: () => import("./skell.js?v=20").then((m) => m.createSkell(shared)),
  music: () => import("./music.js?v=20").then((m) => m.createMusic(shared)),
  games: () => import("./games.js?v=20").then((m) => m.createGames(shared)),
  objects: () => import("./objects.js?v=20").then((m) => m.createObjects(shared)),
  garage: () => import("./garage.js?v=20").then((m) => m.createGarage(shared)),
  desk: () => import("./desk.js?v=20").then((m) => m.createDesk(shared)),
};
const roomOf = (name) => ({ kv: "hall", listening: "music", links: "desk" })[name] || name;
const jobs = new Map();
function room(name) {
  if (rooms[name]) return Promise.resolve(rooms[name]);
  if (!jobs.has(name)) {
    jobs.set(name, makers[name]().then((made) => {
      rooms[name] = made;
      made.resize(innerWidth, innerHeight, DPR);
      feed(name);
      warm(made);
      return made;
    }).catch((error) => { jobs.delete(name); console.warn(name, error); }));
  }
  return jobs.get(name);
}
const extras = { rows: null, desk: null, live: false };
function feed(name) {
  const it = rooms[name];
  if (!it) return;
  if (name === "skell" && lists.skell.length) it.setCaptures(lists.skell);
  if (name === "games") { if (lists.skell.length) it.setLast(lists.skell[0]); if (lists.playing.length) it.setGames(lists.playing); }
  if (name === "desk") { if (extras.rows) it.setRows(extras.rows); if (extras.desk) it.setDesk(extras.desk); it.setCover(lists.listening.at(-1)?.texture || null, lists.listening[0]?.texture); }
  if (name === "music") { if (lists.listening.length) it.setCovers(lists.listening, release); it.setLive(extras.live); }
}
async function warm(made) {
  for (const { scene, camera } of made.views ? made.views() : [made]) await prepare(scene, camera);
}

const FADE = 2, SLIT = 3, LINE = 4;
const plan = {
  kv: (p) => ({ a: p > 0.5 && rooms.skell ? ["skell", "skell", band(p, 0.5, 1) - 1] : ["hall", "kv", p] }),
  // both rooms show the same wall from the same place here, so this cut needs nothing to hide it
  skell: (p) => ({ a: p > 0.976 && rooms.games?.ready ? ["games", "games", 0] : ["skell", "skell", p] }),
  games: (p) => { const out = rooms.games?.out(p) || 0; return { a: ["games", "games", p], b: out > 0.286 ? ["objects", "objects", band(out, 0.286, 1) - 1] : null, mode: SLIT, k: band(out, 0.32, 1) }; },
  objects: (p) => ({ a: ["objects", "objects", p], b: p > 0.95 ? ["garage", "garage", band(p, 0.95, 1) - 1] : null, mode: FADE, k: band(p, 0.965, 1) }),
  garage: (p) => ({ a: ["garage", "garage", p], b: p > 0.976 ? ["music", "music", 0] : null, mode: LINE, k: band(p, 0.979, 1) }),
  listening: (p) => ({ a: ["music", "music", p], b: p > 0.9 ? ["desk", "desk", band(p, 0.9, 1) - 1] : null, mode: FADE, k: band(p, 0.92, 1) }),
  desk: (p) => ({ a: ["desk", "desk", p] }),
  links: (p) => ({ a: ["desk", "links", p] }),
};
const ahead = { kv: ["skell"], skell: ["games", "objects"], games: ["objects", "garage"], objects: ["garage", "music"], garage: ["music", "desk"], listening: ["desk"], desk: [], links: [] };

const S = { ignited: false, at: 0 };
function pose([name, seg, p], t, dt) {
  const it = rooms[name];
  if (!it) return null;
  if (seg === "kv") it.updateKv(p, t, dt, pointer, S.ignited || calm);
  else it.update(seg, p, t, dt, pointer);
  return it;
}
let segment = "";
function show(flow, t, dt) {
  const shot = (plan[flow.name] || plan.kv)(flow.p);
  const k = shot.b ? shot.k : 0;
  const b = shot.b && k > 0 ? pose(shot.b, t, dt) : null;
  const a = !b || k < 1 ? pose(shot.a, t, dt) : null;
  director.shot = { a: a && viewOf(a), b: b && viewOf(b), mode: shot.mode || 0, k };
  if (shot.mode === SLIT || shot.mode === LINE) director.uniforms.uAt.value = a?.doorAt ? a.doorAt() : 0.5;
  const pa = a ? a.post : b ? b.post : hall.post, pb = b ? b.post : pa;
  const blend = (key) => pa[key] + (pb[key] - pa[key]) * (a ? k : 1);
  bloom.strength = blend("bloom");
  bloom.enabled = bloom.strength > 0.005;
  lens.uniforms.uK.value = blend("k");
  lens.uniforms.uCA.value = blend("ca");
  lens.uniforms.uVig.value = blend("vig");
  lens.uniforms.uGrain.value = blend("grain");
  lens.uniforms.uFade.value = a || b ? blend("fade") : 1;
  lens.uniforms.uTime.value = t % 100;
  lens.uniforms.uPulse.value.set(hall.pulse.x, hall.pulse.y, hall.pulse.r, a === hall && flow.name === "kv" ? hall.pulse.a : 0);
}
function arrive(name) {
  segment = html.dataset.room = name;
  if (name !== "links") html.classList.remove("links-ready");
  if (S.ignited) quiet().then(() => [roomOf(name), ...(ahead[name] || [])].forEach(room));
}
function viewOf(it) { return it.view ? it.view() : it; }

function resize() {
  const w = innerWidth, h = innerHeight;
  DPR = density();
  renderer.setPixelRatio(DPR);
  composer.setPixelRatio(DPR);
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.setSize(Math.round(w * DPR * 0.5), Math.round(h * DPR * 0.5));
  lens.uniforms.uAspect.value = director.uniforms.uAspect.value = w / h;
  Object.values(rooms).forEach((it) => it.resize(w, h, DPR));
}

// if the machine misses frames i give up pixels before anything else, but only while it helps: a phone saving battery
// is held at thirty frames whatever i draw, and lowering it there just makes it ugly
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

// the menu can put another room in front of the page without moving it
const ORDER = Object.keys(plan), WIPE = 620, look = { name: null, p: 0, ask: 0, at: -1e9 };
async function peek(name, p = 0) {
  const ask = ++look.ask;
  if (name) {
    const made = await room(roomOf(name));
    for (let i = 0; i < 180 && made?.ready === false; i++) await nextFrame();
    if (ask !== look.ask) return;
  }
  const from = look.name ? { ...look } : at(), to = name ? { name, p } : at();
  Object.assign(look, { name, p });
  // once the page has gone to where the picture was standing, both are the same view and there is nothing to change
  if (from.name === to.name && Math.abs(from.p - to.p) < 0.01) return;
  director.hold(renderer);
  director.uniforms.uUp.value = ORDER.indexOf(to.name) < ORDER.indexOf(from.name) ? -1 : 1;
  look.at = performance.now();
  if (!calm) while (performance.now() - look.at < WIPE && ask === look.ask) await nextFrame();
}

let last = performance.now(), frameId = 0;
function frame(now) {
  if (document.hidden) return;
  frameId = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  pointer.x += (pointer.tx - pointer.x) * 0.06;
  pointer.y += (pointer.ty - pointer.y) * 0.06;
  const flow = at(), wipe = calm ? 1 : band(now - look.at, 0, WIPE);
  director.uniforms.uWipe.value = 1 - Math.pow(1 - wipe, 3.2);
  show(look.name ? look : flow, now / 1000, dt);
  if (flow.name !== segment) arrive(flow.name);
  composer.render(dt);
  pace(dt, now);
}
document.addEventListener("visibilitychange", () => {
  cancelAnimationFrame(frameId);
  if (!document.hidden) { last = performance.now(); frameId = requestAnimationFrame(frame); }
});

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
  // the old covers are still on the sleeves while the new ones print over them, so the music lets go of them itself
  if (kind === "listening") { if (rooms.music) rooms.music.setCovers(list, release); else release(before); rooms.desk?.setCover(list.at(-1)?.texture || null, list[0]?.texture); return; }
  feed("skell"); feed("games");
  release(before);
}

const at = () => window.takeScroll || { name: "kv", p: 0 };
const free = (e) => !e.target.closest("a,button,input,[data-ui]");
const touch = { on: false, x: 0, y: 0, x0: 0, y0: 0 };
addEventListener("pointermove", (e) => {
  pointer.tx = e.clientX / innerWidth - 0.5;
  pointer.ty = e.clientY / innerHeight - 0.5;
  if (!touch.on) return;
  const dx = (e.clientX - touch.x) / innerWidth, dy = (e.clientY - touch.y) / innerHeight;
  touch.x = e.clientX; touch.y = e.clientY;
  if (at().name === "kv") hall.spin(dx, dy);
  else if (at().name === "objects") rooms.objects?.spin(dx, dy);
  else if (at().name === "links") rooms.desk?.spin(dx, dy);
  else if (at().name === "desk") rooms.desk?.drag(e.clientX, e.clientY);
}, { passive: true });
addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !free(e)) return;
  const name = at().name;
  Object.assign(touch, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  touch.on = name === "desk" ? Boolean(rooms.desk?.grab(e.clientX, e.clientY)) : !coarse && ["kv", "objects", "links"].includes(name);
  html.classList.toggle("dragging", touch.on);
});
addEventListener("pointerup", (e) => {
  const click = Math.hypot(e.clientX - touch.x0, e.clientY - touch.y0) < 8 && free(e);
  rooms.desk?.drop();
  touch.on = false;
  html.classList.remove("dragging");
  if (!click) return;
  if (at().name === "kv") hall.touch(e.clientX, e.clientY);
  else rooms[{ skell: "skell", desk: "desk", links: "desk" }[at().name]]?.click?.(e.clientX, e.clientY);
});
let hoverFrame = 0;
addEventListener("pointermove", (e) => {
  if (coarse || hoverFrame) return;
  hoverFrame = requestAnimationFrame(() => {
    hoverFrame = 0;
    const it = rooms[{ skell: "skell", desk: "desk", links: "desk" }[at().name]];
    html.classList.toggle("pointing", Boolean(it?.hover?.(e.clientX, e.clientY)));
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
  await Promise.all([`400 200px ${FONT.brand}`, tall(200, 800), text(40), mono(40)].map((f) => document.fonts.load(f))).catch(() => {});
  resize();
  shared.markGeometry = await hall.load();
  addEventListener("resize", resize);
  window.takeStage = api;
  (window.stageQueue || []).forEach(([m, ...args]) => api[m] && api[m](...args));
  window.stageQueue = [];
  html.classList.add("stage-on");
  frameId = requestAnimationFrame(frame);
  if (html.classList.contains("winter")) import("./winter.js?v=20").then((m) => m.createWinter(shared)).then(async (it) => { await prepare(hall.scene, hall.camera); hall.winter = it; }).catch((error) => console.warn("winter", error));
  // while the visitor is still at the water i fetch and unpack what comes next, the car first because it is the heaviest
  const { fetchPorsche, loadPorsche } = await import("./porsche.js?v=20");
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
