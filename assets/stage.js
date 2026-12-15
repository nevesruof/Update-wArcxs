import * as THREE from "https://esm.sh/three@0.170.0";
import { EffectComposer } from "https://esm.sh/three@0.170.0/examples/jsm/postprocessing/EffectComposer.js";
import { Pass, FullScreenQuad } from "https://esm.sh/three@0.170.0/examples/jsm/postprocessing/Pass.js";
import { ShaderPass } from "https://esm.sh/three@0.170.0/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "https://esm.sh/three@0.170.0/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "https://esm.sh/three@0.170.0/examples/jsm/postprocessing/OutputPass.js";
import { LineSegments2 } from "https://esm.sh/three@0.170.0/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "https://esm.sh/three@0.170.0/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "https://esm.sh/three@0.170.0/examples/jsm/lines/LineMaterial.js";
import { SVGLoader } from "https://esm.sh/three@0.170.0/examples/jsm/loaders/SVGLoader.js";

/* ================================================================ setup */
const html = document.documentElement;
const canvas = document.getElementById("stage");
const narrow = () => innerWidth < 761;
const coarse = matchMedia("(pointer: coarse)").matches;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const ease2 = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const band = (p, a, b) => clamp((p - a) / (b - a));
const hump = (p, a, b, c, d) => band(p, a, b) * (1 - band(p, c, d));

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  if (!renderer.getContext()) throw new Error("no gl");
} catch (error) {
  html.classList.add("stage-off");
  throw error;
}
const software = /swiftshader|llvmpipe|software/i.test((() => {
  const gl = renderer.getContext();
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "";
})());
const DPR = Math.min(devicePixelRatio || 1, software ? 1 : coarse ? 2 : 1.75);
renderer.setPixelRatio(DPR);
renderer.setClearColor(0x000000, 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const paper = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 80);
const paperCam = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
paperCam.position.set(0, 0, 9);

/* ================================================================ helpers */
const loader = new THREE.TextureLoader();
loader.setCrossOrigin("anonymous");
const texCache = new Map();
function texture(url) {
  if (!url) return Promise.resolve(null);
  if (texCache.has(url)) return texCache.get(url);
  const job = new Promise((resolve) => loader.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; resolve(t); }, undefined, () => resolve(null)));
  texCache.set(url, job);
  return job;
}
function textCanvas(text, font, px, pad = 0.08) {
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  g.font = font.replace("PX", px);
  const w = Math.ceil(g.measureText(text).width + px * pad * 2);
  c.width = Math.min(4096, w);
  c.height = Math.ceil(px * 1.25);
  const k = c.width / w;
  g.scale(k, k);
  g.font = font.replace("PX", px);
  g.fillStyle = "#fff";
  g.textBaseline = "middle";
  g.fillText(text, px * pad, c.height / k / 2 + px * 0.04);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { tex: t, aspect: c.width / c.height };
}
function typeTexture(word, font) {
  const c = document.createElement("canvas");
  c.width = 2048; c.height = 1024;
  const g = c.getContext("2d");
  g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#fff"; g.font = font;
  const ww = g.measureText(word + " ").width;
  for (let row = 0; row < 3; row++) for (let x = -(row % 2) * ww * 0.5; x < c.width; x += ww) g.fillText(word, x, 300 + row * 340);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const blank = new THREE.DataTexture(new Uint8Array([14, 16, 20, 255]), 1, 1);
blank.needsUpdate = true;

/* ================================================================ studio env (for glass) */
const pmrem = new THREE.PMREMGenerator(renderer);
const softboxes = (target, k = 1) => {
  const box = (w, h, x, y, z, s, tint = [1, 1.02, 1.06]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(s * k * tint[0], s * k * tint[1], s * k * tint[2]), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); target.add(m);
  };
  box(14, 3, 0, 8, 1, 5); box(2.2, 10, -8, 1, 3, 4); box(2, 10, 8, 0, 1, 3); box(14, 0.8, 0, -3, 9, 2.2);
  box(0.8, 14, -3.5, 0, 9, 2.4); box(8, 4, 0, 2, -9, 1.6); box(5, 0.6, 4, 5, 6, 6); box(1, 8, 4, 0, 9, 2); box(2, 0.4, 5, -5, 6, 2.5, [1, 0.55, 0.3]);
};
const studio = (() => { const env = new THREE.Scene(); softboxes(env); return pmrem.fromScene(env, 0.02).texture; })();

/* ================================================================ room */
const R = 10, COLS = 46, ROWH = 0.95;
const room = {
  uTime: { value: 0 }, uLit: { value: 0 }, uImg: { value: 0 }, uCover: { value: 0 }, uSwap: { value: 0 }, uType: { value: 1 }, uTypeMix: { value: 0 },
  uBright: { value: 1 }, uFlicker: { value: 1 }, uGrid: { value: 0 }, uScroll: { value: 0 }, uWave: { value: 2 },
  uTint: { value: new THREE.Color(0.4, 0.76, 0.9) },
  tType: { value: null }, tType2: { value: null }, tImg: { value: blank }, tImgB: { value: blank },
};
const roomMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: room,
  vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform float uTime, uLit, uImg, uCover, uSwap, uType, uTypeMix, uBright, uFlicker, uGrid, uScroll, uWave;
    uniform vec3 uTint; uniform sampler2D tType, tType2, tImg, tImgB; varying vec3 vPos;
    #define PI 3.14159265
    const float COLS = ${COLS.toFixed(1)}; const float ROWH = ${ROWH.toFixed(3)};
    float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
    float lineAA(float d, float w){ float f = fwidth(d); return 1.0 - smoothstep(w-f, w+f, d); }
    vec3 pick(vec2 uv, float lod, float sw){ return mix(texture2D(tImg, uv, lod).rgb, texture2D(tImgB, uv, lod).rgb, sw); }
    void main(){
      float th = atan(vPos.x, -vPos.z);
      float y = vPos.y + uScroll;
      vec2 g = vec2(th/(2.0*PI)*COLS, y/ROWH);
      vec2 cell = floor(g); vec2 f = fract(g);
      float split = step(hash(cell + 7.13), 0.08);
      vec2 sub = floor(f*2.0)*split; f = mix(f, fract(f*2.0), split);
      float sz = mix(1.0, 0.5, split);
      vec2 id = cell*2.0 + sub;
      float h1 = hash(id*1.37 + 3.1), h2 = hash(id*2.71 + 9.4);
      vec2 e = min(f, 1.0-f)*vec2(1.4,1.0)*sz;
      float edge = min(e.x, e.y);
      float body = smoothstep(0.008, 0.02, edge);
      float inner = smoothstep(0.0, 0.35*sz, edge);
      vec2 led = fract(g*vec2(34.0,26.0));
      float mesh = 0.72 + 0.28*smoothstep(0.0,0.3,min(led.x,led.y));
      float moire = 0.86 + 0.14*sin((g.y*9.0 + sin(g.x*0.9 + h1*6.0 + uTime*0.35)*1.6)*PI);
      float fall = exp(-pow(vPos.y/5.2, 2.0));
      float horizon = 0.7 + 0.3*exp(-pow(vPos.y/2.2, 2.0));
      float focus = exp(-th*th*2.2 - vPos.y*vPos.y*0.05);
      float sw = smoothstep(h2*0.8, h2*0.8 + 0.2, uSwap);

      vec2 tuv = vec2(th/(2.0*PI)*4.0, y/8.5 + 0.1);
      float type = mix(texture2D(tType, tuv).r, texture2D(tType2, tuv).r, uTypeMix);
      vec3 dark = vec3(0.012,0.014,0.016)*mesh + vec3(0.024,0.027,0.03)*type*uType*(0.6+0.4*inner);
      dark *= 0.65 + 0.7*h2;
      dark += uTint*(0.035 + 0.11*step(0.9,h1))*exp(-th*th*9.0 - vPos.y*vPos.y*0.09)*mesh*(1.0-uGrid);
      dark *= 1.0 - uGrid*0.7;

      vec3 lit = uTint*1.6*(0.5+0.7*h1)*mesh*moire*(0.45+0.55*inner)*horizon*(0.25+0.75*focus);

      // blurred work colours, one block per panel
      vec2 c = cell + mix(vec2(0.5), (sub+0.5)*0.5, split);
      float wy = vPos.y;
      vec3 img = pick(clamp(vec2(c.x/13.0 + 0.5, 0.5 + wy/8.0), 0.02, 0.98), 4.0, sw);
      img = pow(img, vec3(1.25))*(0.45+0.6*h1)*mesh*moire*0.55*horizon*(0.35+0.65*exp(-th*th*2.5));

      // LED wall: one huge sharp cover across the centre, full covers on the outer panels
      vec2 big = vec2(g.x/11.0 + 0.5, wy/9.4 + 0.5);
      float inBig = step(abs(g.x), 5.5)*step(abs(wy), 4.7);
      vec2 small = (f - 0.5)*vec2(1.0, 1.0/1.4*sz/sz) + 0.5;
      vec3 cov = mix(pick(clamp(small, 0.0, 1.0), 0.5, sw)*0.42, pick(clamp(big, 0.0, 1.0), 0.0, sw)*1.05, inBig);
      cov = pow(cov, vec3(1.05))*mesh*(0.92 + 0.08*moire)*(0.8 + 0.4*h1*(1.0-inBig))*horizon*(0.6 + 0.5*exp(-th*th*1.2))*1.15;

      float dl = h2*0.75;
      float on = smoothstep(dl, dl+0.25, uLit);
      // the intro: panels switch on in a ring that spreads out from behind the emblem, then settle back
      float wd = clamp(abs(th)/PI*0.8 + abs(vPos.y)/13.0*0.4 + h1*0.06, 0.0, 1.0);
      on = max(on, smoothstep(wd, wd + 0.05, uWave)*(1.0 - smoothstep(wd + 0.07, wd + 0.26, uWave))*(0.3 + 0.4*h2));
      float fl = step(0.45, hash(id + floor(uTime*24.0)));
      on *= mix(1.0, fl, uFlicker*(1.0 - abs(on*2.0-1.0)));
      float im = smoothstep(dl, dl+0.25, uImg);
      float cv = smoothstep(dl, dl+0.25, uCover);
      vec3 col = mix(dark, lit, on);
      col = mix(col, img, im);
      col = mix(col, cov, cv);
      col *= body;

      vec2 gd = abs(fract(g*4.0) - 0.5);
      float fine = max(lineAA(0.5-gd.x, 0.02), lineAA(0.5-gd.y, 0.02));
      col += vec3(0.6,0.7,0.75)*fine*(0.035 + uGrid*0.05)*(1.0 - on*0.6)*(1.0 - cv*0.8);
      vec2 cf = abs(fract(g/2.0 + 0.5) - 0.5)*vec2(2.8, 2.0);
      float arm = mix(0.1, 0.16, uGrid);
      float cross = lineAA(cf.x, 0.012)*step(cf.y, arm) + lineAA(cf.y, 0.012)*step(cf.x, arm*1.4);
      col += vec3(0.8,0.9,0.95)*min(cross,1.0)*(0.35 + uGrid*0.25)*(1.0 - cv*0.7);
      col *= fall*uBright;
      gl_FragColor = vec4(col, 1.0);
    }`,
});
const roomGeo = new THREE.CylinderGeometry(R, R, 26, 256, 64, true);
scene.add(new THREE.Mesh(roomGeo, roomMat));

/* ================================================================ reflections: the room + softboxes, seen by chrome */
const envScene = new THREE.Scene();
envScene.add(new THREE.Mesh(roomGeo, roomMat));
softboxes(envScene, 0.55);
const envRT = new THREE.WebGLCubeRenderTarget(coarse || software ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
const cubeCam = new THREE.CubeCamera(0.05, 60, envRT);
envScene.add(cubeCam);
let envFrame = 0;
function updateEnv(force) {
  envFrame++;
  if (!force && envFrame % (coarse || software ? 8 : 4)) return;
  cubeCam.position.copy(mark.position);
  cubeCam.update(renderer, envScene);
  envRT.texture.needsPMREMUpdate = true;
}

/* ================================================================ the mark: chrome */
const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.07, envMap: envRT.texture, envMapIntensity: 1.25, emissive: 0xffffff, emissiveIntensity: 0 });
const sweep = { uSweep: { value: -9 }, uSweepA: { value: 0 } };
chrome.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, sweep);
  sh.fragmentShader = sh.fragmentShader
    .replace("void main() {", "uniform float uSweep, uSweepA;\nvoid main() {")
    .replace("#include <opaque_fragment>", `
      // a tall softbox carried across in front of the emblem: its reflection runs along every bevel
      vec3 rv = reflect(-normalize(vViewPosition), normalize(normal));
      float bar = exp(-pow((rv.x - uSweep)/0.085, 2.0))*smoothstep(-0.25, 0.3, rv.z)*smoothstep(-0.9, -0.35, rv.y)*(1.0 - smoothstep(0.5, 0.92, rv.y));
      outgoingLight += vec3(1.0, 0.985, 0.96)*bar*uSweepA;
      #include <opaque_fragment>`);
};
chrome.customProgramCacheKey = () => "take-chrome-sweep";
const mark = new THREE.Group();
scene.add(mark);
async function loadMark(url) {
  const res = await fetch(url);
  let buf;
  if (/\.txt$/.test(url)) {
    const raw = atob((await res.text()).trim());
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    buf = bytes.buffer;
  } else buf = await res.arrayBuffer();
  const dv = new DataView(buf);
  const nv = dv.getUint32(0, true), nt = dv.getUint32(4, true), zmax = dv.getFloat32(8, true);
  let o = 12;
  const xy = new Int16Array(buf, o, nv * 2); o += nv * 4;
  const zz = new Uint16Array(buf, o, nv); o += nv * 2;
  const nn = new Int8Array(buf, o, nv * 3); o += nv * 3; if (o % 2) o += 1;
  const idx = new Uint16Array(buf, o, nt * 3);
  const pos = new Float32Array(nv * 6), nor = new Float32Array(nv * 6), ind = new Uint32Array(nt * 6);
  const back = 0.6;
  for (let i = 0; i < nv; i++) {
    const x = xy[i * 2] / 32767, y = xy[i * 2 + 1] / 32767, z = (zz[i] / 65535) * zmax;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    pos[(nv + i) * 3] = x; pos[(nv + i) * 3 + 1] = y; pos[(nv + i) * 3 + 2] = -z * back;
    const a = nn[i * 3] / 127, b = nn[i * 3 + 1] / 127, c = nn[i * 3 + 2] / 127;
    nor[i * 3] = a; nor[i * 3 + 1] = b; nor[i * 3 + 2] = c;
    const l = Math.hypot(a * back, b * back, c) || 1;
    nor[(nv + i) * 3] = (a * back) / l; nor[(nv + i) * 3 + 1] = (b * back) / l; nor[(nv + i) * 3 + 2] = -c / l;
  }
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    ind[t * 3] = a; ind[t * 3 + 1] = b; ind[t * 3 + 2] = c;
    ind[(nt + t) * 3] = nv + a; ind[(nt + t) * 3 + 1] = nv + c; ind[(nt + t) * 3 + 2] = nv + b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(ind, 1));
  mark.add(new THREE.Mesh(g, chrome));
}

/* ================================================================ Skell emblem: glass */
const glass = new THREE.MeshPhysicalMaterial({
  color: 0xffffff, metalness: 0, roughness: 0.03, transmission: 1, thickness: 1.0, ior: 1.5, dispersion: 7,
  envMap: studio, envMapIntensity: 1.6, attenuationColor: new THREE.Color(0.82, 0.9, 1), attenuationDistance: 2.6,
  clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide,
});
const skellMesh = new THREE.Group();
skellMesh.visible = false;
scene.add(skellMesh);
function buildSkell() {
  const node = document.getElementById("skellPath");
  if (!node) return;
  const data = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${node.getAttribute("d")}"/></svg>`);
  const shapes = SVGLoader.createShapes(data.paths[0]);
  const geo = new THREE.ExtrudeGeometry(shapes, { depth: 16, bevelEnabled: true, bevelThickness: 5, bevelSize: 3, bevelSegments: 6, curveSegments: 8 });
  geo.center();
  geo.scale(0.0095, -0.0095, 0.0095);
  geo.computeVertexNormals();
  skellMesh.add(new THREE.Mesh(geo, glass));
}

/* ================================================================ type planes */
const planes = {};
function plane(name, text, font, px, color = 1) {
  const { tex, aspect } = textCanvas(text, font, px);
  const mat = new THREE.ShaderMaterial({
    uniforms: { tMap: { value: tex }, uColor: { value: color }, uGlitch: { value: 0 }, uTime: { value: 0 }, uFade: { value: 1 }, uScan: { value: -1 }, uResY: { value: 1 } },
    transparent: true, depthWrite: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tMap; uniform float uColor, uGlitch, uTime, uFade, uScan, uResY; varying vec2 vUv;
      float hash(float n){ return fract(sin(n)*43758.5453); }
      void main(){
        // shown only above the scan line while it passes (uScan < 0: shown whole)
        float sy = gl_FragCoord.y/uResY;
        if (uScan > -0.5 && sy < uScan) discard;
        float hotEdge = uScan > -0.5 ? exp(-pow((sy - uScan)*uResY/7.0, 2.0)) : 0.0;
        vec2 uv = vUv;
        float row = floor(uv.y*14.0);
        uv.x += (hash(row + floor(uTime*12.0)) - 0.5)*0.25*uGlitch*step(0.55, hash(row*7.1 + floor(uTime*8.0)));
        float s = 0.012*uGlitch + 0.002;
        float r = texture2D(tMap, uv + vec2(s,0.0)).a, g = texture2D(tMap, uv).a, b = texture2D(tMap, uv - vec2(s,0.0)).a;
        float a = max(max(r,g),b);
        float cut = hash(floor(uv.y*60.0) + floor(uTime*30.0)) < uGlitch*0.25 ? 0.0 : 1.0;
        if (a*cut < 0.5 || uFade < hash(floor(vUv.x*40.0) + floor(vUv.y*9.0)*40.0)) discard;
        gl_FragColor = vec4(vec3(r,g,b)*uColor + vec3(1.0, 0.5, 0.22)*hotEdge*1.6, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(aspect, 1), mat);
  m.userData.aspect = aspect;
  m.visible = false;
  m.renderOrder = 5;
  scene.add(m);
  planes[name] = m;
  return m;
}

/* ================================================================ curved glass screens */
function bend(geo, radius) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), a = x / radius;
    p.setX(i, Math.sin(a) * (radius - z));
    p.setZ(i, -(radius - Math.cos(a) * (radius - z)));
  }
  geo.computeVertexNormals();
  return geo;
}
const edgeGlass = new THREE.MeshPhysicalMaterial({
  color: 0xffffff, metalness: 0, roughness: 0.04, transmission: 1, thickness: 0.25, ior: 1.45, dispersion: 4,
  envMap: studio, envMapIntensity: 1.4, clearcoat: 1, clearcoatRoughness: 0.03,
});
const backMat = new THREE.MeshStandardMaterial({ color: 0x06080a, metalness: 0.6, roughness: 0.25, envMap: studio, envMapIntensity: 0.6 });
function screenMat(aspect) {
  return new THREE.ShaderMaterial({
    uniforms: { tMap: { value: blank }, uAspect: { value: aspect }, uTexAspect: { value: 1 }, uFocus: { value: 1 }, uSmear: { value: 0 }, uFade: { value: 1 }, uTime: { value: 0 }, uRim: { value: 0.4 },
      uLift: { value: 1 }, uToe: { value: 0 }, uPop: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vView;
      void main(){ vUv = uv; vec4 wp = modelMatrix*vec4(position,1.0); vN = normalize(mat3(modelMatrix)*normal); vView = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tMap; uniform float uAspect, uTexAspect, uFocus, uSmear, uFade, uTime, uRim, uLift, uToe, uPop; varying vec2 vUv; varying vec3 vN; varying vec3 vView;
      vec2 cover(vec2 uv){ vec2 s = uAspect > uTexAspect ? vec2(1.0, uTexAspect/uAspect) : vec2(uAspect/uTexAspect, 1.0); return (uv-0.5)*s + 0.5; }
      void main(){
        vec2 d = vUv - 0.5;
        float r2 = dot(d*vec2(uAspect,1.0), d*vec2(uAspect,1.0));
        vec2 lens = d*(1.0 - 0.07*r2);
        float sp = 0.003 + 0.012*r2 + uSmear*0.02;
        vec3 col;
        col.r = texture2D(tMap, cover(0.5 + lens*(1.0+sp) + vec2(uSmear*0.03,0.0))).r;
        col.g = texture2D(tMap, cover(0.5 + lens)).g;
        col.b = texture2D(tMap, cover(0.5 + lens*(1.0-sp) - vec2(uSmear*0.03,0.0))).b;
        // each picture's own exposure (measured when it loads): dark ones are lifted, deep shadows keep their form
        vec3 pc = pow(max(col, vec3(0.0)), vec3(1.0/2.2));
        pc = pow(pc, vec3(uLift));
        pc = mix(pc, pow(pc, vec3(0.55)), uToe*(1.0 - pc)*(1.0 - pc));
        pc = mix(pc, pc*pc*(3.0 - 2.0*pc), uPop);
        col = pow(pc, vec3(2.2));
        float vig = smoothstep(0.95, 0.25, length(d*vec2(1.0,1.25))*1.25);
        col *= mix(0.6, 1.0, vig);
        float fres = pow(1.0 - max(dot(normalize(vN), normalize(vView)), 0.0), 3.0);
        float streak = smoothstep(0.18, 0.0, abs(vUv.x - vUv.y*0.4 - 0.18 - sin(uTime*0.2)*0.05))*0.07 + smoothstep(0.05, 0.0, abs(vUv.x - vUv.y*0.4 - 0.38))*0.04;
        col += vec3(0.9,0.95,1.0)*(fres*uRim + streak*uRim*2.5);
        col *= mix(0.22, 1.15, uFocus)*uFade;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}
function makeScreen(w, h, radius, depth = 0.07, edge = edgeGlass) {
  const mat = screenMat(w / h);
  const g = new THREE.Group();
  const side = edge === edgeGlass ? backMat : edge;
  const face = new THREE.Mesh(bend(new THREE.BoxGeometry(w, h, 0.004, 48, 1, 1), radius), [side, side, side, side, mat, side]);
  const slab = new THREE.Mesh(bend(new THREE.BoxGeometry(w * (edge === edgeGlass ? 1.012 : 1.0), h * (edge === edgeGlass ? 1.02 : 1.0), depth, 48, 1, 1), radius), edge);
  slab.position.z = -depth * 0.5 - 0.004;
  g.add(slab, face);
  g.userData.mat = mat;
  g.userData.face = face;
  g.visible = false;
  scene.add(g);
  return g;
}
function setScreenTex(m, t, look) {
  const u = m.userData.mat.uniforms;
  u.tMap.value = t || blank;
  u.uTexAspect.value = t && t.image ? t.image.width / t.image.height : 1;
  u.uLift.value = look ? look.lift : 1; u.uToe.value = look ? look.toe : 0; u.uPop.value = look ? look.pop : 0;
}
// how a picture should be exposed on a screen: measured from the picture itself (median, shadows, contrast)
function imageLook(t) {
  const look = { lift: 1, toe: 0, pop: 0 };
  try {
    const img = t.image, w = 64, h = Math.max(1, Math.round((64 * img.height) / img.width));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, L = new Float32Array(w * h);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) L[j] = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    L.sort();
    const at = (q) => L[Math.min(L.length - 1, Math.floor(L.length * q))];
    const med = Math.max(0.02, at(0.5)), low = at(0.2), high = at(0.98);
    look.lift = clamp(Math.log(0.4) / Math.log(med), 0.62, 1);
    look.toe = clamp((0.14 - low) / 0.14) * 0.5;
    look.pop = clamp((0.55 - (high - low)) / 0.55) * 0.35;
  } catch { /* a picture that can't be read keeps the neutral look */ }
  return look;
}
// a song without artwork still gets a sleeve: its title set in the page's type, never a grey square
function sleeve(title, artist) {
  const c = document.createElement("canvas"); c.width = c.height = 1024;
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 1024, 1024);
  g.addColorStop(0, "#161a1d"); g.addColorStop(1, "#040506");
  x.fillStyle = g; x.fillRect(0, 0, 1024, 1024);
  x.strokeStyle = "rgba(255,255,255,0.04)"; x.lineWidth = 2;
  for (let r = 70; r < 760; r += 16) { x.beginPath(); x.arc(790, 240, r, 0, Math.PI * 2); x.stroke(); }
  x.fillStyle = "#ff5a1f"; x.fillRect(84, 600, 76, 6);
  x.fillStyle = "#e8ecee"; x.font = '400 62px "Michroma", sans-serif'; x.textBaseline = "top";
  const words = String(title || "").toUpperCase().split(/\s+/), lines = [];
  let line = "";
  for (const word of words) { const next = line ? `${line} ${word}` : word; if (x.measureText(next).width > 860 && line) { lines.push(line); line = word; } else line = next; }
  if (line) lines.push(line);
  lines.slice(0, 3).forEach((l, i) => x.fillText(l, 84, 640 + i * 84));
  x.fillStyle = "rgba(232,236,238,0.55)"; x.font = '400 30px "Geist Mono", monospace';
  x.fillText(String(artist || "").slice(0, 48), 84, 920);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const lists = { skell: [], playing: [], listening: [] };
const screens = { playing: [], skell: [] };

/* ================================================================ paper world: contour slices of the mark */
const paperBg = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShaderMaterial({
  uniforms: { uScroll: { value: 0 } },
  vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    varying vec2 vP; uniform float uScroll;
    float lineAA(float d, float w){ float f = fwidth(d); return 1.0 - smoothstep(w-f, w+f, d); }
    void main(){
      vec2 g = (vP + vec2(0.0, uScroll))/0.6;
      vec2 cf = abs(fract(g+0.5)-0.5);
      float cross = lineAA(cf.x,0.008)*step(cf.y,0.07) + lineAA(cf.y,0.008)*step(cf.x,0.07);
      vec2 fg = abs(fract(g*0.5)-0.5);
      float fine = max(lineAA(0.5-fg.x,0.004), lineAA(0.5-fg.y,0.004));
      gl_FragColor = vec4(vec3(0.885,0.912,0.928) - vec3(0.16)*min(cross,1.0) - vec3(0.022)*fine, 1.0);
    }`,
}));
paperBg.position.z = -6;
paper.add(paperBg);
const drawing = new THREE.Group();
paper.add(drawing);
const inks = [];
const lineMat = (color, width) => { const m = new LineMaterial({ color, linewidth: width, worldUnits: false }); inks.push(m); return m; };
const ink = lineMat(new THREE.Color(0.06, 0.07, 0.08), 1.7);
const inkSoft = lineMat(new THREE.Color(0.42, 0.45, 0.47), 1.1);
const inkHot = lineMat(new THREE.Color(1.0, 0.25, 0.05), 1.5);
const slices = [];
async function loadSlices(url) {
  const levels = await (await fetch(url)).json();
  levels.forEach((lv, i) => {
    const seg = [];
    lv.lines.forEach((pts) => { for (let k = 0; k + 3 < pts.length; k += 2) seg.push(pts[k], pts[k + 1], 0, pts[k + 2], pts[k + 3], 0); });
    const geo = new LineSegmentsGeometry().setPositions(seg);
    const mat = i === 0 ? ink : i === 1 ? inkHot : inkSoft;
    const front = new LineSegments2(geo, mat);
    front.userData = { z: lv.z, i };
    drawing.add(front);
    slices.push(front);
    if (i !== 0) return;
    const backL = new LineSegments2(geo, inkSoft);
    backL.userData = { z: -0.07, i: -1 };
    drawing.add(backL);
    slices.push(backL);
  });
  const axis = [];
  for (let z = -2.6; z < 2.6; z += 0.24) axis.push(0.05, 0.27, z, 0.05, 0.27, z + 0.14);
  const ax = new LineSegments2(new LineSegmentsGeometry().setPositions(axis), inkSoft);
  ax.userData = { axis: true };
  drawing.add(ax);
}
function setDrawing(open) {
  // open 0..1: the slices separate along the depth axis like an exploded scan
  slices.forEach((s) => {
    const { z, i } = s.userData;
    s.position.z = z + (i || 0) * open * 0.55;
  });
}

/* ================================================================ Skell: the captures, a constellation in depth
   The visitor moves forward through it (a dolly of the whole group). Under a forward move every point
   on screen travels straight away from the centre, so a capture that starts inside its own quarter of
   the screen (landscape) or above the centre and above the next one (portrait) can never run into
   another one, the caption, or the next capture: the layout is collision-free by construction. */
const skellRig = new THREE.Group();
scene.add(skellRig);
const edgeSmoke = new THREE.MeshStandardMaterial({ color: 0x050608, metalness: 0.6, roughness: 0.55, envMap: studio, envMapIntensity: 0.1 });
const SK = { L: null, key: "", focus: -1, b: 0, bFrom: 0, bTo: 0, bT0: 0, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fromPos: new THREE.Vector3(), fromQuat: new THREE.Quaternion(), toPos: new THREE.Vector3(), toQuat: new THREE.Quaternion(), fT0: -9, hover: -1, openY: 0, lastNow: 0 };
const SK_Q = { start: 0.3, end: 0.88 };
function skellLayout(n, aspect, tanH) {
  const ky = tanH, kx = tanH * aspect, portrait = aspect < 0.95;
  const Y0 = portrait ? -0.17 : 0;
  const sp = 1.9, dh = 3.2, items = [];
  for (let i = 0; i < n; i++) items.push({ P: sp * (i + 0.55) });
  if (!portrait) {
    // three streams: upper right, upper left, lower right; the caption owns the lower left
    const streams = [
      { sx: 1, sy: 1, cx: 0.53, cy: 0.47, ry: -0.3, rx: 0.07, w: 0.8 },
      { sx: -1, sy: 1, cx: 0.56, cy: 0.5, ry: 0.36, rx: 0.05, w: 0.72 },
      { sx: 1, sy: -1, cx: 0.5, cy: 0.47, ry: -0.24, rx: -0.09, w: 0.84 },
    ];
    items.forEach((it, i) => {
      const st = streams[i % 3];
      let wN = st.w;
      let s = (wN * kx * dh) / 1.6;
      let hN = (0.9 * s) / (ky * dh);
      if (hN > 0.82) { s *= 0.82 / hN; wN *= 0.82 / hN; hN = 0.82; }
      const cx = Math.min(Math.max(st.cx, wN / 2 + 0.07), 0.97 - wN / 2);
      const cy = Math.min(Math.max(st.cy, hN / 2 + 0.07), 0.9 - hN / 2);
      Object.assign(it, { s, rx: st.rx, ry: st.ry, x: st.sx * cx * kx * dh, y: st.sy * cy * ky * dh, d0: dh + it.P });
      it.vis0 = i < 3 ? 0 : items[i - 3].vis1 - 0.2;
    });
  } else {
    // a rising column: the nearer a capture, the higher it sits, so each one leaves upwards before the next arrives.
    // The travel aims a little below the centre (y0), just above the caption, so the column can use the middle of the screen.
    const off = [-0.1, 0.12, -0.06, 0.09, -0.08, 0.06], wv = [0.76, 0.72, 0.8, 0.74, 0.78, 0.72], ryv = [0.14, -0.16, 0.1, -0.12, 0.15, -0.1], rxv = [0.08, -0.06, 0.07, -0.05, 0.06, -0.07];
    items.forEach((it, i) => {
      const wN = wv[i % 6] * 2;
      const s = (wN * kx * dh) / 1.6;
      Object.assign(it, { s, rx: rxv[i % 6], ry: ryv[i % 6], x: off[i % 6] * kx * dh, d0: dh + it.P, h: 0.9 * s });
      it.vis0 = i === 0 ? 0 : items[i - 1].P - 0.25;
    });
    for (let i = n - 1; i >= 0; i--) {
      const it = items[i];
      // y is measured from the line the travel aims at (relative coordinates)
      let y = (0.2 - Y0) * ky * dh;
      y = Math.max(y, it.h / 2 + 0.05 * ky * it.d0);
      const nx = items[i + 1];
      if (nx) {
        const D = nx.vis0;
        const top = (nx.yr + nx.h / 2) / (ky * (nx.d0 - D));
        y = Math.max(y, it.h / 2 + (top + 0.06) * ky * (it.d0 - D));
      }
      it.yr = y;
      it.y = y + Y0 * ky * it.d0;
    }
  }
  // when each capture has left the frame (its inner edge crosses the border)
  items.forEach((it) => {
    const w = 1.6 * it.s, h = 0.9 * it.s;
    const yr = it.yr !== undefined ? it.yr : it.y;
    const xin = Math.max(0, Math.abs(it.x) - w / 2), yin = Math.max(0, Math.abs(yr) - h / 2);
    const dExit = Math.max(xin / kx, yin / (ky * (yr > 0 ? 1 - Y0 : 1 + Y0)), 0.7);
    it.vis1 = it.d0 - dExit;
    it.pos = new THREE.Vector3(it.x, it.y, -it.d0);
    it.quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(it.rx, it.ry, 0));
  });
  // scroll → distance travelled: a short hold on each capture, then onwards; the exit throws the rest out of frame
  const keys = [[SK_Q.start, 0], [SK_Q.start + 0.03, 0.05]];
  items.forEach((it, i) => {
    const q = SK_Q.start + 0.03 + ((SK_Q.end - SK_Q.start - 0.03) * (i + 0.5)) / n;
    keys.push([q - 0.03, it.P - 0.12], [q + 0.03, it.P + 0.12]);
  });
  keys.push([SK_Q.end, items[n - 1].P + 0.4]);
  const Dexit = Math.max(...items.map((it) => it.vis1)) + 0.6;
  return { items, keys, Dexit, portrait, kx, ky, y0: Y0 };
}
function skellD(q, L) {
  const K = L.keys;
  if (q <= K[0][0]) return 0;
  const last = K[K.length - 1];
  if (q >= last[0]) { const u = clamp((q - last[0]) / (0.97 - last[0])); return last[1] + (L.Dexit - last[1]) * u * u; }
  let i = 0;
  while (i < K.length - 2 && q > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1];
  const u = clamp((q - a[0]) / (b[0] - a[0]));
  return a[1] + (b[1] - a[1]) * u * u * (3 - 2 * u);
}
const easeIO = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/* ================================================================ post */
class MixPass extends Pass {
  constructor() {
    super();
    const opts = { type: THREE.HalfFloatType, samples: coarse || software ? 0 : 4 };
    this.a = new THREE.WebGLRenderTarget(1, 1, opts);
    this.b = new THREE.WebGLRenderTarget(1, 1, opts);
    this.c = new THREE.WebGLRenderTarget(1, 1, opts);
    this.uniforms = {
      tDark: { value: this.a.texture }, tLight: { value: this.b.texture }, tRoom: { value: this.c.texture }, uRoom: { value: 0 }, uWipe: { value: 0 }, uRings: { value: 0 },
      uScanY: { value: 0.5 }, uScanA: { value: 0 }, uResY: { value: 1 },
      uTime: { value: 0 }, uAspect: { value: 1 }, uPointer: { value: new THREE.Vector3(0.5, 0.5, 0) },
    };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.0,1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDark, tLight, tRoom; uniform float uWipe, uRings, uTime, uAspect, uRoom, uScanY, uScanA, uResY; uniform vec3 uPointer; varying vec2 vUv;
        void main(){
          vec2 uv = vUv;
          vec2 pd = (uv - uPointer.xy)*vec2(uAspect,1.0);
          float pl = exp(-dot(pd,pd)*22.0)*uPointer.z;
          uv -= pd/vec2(uAspect,1.0)*pl*0.08;
          float x = (uv.x - 0.5)*2.0;
          float front = uWipe*1.45 - 0.22 - 0.16*x*x;
          float d = uv.y - front;
          float band = exp(-d*d*900.0);
          vec2 suv = uv + vec2(0.0, band*0.04*sign(d));
          vec3 dark = texture2D(tDark, suv).rgb;
          vec3 light = texture2D(tLight, suv + vec2(0.0, -band*0.03)).rgb;
          vec3 col = mix(dark, light, smoothstep(0.004, -0.004, d));
          col += vec3(1.0)*band*0.35*step(0.001, uWipe)*step(uWipe, 0.999);
          if (uRings > 0.0) {
            vec2 c = (uv - 0.5)*vec2(uAspect,1.0);
            float r = length(c), a = atan(c.y, c.x);
            float zoom = uRings*uRings*26.0;
            vec3 st;
            for (int i = 0; i < 3; i++) {
              float o = float(i)*0.0022*(0.4 + uRings);
              st[i] = smoothstep(-0.15, 0.15, sin((log(r + 0.03 + o)*6.0 - zoom + sin(a*3.0 + uRings*6.0)*0.18*uRings)*3.14159));
            }
            float show = smoothstep(0.0, 0.25, uRings)*(1.0 - smoothstep(0.75, 1.0, uRings));
            vec3 base = mix(col, dark, smoothstep(0.55, 0.95, uRings));
            float mask = clamp((1.0 - r*1.6) + uRings*1.8 - 0.6, 0.0, 1.0);
            col = mix(base, mix(vec3(0.02), vec3(0.94), st), show*mask);
          }
          if (uRoom > 0.0) col = mix(col, texture2D(tRoom, uv).rgb, uRoom);
          if (uScanA > 0.001) {
            float dy = (vUv.y - uScanY)*uResY;
            float ends = smoothstep(0.0, 0.08, vUv.x)*smoothstep(1.0, 0.92, vUv.x);
            col += vec3(1.0, 0.36, 0.12)*uScanA*ends*(exp(-dy*dy/1.6)*1.4 + exp(-dy*dy/260.0)*0.12);
          }
          gl_FragColor = vec4(col, 1.0);
        }`,
    }));
  }
  setSize(w, h) { this.a.setSize(w, h); this.b.setSize(w, h); this.c.setSize(w, h); }
  render(r, write) {
    const u = this.uniforms;
    if (u.uRoom.value > 0.0005 && house) { r.setRenderTarget(this.c); r.render(house.scene, house.camera); }
    if (u.uRoom.value < 0.9995) { r.setRenderTarget(this.a); r.render(scene, camera); }
    if (u.uWipe.value > 0.0005 || u.uRings.value > 0.0005) { r.setRenderTarget(this.b); r.render(paper, paperCam); }
    r.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.render(r);
  }
}
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
const mixPass = new MixPass();
composer.addPass(mixPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.6, 1.05);
if (!software) composer.addPass(bloom);
const lens = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uAspect: { value: 1 }, uK: { value: 0.22 }, uCA: { value: 1 }, uTime: { value: 0 }, uVig: { value: 1 }, uGrain: { value: 0.03 }, uFade: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.0,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uAspect, uK, uCA, uTime, uVig, uGrain, uFade; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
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
      col.r = texture2D(tDiffuse, barrel(vUv, uK*(1.0+ca*8.0))).r;
      col.g = texture2D(tDiffuse, barrel(vUv, uK)).g;
      col.b = texture2D(tDiffuse, barrel(vUv, uK*(1.0-ca*8.0))).b;
      col *= mix(1.0, smoothstep(1.25, 0.2, length(d*vec2(uAspect*0.9,1.0))*1.35), uVig);
      col += (hash(vUv*1000.0 + uTime) - 0.5)*uGrain*(0.4 + col);
      col *= 1.0 - uFade;
      gl_FragColor = vec4(col, 1.0);
    }`,
});
composer.addPass(lens);
composer.addPass(new OutputPass());

function viewWidthAt(z) { return 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.max(0.5, 4 - z) * camera.aspect; }
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setPixelRatio(DPR);
  composer.setSize(w, h);
  bloom.setSize(Math.round(w * DPR * 0.5), Math.round(h * DPR * 0.5));
  camera.aspect = paperCam.aspect = w / h;
  camera.fov = narrow() ? 56 : 38;
  paperCam.fov = narrow() ? 40 : 28;
  camera.updateProjectionMatrix();
  paperCam.updateProjectionMatrix();
  lens.uniforms.uAspect.value = mixPass.uniforms.uAspect.value = w / h;
  inks.forEach((m) => m.resolution.set(w * DPR, h * DPR));
  if (house) house.resize(w, h);
}

/* ================================================================ scene evaluation */
let house = null, houseLoading = false, pendingRows = null, carBytes = null, roomModule = null;
// the car's file (the heaviest thing on the page) is fetched during the entrance, while the network is idle, so the
// download runs alongside everything the garage needs instead of after it
function prefetchCar() {
  if (carBytes) return carBytes;
  const base = document.querySelector('meta[name="take-assets"]')?.content || "/assets/";
  const file = document.querySelector('meta[name="take-car"]')?.content || "car.glb";
  carBytes = fetch(base + file).then((r) => (r.ok ? (/\.txt$/.test(file) ? r.text() : r.arrayBuffer()) : null)).catch(() => null);
  // the garage's code (and the loaders it imports) comes down at the same time; it only runs once the entrance is over
  if (!roomModule) roomModule = import("./room.js?v=12");
  return carBytes;
}
function loadHouse() {
  if (house || houseLoading || !mark.children[0]) return;
  houseLoading = true;
  const base = document.querySelector('meta[name="take-assets"]')?.content || "/assets/";
  const carFile = document.querySelector('meta[name="take-car"]')?.content || "car.glb";
  const profile = window.takeProfile || {};
  if (!roomModule) roomModule = import("./room.js?v=12");
  roomModule.then(({ createRoom }) => {
    const links = [...(profile.links || []), ...(profile.mail ? [{ label: "mail", handle: profile.mail, href: `mailto:${profile.mail}` }] : [])];
    house = createRoom({
      renderer, coarse, software, calm, markGeometry: mark.children[0].geometry, links, rows: pendingRows || links, mail: profile.mail, timezone: profile.timezone, place: profile.place,
      onLetter: () => document.getElementById("letterOpen")?.click(), carUrl: base + carFile, carData: prefetchCar(), cue: (name, o) => window.takeSound && window.takeSound.play(name, o), skellImage: (profile.project && profile.project.visuals && profile.project.visuals[1]) || "",
    });
    house.resize(innerWidth, innerHeight);
  }).catch((e) => { houseLoading = false; roomModule = null; console.warn("room", e); });
}
const INTRO_MS = 3600;
const S = { intro: 0, introAt: 0, ignited: false, pulse: 0, rig: null, fromGate: false, cues: {}, drag: { x: 0, y: 0, vx: 0, vy: 0, on: false, px: 0, py: 0 }, pointer: { x: 0, y: 0, tx: 0, ty: 0 } };
let flowVel = 0;
const poses = () => {
  const n = narrow();
  return {
    kv: { x: 0, y: n ? 0.34 : 0.1, z: -0.3, s: n ? 0.92 : 0.82, rx: 0.12, ry: -0.35 },
    away: { x: 0, y: n ? 0.9 : 0.6, z: -3.2, s: n ? 0.9 : 0.85, rx: 0.2, ry: 1.2 },
    works: { x: 0, y: n ? 0.6 : 0.3, z: -3.6, s: n ? 1.9 : 1.8, rx: 0.08, ry: 0.25 },
    center: { x: 0, y: n ? 0.18 : 0.05, z: -0.6, s: n ? 1.0 : 0.95, rx: 0.1, ry: -0.2 },
    contact: { x: 0, y: n ? 0.6 : 0.28, z: -0.4, s: n ? 0.78 : 0.62, rx: 0.1, ry: -0.25 },
  };
};
const lerpPose = (a, b, t) => { const o = {}; for (const k in a) o[k] = mix(a[k], b[k], t); return o; };

function evaluate(flow) {
  const P = poses();
  const n = narrow();
  const { name, p } = flow;
  const st = {
    room: { lit: 0, img: 0, cover: 0, swap: 0, type: 1, typeMix: 0, bright: 1, grid: 0, flicker: 1, src: null },
    pose: P.kv, markVis: 1, word: 0, wordY: n ? 0.02 : -0.06, playing: 0, playingGlitch: 0, skellText: 0,
    carousel: -9, skell: null, wipe: 0, rings: 0, open: 0, lensK: 0.22, camZ: 4, camY: 0,
  };
  if (name === "kv") {
    st.word = 1 - band(p, 0.55, 0.95);
    st.pose = { ...P.kv, ry: P.kv.ry + p * 0.9, y: P.kv.y + p * 0.15 };
    st.camZ = 4 + p * 0.5;
    st.wordY += p * 0.22;
    st.room.lit = S.pulse;
  } else if (name === "skell") {
    // a) identity: the room goes dark and SKELL fills the walls, the glass emblem rises
    // b) the visuals float in perspective   c) one visual fills the view
    st.pose = lerpPose({ ...P.kv, ry: P.kv.ry + 0.9, y: P.kv.y + 0.15 }, P.away, ease(band(p, 0, 0.18)));
    st.markVis = 1 - band(p, 0.08, 0.2);
    st.room.typeMix = 1;
    st.room.type = 1.6 * hump(p, 0.02, 0.15, 0.55, 0.7) + 0.4;
    st.room.img = band(p, 0.3, 0.42) * (1 - band(p, 0.86, 0.97)) * 0.34;
    st.room.src = "skell";
    st.room.bright = 1 - hump(p, 0.12, 0.22, 0.4, 0.5) * 0.25;
    st.skell = { p };
    st.camZ = 4.5 - band(p, 0, 0.2) * 0.5;
    // a flatter lens while the captures are on stage, so what is composed is what is seen
    st.lensK = mix(0.22, 0.07, band(p, 0.2, 0.32)) + 0.15 * band(p, 0.9, 1);
  } else if (name === "playingIn") {
    const q = ease(p);
    st.pose = lerpPose(P.away, P.works, q);
    st.pose.ry += q * Math.PI * 2;
    st.markVis = band(p, 0, 0.25);
    st.playing = hump(p, 0.12, 0.36, 0.8, 1);
    st.playingGlitch = 1 - band(p, 0.15, 0.45) + band(p, 0.75, 0.95);
    st.room.lit = hump(p, 0.35, 0.55, 0.6, 0.85);
    st.room.typeMix = 1 - band(p, 0, 0.3);
    st.carousel = -1.5 + band(p, 0.78, 1) * 0.7;
    st.room.img = band(p, 0.86, 1) * 0.6;
    st.room.src = "playing";
  } else if (name === "playing") {
    const count = Math.max(1, lists.playing.length);
    st.pose = P.works;
    st.carousel = -0.8 + p * (count - 1 + 0.8);
    st.room.img = 0.6 + band(p, 0, 0.1) * 0.4;
    st.room.type = 0.4;
    st.room.src = "playing";
  } else if (name === "playingOut") {
    const count = Math.max(1, lists.playing.length);
    st.pose = lerpPose(P.works, P.center, ease(band(p, 0.2, 0.9)));
    st.carousel = count - 1 + band(p, 0, 0.5) * 1.6;
    st.room.img = 1 - band(p, 0, 0.3);
    st.room.src = "playing";
    st.room.lit = hump(p, 0.25, 0.45, 0.7, 0.95);
    st.wipe = band(p, 0.82, 1) * 0.12;
  } else if (name === "break") {
    st.pose = P.center;
    st.wipe = 0.12 + band(p, 0, 0.32) * 0.88;
    st.open = ease(band(p, 0.3, 0.85));
    st.lensK = 0.12;
  } else if (name === "build") {
    st.wipe = 1;
    st.open = 1 - ease(band(p, 0.05, 0.55));
    st.rings = band(p, 0.62, 1);
    st.lensK = 0.12 + st.rings * 0.2;
    st.markVis = 0;
    st.room = { ...st.room, type: 0, grid: 0, bright: 0.9, cover: 1, src: "listening" };
  } else if (name === "listening") {
    st.markVis = 0;
    const count = Math.max(1, lists.listening.length);
    const pos = clamp(p * 1.18 - 0.05) * (count - 1 + 0.001);
    st.room = { ...st.room, type: 0, cover: 1 - band(p, 0.86, 0.98), flicker: 1, swap: ease(clamp((pos % 1 - 0.35) / 0.5)), bright: 1 - band(p, 0.9, 1), src: "listening", index: Math.floor(pos) };
    st.camZ = 3.6 - p * 0.5;
    st.camY = 0.1 + (p - 0.5) * 0.25;
  } else if (name === "room" || name === "links") {
    st.markVis = 0;
    st.room = { ...st.room, type: 0, bright: 0 };
    st.house = { seg: name, p };
    st.lensK = 0.06;
  }
  return st;
}

/* ================================================================ apply */
function setRoomSource(st) {
  const src = st.room.src;
  if (!src) return;
  const list = lists[src];
  if (!list || !list.length) return;
  let i0 = 0, i1 = 0, sw = 0;
  if (src === "playing") {
    const pos = clamp(st.carousel, 0, list.length - 1);
    i0 = Math.floor(pos); i1 = Math.min(list.length - 1, i0 + 1); sw = ease(clamp((pos - i0 - 0.3) / 0.4));
  } else if (src === "skell") {
    const k = SK.focus >= 0 ? SK.focus : st.skell && SK.L ? clamp(skellD(st.skell.p, SK.L) / 1.9 - 0.55, 0, list.length - 1) : 0;
    i0 = Math.floor(k); i1 = Math.min(list.length - 1, i0 + 1); sw = ease(clamp((k - i0 - 0.3) / 0.4));
  } else if (src === "listening") {
    i0 = st.room.index || 0; i1 = Math.min(list.length - 1, i0 + 1); sw = st.room.swap || 0;
  }
  room.tImg.value = (list[i0] && list[i0].texture) || blank;
  room.tImgB.value = (list[i1] && list[i1].texture) || blank;
  room.uSwap.value = sw;
  // the songs changed while the wall is up: the panels flip from the old cover to the new one
  if (src === "listening" && LS.from) {
    const k = clamp((performance.now() - LS.t0) / 1400);
    if (k >= 1) LS.from = null;
    else {
      const old = LS.from[Math.min(i0, LS.from.length - 1)];
      room.tImg.value = (old && old.texture) || room.tImg.value;
      room.tImgB.value = (list[i0] && list[i0].texture) || blank;
      room.uSwap.value = ease(k);
    }
  }
}
// the emblem's pose that matches the intro's drawing exactly: same place and size on screen, facing the visitor.
// It keeps its final size and starts deeper in the room instead, so the move that follows is a push through space.
function solveIntro() {
  const g = mark.children[0] && mark.children[0].geometry;
  if (!g || !S.rig) return null;
  if (!g.boundingBox) g.computeBoundingBox();
  const bb = g.boundingBox, R = S.rig;
  const camZ = 4.35;
  const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const s = poses().kv.s;
  const d = (s * (bb.max.y - bb.min.y)) / (((R.h / innerHeight) * 2) * tanH);
  const cxN = (R.cx / innerWidth) * 2 - 1, cyN = 1 - (R.cy / innerHeight) * 2;
  return { camZ, s, x: cxN * d * tanH * camera.aspect - s * (bb.max.x + bb.min.x) / 2, y: cyN * d * tanH - s * (bb.max.y + bb.min.y) / 2, z: camZ - d - s * bb.max.z };
}
const vTop = new THREE.Vector3(), vBot = new THREE.Vector3();
function apply(st, t) {
  const n = narrow();
  const k = S.intro;
  const t1 = S.ignited ? (performance.now() - S.introAt) / 1000 : 0;
  if (S.ignited && !calm && k < 1 && S.rig && !S.rig.pose) S.rig.pose = solveIntro();
  const R0 = S.ignited && !calm && k < 1 && S.rig && S.rig.pose;
  const q = R0 ? easeIO(clamp((t1 - 0.3) / 2.5)) : 1;
  const r = st.room;
  if (st.skell && SK.b > 0.001) r.img = mix(r.img, 0.5, SK.b);
  room.uLit.value = r.lit; room.uImg.value = r.img; room.uCover.value = r.cover; room.uType.value = r.type; room.uTypeMix.value = r.typeMix;
  room.uBright.value = r.bright * (R0 ? ease(clamp((t1 - 0.7) / 0.75)) : S.ignited || calm ? 1 : 0.0); room.uGrid.value = r.grid;
  room.uWave.value = R0 ? clamp((t1 - 1.05) / 1.6) * 1.45 : 2; room.uFlicker.value = r.flicker; room.uTime.value = t;
  room.uScroll.value = ((window.takeScroll ? window.takeScroll.y : 0) / innerHeight) * 0.35;
  setRoomSource(st);

  // chrome mark: at the start of the entrance it is the drawing (same place, facing the visitor, white-hot); it cools
  // into chrome while a light bar crosses it, turns to show its depth, and comes forward to its place in the room
  const pose = st.pose;
  mark.visible = st.markVis > 0.01;
  const sway = calm ? 0 : Math.sin(t * 0.35) * 0.14;
  if (R0) {
    const arc = Math.sin(Math.PI * q);
    mark.position.set(mix(R0.x, pose.x, q), mix(R0.y, pose.y, q), mix(R0.z, pose.z, q) + arc * 0.2);
    mark.scale.setScalar(mix(R0.s, pose.s, q) * (0.25 + 0.75 * st.markVis));
    mark.rotation.set((pose.rx + S.drag.y + S.pointer.y * 0.12) * q + arc * 0.16, (pose.ry + sway + S.drag.x + S.pointer.x * 0.25) * q - arc * 0.62, Math.sin(t * 0.21) * 0.03 * q);
  } else {
    mark.position.set(pose.x, pose.y, pose.z);
    mark.scale.setScalar(pose.s * (0.25 + 0.75 * st.markVis));
    mark.rotation.set(pose.rx + S.drag.y + S.pointer.y * 0.12, pose.ry + sway + S.drag.x + S.pointer.x * 0.25, Math.sin(t * 0.21) * 0.03);
  }
  chrome.emissiveIntensity = R0 ? 2.4 * (1 - ease(clamp((t1 - 0.2) / 0.95))) : 0;
  sweep.uSweep.value = R0 ? mix(-1.25, 1.25, ease(clamp((t1 - 0.45) / 1.3))) : -9;
  sweep.uSweepA.value = R0 ? 2.2 * hump(t1, 0.45, 0.8, 1.45, 1.8) : 0;
  if (R0 && t1 > 1.05 && !S.cues.glint) { S.cues.glint = true; if (window.takeSound) window.takeSound.play("glint", { pan: 0.2 }); }

  // wordmark
  const w = planes.word;
  if (w) {
    w.visible = st.word > 0.01;
    const h = Math.min((viewWidthAt(0.55) * (n ? 0.9 : 0.58)) / w.userData.aspect, 0.7);
    w.scale.setScalar(h);
    w.position.set(0, st.wordY, 0.55);
    w.material.uniforms.uFade.value = S.ignited || calm ? st.word : 0;
    w.material.uniforms.uGlitch.value = (1 - st.word) * 0.6;
    w.material.uniforms.uTime.value = t;
  }
  const pt = planes.playing;
  if (pt) {
    pt.visible = st.playing > 0.01;
    pt.scale.setScalar(Math.min((viewWidthAt(-0.8) * (n ? 0.94 : 0.7)) / pt.userData.aspect, 1.1));
    pt.position.set(0, n ? 0.7 : 0.42, -0.8);
    pt.material.uniforms.uFade.value = st.playing;
    pt.material.uniforms.uGlitch.value = st.playingGlitch;
    pt.material.uniforms.uTime.value = t;
  }

  // games: curved glass screens on an arc that recedes into the room
  const rc = n ? 3.0 : 3.3, step = n ? 0.4 : 0.4;
  screens.playing.forEach((m, i) => {
    const kk = i - st.carousel;
    const on = st.carousel > -1.6 && Math.abs(kk) < 3.2;
    m.visible = on;
    if (!on) return;
    const a = kk * step;
    const back = Math.abs(kk) * 0.35;
    m.position.set(Math.sin(a) * (rc + back), (n ? 0.3 : 0.08) + Math.abs(kk) * 0.05, 4 - Math.cos(a) * (rc + back));
    m.rotation.set(Math.abs(kk) * -0.04, -a * 1.05 - 0.18 * Math.sign(kk || 1) * Math.min(Math.abs(kk), 1), 0);
    m.scale.setScalar((n ? 0.68 : 1.02) * (1 - Math.min(Math.abs(kk), 2) * 0.04));
    const u = m.userData.mat.uniforms;
    u.uFocus.value = 1 - Math.min(Math.abs(kk), 1.5) * 0.5;
    u.uFade.value = 1 - clamp(Math.abs(kk) - 1.6);
    u.uSmear.value = clamp(Math.abs(flowVel) * 0.002);
    u.uTime.value = t;
  });

  // Skell: the glass emblem, then the captures in depth
  skellMesh.visible = false;
  screens.skell.forEach((m) => (m.visible = false));
  if (!st.skell && SK.focus >= 0) skellClose(true);
  if (st.skell) {
    const q = st.skell.p;
    const show = hump(q, 0.05, 0.16, 0.2, 0.29);
    skellMesh.visible = show > 0.01;
    skellMesh.position.set(n ? 0 : 0.75, (n ? 0.45 : 0.12) + (1 - ease(band(q, 0.05, 0.2))) * -1.2 + ease(band(q, 0.2, 0.3)) * 0.6, -0.2 - ease(band(q, 0.2, 0.3)) * 2.8);
    skellMesh.rotation.set(0.15 + S.pointer.y * 0.15, -0.5 + q * 2.2 + S.pointer.x * 0.3, 0.05);
    skellMesh.scale.setScalar((n ? 0.95 : 0.9) * mix(0.7, 1, show));
    const list = lists.skell;
    const nList = Math.min(list.length, screens.skell.length);
    if (nList) {
      const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const key = `${nList}|${camera.aspect.toFixed(3)}|${camera.fov}`;
      if (key !== SK.key) { SK.key = key; SK.L = skellLayout(nList, camera.aspect, tanH); }
      const L = SK.L;
      const D = skellD(q, L);
      const now = performance.now() / 1000;
      // focus: the whole constellation turns so the chosen capture comes to the visitor
      const tw = calm ? 0.35 : 0.95;
      SK.b = mix(SK.bFrom, SK.bTo, easeIO(clamp((now - SK.bT0) / tw)));
      if (SK.focus >= 0) {
        const f = easeIO(clamp((now - SK.fT0) / tw));
        SK.pos.lerpVectors(SK.fromPos, SK.toPos, f);
        SK.quat.slerpQuaternions(SK.fromQuat, SK.toQuat, f);
        if (Math.abs((window.takeScroll ? window.takeScroll.y : 0) - SK.openY) > innerHeight * 0.14) skellClose();
      }
      const pathPos = new THREE.Vector3(0, -L.y0 * L.ky * D, 4.0 + D);
      skellRig.position.lerpVectors(pathPos, SK.pos, SK.b);
      skellRig.quaternion.slerpQuaternions(new THREE.Quaternion(), SK.quat, SK.b);
      const gate = band(q, 0.27, 0.34) * (1 - band(q, 0.985, 1));
      // depth of every capture in front of the visitor; while one is inspected, anything that would come between it and the visitor steps aside
      const depthOf = (it) => camera.position.z - it.pos.clone().applyQuaternion(skellRig.quaternion).add(skellRig.position).z;
      const fItem = SK.focus >= 0 ? L.items[SK.focus] : null;
      const fDepth = fItem ? depthOf(fItem) : 0;
      screens.skell.forEach((m, i) => {
        const it = L.items[i];
        if (!it || !list[i]) return;
        const vis = clamp((D - it.vis0 + 0.6) / 0.6) * (1 - clamp((D - it.vis1 + 0.4) / 0.4));
        const lift = SK.focus < 0 && SK.hover === i ? 0.06 : 0;
        m.position.set(it.pos.x, it.pos.y, it.pos.z + lift);
        m.quaternion.copy(it.quat);
        m.scale.setScalar(it.s);
        const inFocus = SK.focus === i ? SK.b : 0;
        let fade = Math.max(gate * vis, inFocus);
        if (fItem && SK.focus !== i) fade *= depthOf(it) < fDepth + 0.4 ? 1 - SK.b : 1 - SK.b * 0.86;
        m.visible = fade > 0.01;
        const u = m.userData.mat.uniforms;
        u.uFade.value = fade;
        u.uFocus.value = SK.focus === i ? 1 : SK.hover === i ? 1 : 0.86;
        u.uSmear.value = SK.b > 0.01 ? 0 : clamp(Math.abs(flowVel) * 0.002);
        u.uTime.value = t;
      });
      st.skellD = D;
    }
  }

  // the room at the end
  const inHouse = Boolean(st.house) && house;
  mixPass.uniforms.uRoom.value = inHouse ? (st.house.seg === "room" ? band(st.house.p, 0.0, 0.05) : 1) : 0;
  if (inHouse) house.update(st.house.seg, st.house.p, t, S.pointer, n);
  html.classList.toggle("in-room", Boolean(st.house));
  placeLinks(inHouse ? house.phase() : null);
  bloom.strength = inHouse ? house.post.bloom : 0.6;
  // worlds
  mixPass.uniforms.uWipe.value = st.wipe;
  mixPass.uniforms.uRings.value = st.rings;
  mixPass.uniforms.uTime.value = t;
  setDrawing(st.open);
  drawing.scale.setScalar(n ? 1.25 : 1.55);
  drawing.position.set(n ? 0.05 : 0.95, n ? 1.15 : 0.05, 0);
  drawing.rotation.set(-0.12 - st.open * 0.3 + S.pointer.y * 0.1, -0.2 - st.open * 0.42 + (calm ? 0 : Math.sin(t * 0.25) * 0.05) + S.pointer.x * 0.25, -0.02);

  // camera: straight on at first (the drawing is flat), it eases in as the emblem comes forward
  if (R0) {
    camera.position.set(S.pointer.x * 0.12 * q, (-S.pointer.y * 0.08 + st.camY) * q, mix(R0.camZ, st.camZ, ease2(clamp((t1 - 0.3) / 2.8))));
    camera.lookAt(0, st.camY * 0.5 * q, -2);
  } else {
    camera.position.set(S.pointer.x * 0.12, -S.pointer.y * 0.08 + st.camY, st.camZ);
    camera.lookAt(0, st.camY * 0.5, -2);
  }
  const lensK = inHouse ? house.post.k : st.lensK;
  lens.uniforms.uK.value = R0 ? mix(0.03, lensK, ease(clamp((t1 - 0.5) / 2.4))) : lensK;
  lens.uniforms.uCA.value = inHouse ? house.post.ca : st.house ? 0.35 : 1;
  lens.uniforms.uTime.value = t;
  lens.uniforms.uFade.value = Math.max(R0 && !S.fromGate ? 1 - clamp(t1 / 0.45) : !S.ignited && !calm ? 1 : 0, inHouse ? house.post.fade : 0);
  // the intro's orange construction line stays on screen, travels to the wordmark and draws it in as it passes
  const drawH = innerHeight * DPR;
  mixPass.uniforms.uResY.value = drawH;
  if (w) w.material.uniforms.uResY.value = drawH;
  if (R0 && w) {
    vTop.set(0, w.position.y + w.scale.y * 0.5, w.position.z).project(camera);
    vBot.set(0, w.position.y - w.scale.y * 0.5, w.position.z).project(camera);
    const yTop = (vTop.y + 1) / 2 + 0.01, yBot = (vBot.y + 1) / 2 - 0.01, yGate = 1 - S.rig.lineY / innerHeight;
    let y = yGate, reveal = 1.1;
    if (t1 >= 1.35) y = mix(yGate, yTop, easeIO(clamp((t1 - 1.35) / 0.4)));
    if (t1 >= 1.75) { y = mix(yTop, yBot, easeIO(clamp((t1 - 1.75) / 0.8))); reveal = y; }
    if (t1 >= 2.55) reveal = -1;
    mixPass.uniforms.uScanY.value = y;
    mixPass.uniforms.uScanA.value = (S.fromGate ? 1 : ease(clamp(t1 / 0.5))) * (1 - ease(clamp((t1 - 2.55) / 0.4)));
    w.material.uniforms.uScan.value = reveal;
  } else {
    mixPass.uniforms.uScanA.value = 0;
    if (w) w.material.uniforms.uScan.value = -1;
  }
  if (mark.visible) updateEnv(false);
  // once the car is in, the garage gets itself ready in the background (see room.js: warm)
  if (house && house.ready && !house.warming) { house.warming = true; house.warm(mixPass.c); }
  // the garage (room, car, monitor) starts loading in the background as soon as the entrance is over, so it is ready
  // long before the visitor scrolls there; reaching a later section first also starts it
  if (S.ignited && !carBytes && performance.now() - S.introAt > 1500) prefetchCar();
  if (!house && (window.takeScroll && ["playing", "playingOut", "break", "build", "listening", "room", "links"].includes(window.takeScroll.name) || S.ignited && performance.now() - S.introAt > INTRO_MS + 600)) loadHouse();
}

/* ================================================================ Skell: inspecting a capture
   A click does not open a copy of the image: the constellation itself turns and comes closer until the
   capture faces the visitor at a size where its HUD can be read. The others stay where they are, dimmed;
   next and previous swing the same space to the neighbour, and scrolling hands control back to the page. */
const skellView = document.getElementById("skellView");
function skellTarget(i) {
  const L = SK.L, it = L && L.items[i];
  if (!it) return null;
  const w = 1.6 * it.s, h = 0.9 * it.s;
  const dF = L.portrait ? w / (0.92 * 2 * L.kx) : Math.max(w / (0.74 * 2 * L.kx), h / (0.76 * 2 * L.ky));
  const target = new THREE.Vector3(0, (L.portrait ? 0.07 : 0.02) * L.ky * dF + camera.position.y, camera.position.z - dF);
  const quat = it.quat.clone().invert();
  const pos = target.sub(it.pos.clone().applyQuaternion(quat));
  return { pos, quat };
}
function skellTween(to, now) {
  SK.bFrom = SK.b; SK.bTo = to; SK.bT0 = now;
}
function skellOpen(i) {
  const L = SK.L;
  if (!L || !L.items[i] || !window.takeScroll || window.takeScroll.name !== "skell") return;
  const now = performance.now() / 1000;
  const tg = skellTarget(i);
  if (SK.focus < 0 || SK.b < 0.05) { SK.pos.copy(tg.pos); SK.quat.copy(tg.quat); SK.fromPos.copy(tg.pos); SK.fromQuat.copy(tg.quat); }
  else { SK.fromPos.copy(SK.pos); SK.fromQuat.copy(SK.quat); }
  SK.toPos.copy(tg.pos); SK.toQuat.copy(tg.quat); SK.fT0 = now;
  if (SK.focus !== i && window.takeSound) window.takeSound.play("open");
  SK.focus = i;
  SK.openY = window.takeScroll.y;
  if (SK.bTo !== 1) skellTween(1, now);
  skellUi();
}
function skellClose(instant) {
  if (SK.focus < 0 && SK.bTo === 0) return;
  const now = performance.now() / 1000;
  if (!instant && window.takeSound) window.takeSound.play("close");
  skellTween(0, instant ? now - 10 : now);
  if (instant) SK.b = 0;
  const was = SK.focus;
  setTimeout(() => { if (SK.bTo === 0) { SK.focus = -1; skellUi(); } }, instant ? 0 : calm ? 360 : 960);
  SK.closing = was;
  html.classList.remove("skell-focus");
  skellUi();
}
function skellStep(dir) {
  const n = SK.L ? SK.L.items.length : 0;
  if (!n || SK.focus < 0) return;
  skellOpen((SK.focus + dir + n) % n);
}
function skellUi() {
  const on = SK.focus >= 0 && SK.bTo === 1;
  html.classList.toggle("skell-focus", on);
  if (!skellView) return;
  const n = lists.skell.length;
  skellView.querySelector("[data-count]").textContent = SK.focus >= 0 ? `${String(SK.focus + 1).padStart(2, "0")} / ${String(n).padStart(2, "0")}` : "";
  skellView.setAttribute("aria-hidden", on ? "false" : "true");
}
const skellRay = new THREE.Raycaster();
function skellPick(x, y) {
  const fl = window.takeScroll;
  if (!fl || fl.name !== "skell" || fl.p < 0.3 || fl.p > 0.9) return -1;
  const faces = screens.skell.filter((m) => m.visible && m.userData.mat.uniforms.uFade.value > 0.2).map((m) => m.userData.face);
  if (!faces.length) return -1;
  skellRay.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
  const hit = skellRay.intersectObjects(faces, false)[0];
  return hit ? screens.skell.findIndex((m) => m.userData.face === hit.object) : -1;
}
if (skellView) {
  skellView.querySelector("[data-prev]").addEventListener("click", () => skellStep(-1));
  skellView.querySelector("[data-next]").addEventListener("click", () => skellStep(1));
  skellView.querySelector("[data-close]").addEventListener("click", () => skellClose());
}
document.getElementById("skellInspect")?.addEventListener("click", () => skellOpen(0));
addEventListener("keydown", (e) => {
  if (SK.focus < 0 || SK.bTo !== 1) return;
  if (e.key === "Escape") { e.preventDefault(); skellClose(); }
  if (e.key === "ArrowRight") { e.preventDefault(); skellStep(1); }
  if (e.key === "ArrowLeft") { e.preventDefault(); skellStep(-1); }
});
let skellDown = null;
addEventListener("pointerdown", (e) => { skellDown = { x: e.clientX, y: e.clientY }; }, { passive: true });
addEventListener("pointerup", (e) => {
  if (!skellDown || Math.hypot(e.clientX - skellDown.x, e.clientY - skellDown.y) > 8) return;
  if (e.target.closest("a,button,input,[data-ui]")) return;
  const fl = window.takeScroll;
  if (!fl || fl.name !== "skell") return;
  const i = skellPick(e.clientX, e.clientY);
  if (SK.focus >= 0 && SK.bTo === 1) { if (i >= 0 && i !== SK.focus) skellOpen(i); else skellClose(); }
  else if (i >= 0) skellOpen(i);
});
let skellHoverFrame = 0;
addEventListener("pointermove", (e) => {
  if (coarse || skellHoverFrame) return;
  skellHoverFrame = requestAnimationFrame(() => {
    skellHoverFrame = 0;
    const fl = window.takeScroll;
    if (!fl || fl.name !== "skell") { if (SK.hover !== -1) { SK.hover = -1; html.classList.remove("pointing"); } return; }
    const i = skellPick(e.clientX, e.clientY);
    if (i !== SK.hover) { SK.hover = i; html.classList.toggle("pointing", i >= 0); }
  });
}, { passive: true });

/* ================================================================ the links inside the monitor */
const diveNav = document.getElementById("diveLinks");
let diveKey = "";
function placeLinks(ph) {
  const ready = Boolean(ph && ph.inside && ph.here > 0.97);
  html.classList.toggle("links-ready", ready);
  if (!diveNav || !ph || !ph.inside || ph.here < 0.6) { if (diveKey) { diveKey = ""; diveNav && diveNav.classList.remove("placed"); } return; }
  const anchors = diveNav.querySelectorAll("a");
  const r = house.rects(innerWidth, innerHeight);
  const key = r.map((b) => `${b.x | 0},${b.y | 0},${b.w | 0},${b.h | 0}`).join(";");
  if (key === diveKey) return;
  diveKey = key;
  anchors.forEach((a, i) => {
    const b = r[i];
    if (!b) return;
    a.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px)`;
    a.style.width = `${b.w.toFixed(1)}px`;
    a.style.height = `${b.h.toFixed(1)}px`;
  });
  diveNav.classList.add("placed");
}
if (diveNav) {
  const index = (e) => { const a = e.target.closest("a"); return a ? [...diveNav.querySelectorAll("a")].indexOf(a) : -1; };
  let lastRow = -1;
  diveNav.addEventListener("pointerover", (e) => {
    const i = index(e);
    if (i >= 0 && i !== lastRow && window.takeSound) window.takeSound.play("tick");
    lastRow = i;
    if (house) house.hoverRow(i);
  });
  diveNav.addEventListener("pointerleave", () => { lastRow = -1; if (house) house.hoverRow(-1); });
  diveNav.addEventListener("focusin", (e) => house && house.hoverRow(index(e)));
  diveNav.addEventListener("focusout", () => house && house.hoverRow(-1));
}

/* ================================================================ input */
addEventListener("pointermove", (e) => {
  S.pointer.tx = e.clientX / innerWidth - 0.5;
  S.pointer.ty = e.clientY / innerHeight - 0.5;
  if (S.drag.on) {
    const dx = (e.clientX - S.drag.px) / innerWidth, dy = (e.clientY - S.drag.py) / innerHeight;
    S.drag.vx = dx * 6; S.drag.vy = dy * 4; S.drag.x += dx * 6; S.drag.y += dy * 4;
    S.drag.px = e.clientX; S.drag.py = e.clientY;
  }
}, { passive: true });
addEventListener("pointerdown", (e) => {
  if (coarse || e.button !== 0 || e.target.closest("a,button,input,[data-ui]")) return;
  const fl = window.takeScroll;
  if (!fl || (fl.name !== "kv" && fl.name !== "contact")) return;
  S.drag.on = true; S.drag.px = e.clientX; S.drag.py = e.clientY;
  html.classList.add("dragging");
});
addEventListener("pointerup", (e) => {
  S.drag.on = false; html.classList.remove("dragging");
  const fl = window.takeScroll;
  if (house && fl && fl.name === "room" && fl.p > 0.3 && !e.target.closest("a,button,[data-ui]")) {
    const info = house.pick(e.clientX, e.clientY);
    if (info) house.activate(info);
  }
});
const tip = document.getElementById("roomTip");
let tipFrame = 0;
addEventListener("pointermove", (e) => {
  if (tipFrame) return;
  tipFrame = requestAnimationFrame(() => {
    tipFrame = 0;
    const fl = window.takeScroll;
    if (!house || !fl || fl.name !== "room" || fl.p < 0.3) { if (tip) tip.hidden = true; html.classList.remove("pointing"); return; }
    const info = house.pick(e.clientX, e.clientY);
    house.hover(info);
    html.classList.toggle("pointing", Boolean(info));
    if (tip) {
      tip.hidden = !info;
      if (info) { tip.textContent = info.kind === "terminal" ? `${info.label} ↗` : info.label; tip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 14}px)`; }
    }
  });
}, { passive: true });

/* ================================================================ loop */
let last = performance.now(), visible = true, prevY = 0;
document.addEventListener("visibilitychange", () => { visible = !document.hidden; if (visible) { last = performance.now(); requestAnimationFrame(frame); } });
function frame(now) {
  if (!visible) return;
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  const flow = window.takeScroll || { name: "kv", p: 0, y: 0 };
  flowVel = (flow.y - prevY) / Math.max(dt, 0.001) / 60;
  prevY = flow.y;
  const pnow = performance.now();
  S.intro = S.ignited ? (calm ? 1 : clamp((pnow - S.introAt) / INTRO_MS)) : 0;
  if (calm) S.pulse = 0;
  else {
    const kk = (pnow - S.introAt) / 1000;
    const cyc = (((kk - 6.5) % 7.5) + 7.5) % 7.5;
    S.pulse = kk > 6.5 && cyc < 1.5 ? Math.sin((cyc / 1.5) * Math.PI) : 0;
  }
  S.pointer.x += (S.pointer.tx - S.pointer.x) * 0.06;
  S.pointer.y += (S.pointer.ty - S.pointer.y) * 0.06;
  if (!S.drag.on) {
    S.drag.vx *= 0.94; S.drag.vy *= 0.94;
    S.drag.x += S.drag.vx * dt * 3; S.drag.y += S.drag.vy * dt * 3;
    S.drag.x *= 0.985; S.drag.y *= 0.96;
  }
  mixPass.uniforms.uPointer.value.set(S.pointer.x + 0.5, 0.5 - S.pointer.y, coarse ? 0 : 0.6);
  apply(evaluate(flow), t);
  composer.render(dt);
}

/* ================================================================ API */
const LS = { from: null, t0: 0 };
async function fill(kind, items) {
  const list = items.map((it) => ({ ...it, texture: null, look: null }));
  await Promise.all(list.map(async (it) => {
    it.texture = await texture(it.image);
    if (!it.texture && kind === "listening") it.texture = sleeve(it.title, it.artist);
    if (it.texture && kind !== "listening") it.look = imageLook(it.texture);
  }));
  const before = lists[kind];
  lists[kind] = list;
  if (kind === "listening" && before.length) { LS.from = before; LS.t0 = performance.now(); }
  if (screens[kind]) {
    screens[kind].forEach((m) => m.parent && m.parent.remove(m));
    screens[kind] = list.map(() => (kind === "skell" ? makeScreen(1.6, 0.9, 6, 0.04, edgeSmoke) : makeScreen(1.6, 0.9, 2.2, 0.08)));
    screens[kind].forEach((m, i) => setScreenTex(m, list[i].texture, list[i].look));
    if (kind === "skell") { screens.skell.forEach((m) => { skellRig.add(m); m.userData.mat.uniforms.uRim.value = 0.1; }); SK.key = ""; skellUi(); }
  }
}
const api = {
  ignite() {
    if (S.ignited) return;
    S.ignited = true;
    S.introAt = performance.now();
    // where the intro's drawing of the mark sits on screen: the chrome emblem takes its exact place, then leaves it
    const gate = document.getElementById("ignite");
    const draw = gate && gate.querySelector(".ign-art .m"), cut = gate && gate.querySelector(".ign-art .cut");
    const r = draw ? draw.getBoundingClientRect() : null;
    S.fromGate = Boolean(r && r.width > 4 && !gate.classList.contains("quick"));
    S.rig = r && r.width > 4 ? { cx: r.left + r.width / 2, cy: r.top + r.height / 2, h: r.height } : { cx: innerWidth / 2, cy: innerHeight * 0.44, h: Math.min(innerWidth * 0.84, innerHeight * 0.64) * 0.7 };
    const c = cut ? cut.getBoundingClientRect() : null;
    S.rig.lineY = c && c.width > 4 ? c.top + c.height / 2 : S.rig.cy - S.rig.h * 0.1;
    S.rig.pose = null;
    S.cues = {};
    if (window.takeSound) window.takeSound.play("ignite");
  },
  tint(rgb) { if (rgb) room.uTint.value.setRGB(0.24 + rgb[0] * 0.4, 0.46 + rgb[1] * 0.4, 0.54 + rgb[2] * 0.4); },
  skell: (items) => fill("skell", items),
  playing: (items) => fill("playing", items),
  listening: (items) => fill("listening", items),
  contact(rows) { pendingRows = rows; if (house) house.setRows(rows); },
  skellOpen: (i) => skellOpen(i),
  // screen rectangles of the visible captures (for checking the composition)
  skellRects() {
    const out = [];
    const v = new THREE.Vector3();
    screens.skell.forEach((m, i) => {
      if (!m.visible || m.userData.mat.uniforms.uFade.value < 0.05) return;
      const f = m.userData.face;
      f.geometry.computeBoundingBox();
      const bb = f.geometry.boundingBox;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, behind = false;
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
        v.set(x, y, z).applyMatrix4(f.matrixWorld);
        const c = v.clone().applyMatrix4(camera.matrixWorldInverse);
        if (c.z > -0.05) behind = true;
        v.project(camera);
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
      }
      out.push({ i, x0, x1, y0, y1, behind, fade: m.userData.mat.uniforms.uFade.value });
    });
    return out;
  },
  skellClose: () => skellClose(),
};

async function boot() {
  await Promise.all([document.fonts.load('400 200px "Michroma"'), document.fonts.load('300 200px "Geist"')]).catch(() => {});
  room.tType.value = typeTexture("TAKE", '400 300px "Michroma"');
  room.tType2.value = typeTexture("SKELL", '400 300px "Michroma"');
  plane("word", "TAKE", '400 PXpx "Michroma"', 360, 0.95);
  plane("playing", "PLAYING", '400 PXpx "Michroma"', 360, 1.0);
  buildSkell();
  const base = document.querySelector('meta[name="take-assets"]')?.content || "/assets/";
  const meshFile = document.querySelector('meta[name="take-mark"]')?.content || "mark.bin";
  await Promise.all([loadMark(base + meshFile), loadSlices(base + "mark-lines.json")]).catch(() => {});
  resize();
  addEventListener("resize", resize);
  updateEnv(true);
  window.takeStage = api;
  (window.stageQueue || []).forEach(([m, ...args]) => api[m] && api[m](...args));
  window.stageQueue = [];
  html.classList.add("stage-on");
  requestAnimationFrame(frame);
}
boot();
