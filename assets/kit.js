import * as THREE from "./vendor/three-r170.js?v=20";
import { GLTFLoader, Reflector } from "./vendor/three-r170.js?v=20";

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => t * t * (3 - 2 * t);
export const ease2 = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const band = (p, a, b) => clamp((p - a) / (b - a));
export const hump = (p, a, b, c, d) => band(p, a, b) * (1 - band(p, c, d));
export const clock = { frame: 0 };
export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export const FONT = {
  brand: '"Michroma", system-ui, sans-serif',
  tall: '"Take Tall", "Arial Narrow", system-ui, sans-serif',
  text: '"Take Text", system-ui, sans-serif',
  mono: '"Take Mono", ui-monospace, monospace',
};
// safari ignores the width keyword in a canvas font, so each width is a family of its own
export const tall = (px, weight = 700) => `${weight} ${px}px ${FONT.tall}`;
export const text = (px, weight = 400) => `${weight} ${px}px ${FONT.text}`;
export const mono = (px, weight = 400) => `${weight} ${px}px ${FONT.mono}`;

const meta = (name, fallback) => document.querySelector(`meta[name="${name}"]`)?.content || fallback;
export const asset = (file) => meta("take-assets", "/assets/") + file;
export const modelUrl = (name) => asset(`models/${name}${meta("take-models", ".glb")}`);

let gpu = null;
export const useRenderer = (renderer) => { gpu = renderer; };
// a phone gives the whole page one small budget for canvases and past it they stay blank without a warning,
// so i draw, send it to the gpu and empty the canvas at once
export function canvasTexture(w, h, draw, space = THREE.SRGBColorSpace) {
  const c = document.createElement("canvas"), t = new THREE.CanvasTexture(c);
  t.colorSpace = space; t.userData = { w, h };
  t.anisotropy = 8;
  t.userData.redraw = (...args) => {
    c.width = w; c.height = h;
    draw(c.getContext("2d"), c, ...args);
    t.needsUpdate = true;
    gpu.initTexture(t);
    c.width = c.height = 0;
  };
  t.userData.redraw();
  return t;
}

export function wordTexture(lines, font, px, { pad = 0.06, max = 4096, color = "#fff", back = null, leading = 1.12 } = {}) {
  const probe = document.createElement("canvas").getContext("2d");
  probe.font = font(px);
  const sizes = lines.map((l) => probe.measureText(l));
  const left = Math.max(...sizes.map((m) => m.actualBoundingBoxLeft)), wide = Math.max(...sizes.map((m) => m.actualBoundingBoxRight));
  const up = sizes[0].actualBoundingBoxAscent, down = sizes.at(-1).actualBoundingBoxDescent, step = up * leading;
  const w = Math.ceil(left + wide + px * pad * 2), h = Math.ceil(up + down + step * (lines.length - 1) + px * pad * 2);
  const k = Math.min(1, max / w);
  const texture = canvasTexture(Math.ceil(w * k), Math.ceil(h * k), (g, c) => {
    if (back) { g.fillStyle = back; g.fillRect(0, 0, c.width, c.height); }
    g.scale(k, k);
    g.font = font(px);
    g.fillStyle = color;
    lines.forEach((l, i) => g.fillText(l, left + px * pad, up + px * pad + i * step));
  }, THREE.NoColorSpace);
  return { texture, aspect: w / h, width: Math.ceil(w * k) };
}

export function rbox(w, h, d, r = 0.01, s = 3) {
  const g = new THREE.BoxGeometry(w, h, d, s * 2, s * 2, s * 2);
  const p = g.attributes.position, v = V3(), c = V3(), n = V3();
  const hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(clamp(v.x, -hw, hw), clamp(v.y, -hh, hh), clamp(v.z, -hd, hd));
    n.subVectors(v, c);
    if (n.lengthSq() > 0) v.copy(c).add(n.normalize().multiplyScalar(r));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function lightCard(target, w, h, pos, power, tint = [1, 1, 1], look = [0, 0, 0]) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...tint).multiplyScalar(power), side: THREE.DoubleSide }));
  m.position.set(...pos);
  m.lookAt(...look);
  target.add(m);
  return m;
}
export function bakeEnv(renderer, scene, blur = 0) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const prev = renderer.getRenderTarget();
  const texture = pmrem.fromScene(scene, blur).texture;
  renderer.setRenderTarget(prev);
  pmrem.dispose();
  return texture;
}

function createDecoder() {
  let worker;
  const tasks = new Map();
  let serial = 0;
  const local = async (args) => {
    const { MeshoptDecoder } = await import("./vendor/meshopt-r170.js");
    return MeshoptDecoder.decodeGltfBufferAsync(...args);
  };
  function close() {
    worker?.terminate();
    worker = null;
    for (const { resolve, args } of tasks.values()) resolve(local(args));
    tasks.clear();
  }
  try {
    worker = new Worker(new URL("./mesh-worker.js?v=20", import.meta.url), { type: "module" });
    worker.onmessage = ({ data: { id, bytes } }) => {
      const task = tasks.get(id);
      if (!task) return;
      tasks.delete(id);
      task.resolve(bytes || local(task.args));
    };
    worker.onerror = (event) => { event.preventDefault(); close(); };
    worker.onmessageerror = close;
  } catch { close(); }
  return {
    supported: true, close,
    decodeGltfBufferAsync(...args) {
      if (!worker) return local(args);
      return new Promise((resolve) => {
        const id = serial++;
        tasks.set(id, { resolve, args });
        const [count, size, source, mode, filter] = args;
        const copy = source.slice();
        worker.postMessage({ id, count, size, copy, mode, filter }, [copy.buffer]);
      });
    },
  };
}
export async function loadBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  if (!/\.txt(\?|$)/.test(url)) return res.arrayBuffer();
  const raw = atob((await res.text()).trim());
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes.buffer;
}
// the decoded picture is only needed until the gpu has its copy, and keeping both doubles what the car weighs
function freeImages(scene) {
  const owners = new Map();
  scene.traverse((o) => { for (const m of [].concat(o.material || [])) for (const t of Object.values(m)) if (t?.isTexture) owners.set(t.source, (owners.get(t.source) || new Set()).add(t)); });
  for (const [source, users] of owners) if (users.size === 1) [...users][0].onUpdate = () => source.data?.close?.();
}
export async function loadModel(url, early) {
  const loader = new GLTFLoader(), decoder = createDecoder();
  loader.setMeshoptDecoder(decoder);
  try {
    const bytes = (early && (await early)) || (await loadBytes(url));
    const { scene } = await loader.parseAsync(bytes, "");
    freeImages(scene);
    return scene;
  } finally {
    decoder.close();
  }
}
const library = new Map();
// for a model that shows up in two rooms: one download, one copy in memory
export function sharedModel(name) {
  if (!library.has(name)) library.set(name, loadModel(modelUrl(name)).catch((error) => { library.delete(name); throw error; }));
  return library.get(name);
}
const walls = new Map();
// the pictures on the wall of skell. the games start from the last one, so both rooms have to hold the same texture
export function wallPicture(file, space = THREE.SRGBColorSpace) {
  if (!walls.has(file)) walls.set(file, new THREE.TextureLoader().loadAsync(asset(`skell/${file}`)).then((t) => {
    t.colorSpace = space; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 8;
    return t;
  }).catch(() => { walls.delete(file); return null; }));
  return walls.get(file);
}
export function fit(model, size, axis = "y") {
  const box = new THREE.Box3().setFromObject(model), s = box.getSize(V3());
  model.scale.multiplyScalar(size / (axis === "max" ? Math.max(s.x, s.y, s.z) : s[axis]));
  box.setFromObject(model);
  const c = box.getCenter(V3());
  model.position.x -= c.x; model.position.y -= box.min.y; model.position.z -= c.z;
  const g = new THREE.Group();
  g.add(model);
  g.userData.size = box.getSize(V3());
  return g;
}

export const NOISE = `
  float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
    return mix(mix(hash21(i), hash21(i + vec2(1,0)), f.x), mix(hash21(i + vec2(0,1)), hash21(i + vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a*vnoise(p); p = p*2.03 + 17.1; a *= 0.5; } return v; }`;

// i share one mirror for every dark floor: ground() gives the paint, its alpha how much the reflection spreads
export function mirrorFloor({ w, d, y = 0, ground, uniforms = {}, scale = 0.5, strength = 1, tint = [1, 1, 1] }) {
  const floor = new Reflector(new THREE.PlaneGeometry(w, d), {
    textureWidth: 512, textureHeight: 512, clipBias: 0.002, multisample: 0,
    shader: {
      name: "MirrorFloor",
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: `
        uniform mat4 textureMatrix; varying vec4 vProj; varying vec3 vWorld;
        void main(){ vProj = textureMatrix*vec4(position, 1.0); vec4 w = modelMatrix*vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform float uMirror; uniform vec3 uMirrorTint;
        varying vec4 vProj; varying vec3 vWorld;
        float mirrorK = 1.0; vec2 mirrorShift = vec2(0.0);
        ${NOISE}
        ${ground}
        void main(){
          vec4 g = ground(vWorld);
          vec3 v = normalize(cameraPosition - vWorld);
          float fres = 0.05 + 0.95*pow(1.0 - clamp(v.y, 0.0, 1.0), 4.0);
          vec2 uv = vProj.xy/vProj.w + mirrorShift;
          float spread = g.a*0.02;
          vec3 r = texture2D(tDiffuse, uv, 1.0 + g.a*1.5).rgb*1.6;
          float sum = 1.6;
          for (int i = 0; i < 10; i++) {
            float a = float(i)*2.399963, q = sqrt((float(i) + 0.5)/10.0);
            vec2 o = vec2(cos(a), sin(a)*2.6)*q*spread;
            r += texture2D(tDiffuse, uv + o, 1.0 + g.a*2.5).rgb; sum += 1.0;
          }
          r /= sum;
          gl_FragColor = vec4(g.rgb + r*uMirrorTint*uMirror*mirrorK*mix(0.35, 1.0, fres), 1.0);
        }`,
    },
  });
  Object.assign(floor.material.uniforms, uniforms, { uMirror: { value: strength }, uMirrorTint: { value: V3(...tint) } });
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = y;
  const rt = floor.getRenderTarget();
  rt.texture.generateMipmaps = true;
  rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
  const reflect = floor.onBeforeRender;
  let drawn = -1;
  // i draw the reflection once per frame, glass asks for the scene twice from the same camera
  floor.onBeforeRender = function (...args) {
    if (args[2] !== floor.userData.eye || drawn === clock.frame) return;
    drawn = clock.frame;
    reflect.apply(this, args);
  };
  floor.userData.resize = (width, height, dpr) => rt.setSize(Math.round(width * dpr * scale), Math.round(height * dpr * scale));
  return floor;
}

export class Path {
  constructor(keys) { this.keys = keys; this.out = { pos: V3(), look: V3(), fov: 40, roll: 0 }; }
  at(p) {
    const K = this.keys, n = K.length;
    let i = 0;
    while (i < n - 2 && p > K[i + 1].p) i++;
    const a = K[i], b = K[i + 1], q = clamp((p - a.p) / (b.p - a.p));
    const t = b.linear ? q : ease(q);
    const o = this.out;
    if (b.curve) {
      const before = K[Math.max(0, i - 1)], after = K[Math.min(n - 1, i + 2)];
      spline(o.pos, before.pos, a.pos, b.pos, after.pos, q);
      spline(o.look, before.look, a.look, b.look, after.look, q);
    } else { o.pos.lerpVectors(a.pos, b.pos, t); o.look.lerpVectors(a.look, b.look, t); }
    o.fov = mix(a.fov, b.fov, t);
    o.roll = mix(a.roll || 0, b.roll || 0, t);
    return o;
  }
}
function spline(out, p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  for (const k of ["x", "y", "z"]) out[k] = 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3);
}
// shift slides the picture inside the frame like a view camera: the caption gets its margin and nothing tilts
export function aim(camera, view, pointer, drift = 0, shiftX = 0, shiftY = 0) {
  camera.position.copy(view.pos);
  if (drift) { camera.position.x += pointer.x * drift; camera.position.y -= pointer.y * drift * 0.6; }
  camera.fov = view.fov;
  camera.updateProjectionMatrix();
  if (shiftX || shiftY) {
    camera.projectionMatrix.elements[8] -= shiftX * 2;
    camera.projectionMatrix.elements[9] -= shiftY * 2;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  camera.up.set(Math.sin(view.roll || 0), Math.cos(view.roll || 0), 0);
  camera.lookAt(view.look);
}
export const cue = (name, options) => window.takeSound && window.takeSound.play(name, options);

// i draw every hung picture with this one: no lighting, a touch of glass, and it can sit flat or bent
export function screenMaterial({ aspect = 16 / 9, rim = 0.4, blank }) {
  return new THREE.ShaderMaterial({
    uniforms: { tMap: { value: blank }, tNext: { value: blank }, uSwap: { value: 0 }, uAspect: { value: aspect }, uTexAspect: { value: new THREE.Vector2(aspect, aspect) }, uGain: { value: 1 }, uRim: { value: rim }, uBend: { value: 0 }, uRadius: { value: 3 }, uTime: { value: 0 }, uLift: { value: new THREE.Vector2(1, 1) } },
    vertexShader: `
      uniform float uBend, uRadius; varying vec2 vUv; varying vec3 vN; varying vec3 vView;
      void main(){
        vUv = uv; vec3 q = position, n = normal;
        if (uBend > 0.0001) { float r = uRadius/uBend, a = q.x/r; q = vec3(sin(a)*(r - q.z), q.y, -(r - cos(a)*(r - q.z))); n = normalize(vec3(n.x*cos(a) - n.z*sin(a), n.y, n.z*cos(a) - n.x*sin(a)*0.0 )); }
        vec4 w = modelMatrix*vec4(q, 1.0);
        vN = normalize(mat3(modelMatrix)*n); vView = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `
      uniform sampler2D tMap, tNext; uniform float uSwap, uAspect, uGain, uRim, uTime; uniform vec2 uTexAspect, uLift; varying vec2 vUv; varying vec3 vN; varying vec3 vView;
      vec2 cover(vec2 uv, float t){ vec2 s = uAspect > t ? vec2(1.0, t/uAspect) : vec2(uAspect/t, 1.0); return (uv - 0.5)*s + 0.5; }
      void main(){
        vec3 a = texture2D(tMap, cover(vUv, uTexAspect.x)).rgb;
        vec3 col = pow(a, vec3(uLift.x));
        if (uSwap > 0.0) {
          vec3 b = pow(texture2D(tNext, cover(vUv, uTexAspect.y)).rgb, vec3(uLift.y));
          float row = floor(vUv.y*90.0), front = uSwap*1.3 - 0.15;
          float edge = vUv.x + 0.06*sin(row*12.9898)*fract(sin(row*78.233)*43758.5453);
          float k = smoothstep(front + 0.02, front - 0.02, edge);
          col = mix(col, b, k) + vec3(1.0, 0.9, 0.8)*exp(-pow((edge - front)*42.0, 2.0))*0.6*step(0.001, uSwap)*step(uSwap, 0.999);
        }
        float fres = pow(1.0 - max(dot(normalize(vN), normalize(vView)), 0.0), 3.0);
        gl_FragColor = vec4(col*uGain + vec3(0.9, 0.95, 1.0)*fres*uRim, 1.0);
      }`,
  });
}
// dark box art and night captures read as black holes in a dark room, so i lift only those by their median
export function lift(texture) {
  try {
    const img = texture.image, w = 48, h = Math.max(1, Math.round((48 * img.height) / img.width));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, tones = new Float32Array(w * h);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) tones[j] = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    tones.sort();
    return clamp(Math.log(0.4) / Math.log(Math.max(0.02, tones[tones.length >> 1])), 0.62, 1);
  } catch { return 1; }
}
// a canvas i already emptied has no size left, it only remembers the one it was drawn at
export const shape = (texture) => { const at = texture?.userData?.w ? { width: texture.userData.w, height: texture.userData.h } : texture?.image; return at?.width ? at.width / at.height : 16 / 9; };
