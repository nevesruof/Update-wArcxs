import * as THREE from "./vendor/three-r170.js?v=15";
import { Path, V3, aim, asset, band, clamp, ease, ease2, FONT, hump, lightCard, loadBytes, mirrorFloor, mix, wordTexture, cue } from "./kit.js?v=15";

export const R = 10, COLS = 46, ROWH = 0.95, FLOOR_Y = -2.15;

function backdropType(word) {
  const c = document.createElement("canvas");
  c.width = 2048; c.height = 1024;
  const g = c.getContext("2d");
  g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#fff"; g.font = `400 300px ${FONT.brand}`;
  const w = g.measureText(word + " ").width;
  for (let row = 0; row < 3; row++) for (let x = -(row % 2) * w * 0.5; x < c.width; x += w) g.fillText(word, x, 300 + row * 340);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

async function markGeometry() {
  const url = asset(document.querySelector('meta[name="take-mark"]')?.content || "mark.bin");
  const buf = await loadBytes(url);
  const dv = new DataView(buf);
  const nv = dv.getUint32(0, true), nt = dv.getUint32(4, true), zmax = dv.getFloat32(8, true);
  let o = 12;
  const xy = new Int16Array(buf, o, nv * 2); o += nv * 4;
  const zz = new Uint16Array(buf, o, nv); o += nv * 2;
  const nn = new Int8Array(buf, o, nv * 3); o += nv * 3; if (o % 2) o += 1;
  const idx = new Uint16Array(buf, o, nt * 3);
  const pos = new Float32Array(nv * 6), nor = new Float32Array(nv * 6), ind = nv * 2 < 65536 ? new Uint16Array(nt * 6) : new Uint32Array(nt * 6);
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
  return g;
}

export function createHall({ renderer, lite, calm, blank }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 80);
  const post = { bloom: 0.6, k: 0.22, ca: 1, vig: 1, grain: 0.03, fade: 0 };

  const u = {
    uTime: { value: 0 }, uLit: { value: 0 }, uImg: { value: 0 }, uCover: { value: 0 }, uSwap: { value: 0 }, uType: { value: 1 }, uWord: { value: 0 }, uReveal: { value: -1 }, uResY: { value: 1 }, uLeave: { value: 0 }, uWordBox: { value: new THREE.Vector4(1, 1, 0, 0) },
    uBright: { value: 1 }, uFlicker: { value: 1 }, uGrid: { value: 0 }, uScroll: { value: 0 }, uWave: { value: 2 },
    uTint: { value: new THREE.Color(0.4, 0.76, 0.9) },
    tType: { value: null }, tImg: { value: blank }, tImgB: { value: blank }, tWord: { value: blank },
  };
  const wallMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: u,
    vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      precision highp float;
      uniform float uTime, uLit, uImg, uCover, uSwap, uType, uBright, uFlicker, uGrid, uScroll, uWave, uWord, uReveal, uResY, uLeave;
      uniform vec3 uTint; uniform vec4 uWordBox; uniform sampler2D tType, tImg, tImgB, tWord; varying vec3 vPos;
      #define PI 3.14159265
      const float COLS = ${COLS.toFixed(1)}; const float ROWH = ${ROWH.toFixed(3)};
      float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
      float lineAA(float d, float w){ float f = fwidth(d); return 1.0 - smoothstep(w-f, w+f, d); }
      vec3 pick(vec2 uv, float lod, float sw){ return mix(texture2D(tImg, uv, lod).rgb, texture2D(tImgB, uv, lod).rgb, sw); }
      void main(){
        if (uBright == 0.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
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
        float type = uType > 0.0 ? texture2D(tType, tuv).r : 0.0;
        vec3 dark = vec3(0.012,0.014,0.016)*mesh + vec3(0.024,0.027,0.03)*type*uType*(0.6+0.4*inner);
        dark *= 0.65 + 0.7*h2;
        dark += uTint*(0.035 + 0.11*step(0.9,h1))*exp(-th*th*9.0 - vPos.y*vPos.y*0.09)*mesh*(1.0-uGrid);
        dark *= 1.0 - uGrid*0.7;

        vec3 lit = uTint*1.6*(0.5+0.7*h1)*mesh*moire*(0.45+0.55*inner)*horizon*(0.25+0.75*focus);

        float wy = vPos.y;
        vec3 img = vec3(0.0);
        if (uImg > 0.0) {
          vec2 c = cell + mix(vec2(0.5), (sub+0.5)*0.5, split);
          img = pick(clamp(vec2(c.x/13.0 + 0.5, 0.5 + wy/8.0), 0.02, 0.98), 4.0, sw);
          img = pow(img, vec3(1.25))*(0.45+0.6*h1)*mesh*moire*0.55*horizon*(0.35+0.65*exp(-th*th*2.5));

        }
        vec3 cov = vec3(0.0);
        if (uCover > 0.0) {
          vec2 big = vec2(g.x/11.0 + 0.5, wy/9.4 + 0.5);
          float inBig = step(abs(g.x), 5.5)*step(abs(wy), 4.7);
          vec2 small = (f - 0.5)*vec2(1.0, 1.0/1.4*sz/sz) + 0.5;
          cov = mix(pick(clamp(small, 0.0, 1.0), 0.5, sw)*0.42, pick(clamp(big, 0.0, 1.0), 0.0, sw)*1.05, inBig);
          cov = pow(cov, vec3(1.05))*mesh*(0.92 + 0.08*moire)*(0.8 + 0.4*h1*(1.0-inBig))*horizon*(0.6 + 0.5*exp(-th*th*1.2))*1.15;
        }
        float dl = h2*0.75;
        float on = smoothstep(dl, dl+0.25, uLit);
        float wd = clamp(abs(th)/PI*0.8 + abs(vPos.y)/13.0*0.4 + h1*0.06, 0.0, 1.0);
        on = max(on, smoothstep(wd, wd + 0.05, uWave)*(1.0 - smoothstep(wd + 0.07, wd + 0.26, uWave))*(0.3 + 0.4*h2));
        float fl = step(0.45, hash(id + floor(uTime*24.0)));
        on *= mix(1.0, fl, uFlicker*(1.0 - abs(on*2.0-1.0)));
        float im = smoothstep(dl, dl+0.25, uImg);
        float cv = smoothstep(dl, dl+0.25, uCover);
        vec3 col = mix(dark, lit, on);
        col = mix(col, img, im);
        col = mix(col, cov, cv);
        if (uWord > 0.0) {
          vec2 wuv = vec2(th*10.0 - uWordBox.z, vPos.y - uWordBox.w)/uWordBox.xy + 0.5;
          float inside = step(0.0, wuv.x)*step(wuv.x, 1.0)*step(0.0, wuv.y)*step(wuv.y, 1.0);
          vec2 q = clamp(wuv, 0.0, 1.0);
          float ink = texture2D(tWord, q).r*inside;
          float spill = texture2D(tWord, q, 6.0).r*exp(-length(max(abs(wuv - 0.5) - 0.5, 0.0)*uWordBox.xy)*0.9);
          float sy = gl_FragCoord.y/uResY;
          float shown = uReveal > -0.5 ? step(uReveal, sy) : 1.0;
          float edge = uReveal > -0.5 ? exp(-pow((sy - uReveal)*uResY/9.0, 2.0)) : 0.0;
          float jit = 0.9 + 0.1*h1 - 0.5*step(0.985, hash(id + floor(uTime*3.0)))*uFlicker;
          col = mix(col, vec3(1.32,1.34,1.36)*(0.66 + 0.34*mesh)*(0.93 + 0.07*moire)*jit, ink*shown*uWord);
          col = mix(col, col*0.35 + vec3(0.03,0.031,0.033)*spill*(0.5 + 0.5*inner)*(0.7 + 0.6*h1)*mesh, (1.0 - ink)*uWord);
          col += vec3(1.0,0.42,0.16)*edge*ink*2.0*uWord;
        }
        if (uLeave > 0.0) {
          float gone = smoothstep(h2*0.6, h2*0.6 + 0.12, uLeave);
          col *= 1.0 - gone;
          body *= 1.0 - gone;
        }
        col *= body;

        vec2 gd = abs(fract(g*4.0) - 0.5);
        float fine = max(lineAA(0.5-gd.x, 0.02), lineAA(0.5-gd.y, 0.02));
        col += vec3(0.6,0.7,0.75)*fine*(0.035 + uGrid*0.05)*(1.0 - on*0.6)*(1.0 - cv*0.8)*(1.0 - uWord);
        vec2 cf = abs(fract(g/2.0 + 0.5) - 0.5)*vec2(2.8, 2.0);
        float arm = mix(0.1, 0.16, uGrid);
        float cross = lineAA(cf.x, 0.012)*step(cf.y, arm) + lineAA(cf.y, 0.012)*step(cf.x, arm*1.4);
        col += vec3(0.8,0.9,0.95)*min(cross,1.0)*(0.35 + uGrid*0.25)*(1.0 - cv*0.7)*(1.0 - uWord);
        col *= fall*uBright;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const wallGeo = new THREE.CylinderGeometry(R, R, 26, 256, 64, true);
  scene.add(new THREE.Mesh(wallGeo, wallMat));

  const floor = mirrorFloor({
    w: 26, d: 26, y: FLOOR_Y, scale: lite ? 0.35 : 0.6, strength: 0.85,
    uniforms: { uGlow: { value: 0 } },
    ground: `
      uniform float uGlow;
      vec4 ground(vec3 p){
        float wet = smoothstep(0.35, 0.7, fbm(p.xz*0.42));
        float grit = fbm(p.xz*9.0);
        vec2 slab = abs(fract(p.xz/2.6 + 0.5) - 0.5)*2.6;
        mirrorK = smoothstep(4.0, -3.5, p.z)*0.86 + 0.14;
        float joint = 1.0 - smoothstep(0.006, 0.014, min(slab.x, slab.y));
        vec3 c = vec3(0.0035,0.0037,0.004)*(0.5 + grit) + vec3(0.016)*uGlow*(0.6 + 0.8*grit)*exp(-length((p.xz - vec2(0.0,-9.0))*vec2(0.35, 1.0))*0.42);
        return vec4(c*(1.0 - joint*0.8), mix(1.0, 0.12, wet) + joint);
      }`,
  });
  floor.userData.eye = camera;
  scene.add(floor);

  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(wallGeo, wallMat));
  const card = (w, h, pos, p, tint = [1, 1.02, 1.06]) => lightCard(envScene, w, h, pos, p * 0.55, tint);
  card(14, 3, [0, 8, 1], 5); card(2.2, 10, [-8, 1, 3], 4); card(2, 10, [8, 0, 1], 3); card(14, 0.8, [0, -3, 9], 2.2);
  card(0.8, 14, [-3.5, 0, 9], 2.4); card(8, 4, [0, 2, -9], 1.6); card(5, 0.6, [4, 5, 6], 6); card(1, 8, [4, 0, 9], 2); card(2, 0.4, [5, -5, 6], 2.5, [1, 0.55, 0.3]);
  const envRT = new THREE.WebGLCubeRenderTarget(lite ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cube = new THREE.CubeCamera(0.05, 60, envRT);
  envScene.add(cube);
  let envFrame = 0, envKey = null;
  function updateEnv(force) {
    if (!force && ++envFrame % (lite ? 8 : 4)) return;
    const still = u.uLit.value === 0 && u.uWave.value === 2 && u.uReveal.value < -0.5;
    const key = still ? [mark.position.x, mark.position.y, mark.position.z, u.uBright.value, u.uWord.value, u.uLeave.value].map((v) => v.toFixed(3)).join("|") : null;
    if (!force && key && key === envKey) return;
    envKey = key;
    cube.position.copy(mark.position);
    const reveal = u.uReveal.value;
    if (reveal > -0.5) u.uReveal.value = reveal > 0.9 ? 2 : -1;
    cube.update(renderer, envScene);
    u.uReveal.value = reveal;
  }

  const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.07, envMap: envRT.texture, envMapIntensity: 1.25, emissive: 0xffffff, emissiveIntensity: 0 });
  const sweep = { uSweep: { value: -9 }, uSweepA: { value: 0 } };
  chrome.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, sweep);
    sh.fragmentShader = sh.fragmentShader
      .replace("void main() {", "uniform float uSweep, uSweepA;\nvoid main() {")
      .replace("#include <opaque_fragment>", `
        vec3 rv = reflect(-normalize(vViewPosition), normalize(normal));
        float bar = exp(-pow((rv.x - uSweep)/0.085, 2.0))*smoothstep(-0.25, 0.3, rv.z)*smoothstep(-0.9, -0.35, rv.y)*(1.0 - smoothstep(0.5, 0.92, rv.y));
        outgoingLight += vec3(1.0, 0.985, 0.96)*bar*uSweepA;
        #include <opaque_fragment>`);
  };
  chrome.customProgramCacheKey = () => "take-chrome-sweep";
  const mark = new THREE.Group();
  scene.add(mark);

  let wide = null, tallView = null, narrow = false;
  const views = (n) => new Path(n
    ? [
        { p: 0, pos: V3(-0.1, -1.05, 4.6), look: V3(0, -0.45, -6), fov: 58 },
        { p: 0.5, pos: V3(0, -1.5, 3.2), look: V3(0.1, 0.4, -6), fov: 58 },
        { p: 1, pos: V3(0, -0.6, 2.2), look: V3(0, 0.3, -6), fov: 58 },
      ]
    : [
        { p: 0, pos: V3(-0.5, -1.2, 4.6), look: V3(0.1, -0.62, -6), fov: 41 },
        { p: 0.5, pos: V3(-0.1, -1.55, 3.2), look: V3(0.35, 0.1, -6), fov: 41 },
        { p: 1, pos: V3(0, -0.6, 2.2), look: V3(0, 0.3, -6), fov: 42 },
      ]);
  wide = views(false); tallView = views(true);
  const pose = { x: 0, y: 0, z: 0, s: 1, rx: 0, ry: 0 };
  const intro = { rig: null, solved: null, start: 0, on: false, fromGate: false, glint: false };
  const top = V3(), bottom = V3();

  function solve() {
    const g = mark.children[0]?.geometry;
    if (!g || !intro.rig) return null;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox, r = intro.rig, camZ = 4.35, fov = narrow ? 58 : 41, s = narrow ? 1.0 : 1.36;
    const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const d = (s * (bb.max.y - bb.min.y)) / ((r.h / innerHeight) * 2 * tan);
    const nx = (r.cx / innerWidth) * 2 - 1, ny = 1 - (r.cy / innerHeight) * 2;
    return { camZ, fov, s, x: nx * d * tan * camera.aspect - (s * (bb.max.x + bb.min.x)) / 2, y: ny * d * tan - (s * (bb.max.y + bb.min.y)) / 2, z: camZ - d - s * bb.max.z };
  }
  const INTRO = 3.6;
  function ignite(rig, fromGate) {
    Object.assign(intro, { rig, fromGate, start: performance.now(), on: !calm, solved: null, glint: false });
  }

  const drag = { x: 0, y: 0, vx: 0, vy: 0 };
  function spin(dx, dy) { drag.vx = dx * 6; drag.vy = dy * 4; drag.x += dx * 6; drag.y += dy * 4; }

  function updateKv(p, t, dt, pointer, lit) {
    const since = intro.on ? (performance.now() - intro.start) / 1000 : INTRO;
    if (intro.on && !intro.solved) intro.solved = solve();
    if (since >= INTRO) intro.on = false;
    const from = intro.on ? intro.solved : null;
    const fly = from ? ease2(clamp((since - 0.3) / 2.5)) : 1;
    drag.vx *= 0.94; drag.vy *= 0.94;
    drag.x = (drag.x + drag.vx * dt * 3) * 0.985; drag.y = (drag.y + drag.vy * dt * 3) * 0.96;

    const view = (narrow ? tallView : wide).at(p);
    const out = band(p, 0.3, 0.66);
    const sway = calm ? 0 : Math.sin(t * 0.35) * 0.14;
    pose.x = (narrow ? 0.05 : 0.62) + out * out * 1.5;
    pose.y = (narrow ? 0.05 : -0.42) + band(p, 0, 0.4) * 0.2 + out * out * 2.6;
    pose.z = (narrow ? -2.1 : -1.5) + out * out * 3.6;
    pose.s = narrow ? 1.0 : 1.36;
    pose.rx = 0.1 - out * 0.7; pose.ry = -0.35 + p * 1.6;
    mark.visible = p < 0.68;
    chrome.emissiveIntensity = 0; sweep.uSweep.value = -9; sweep.uSweepA.value = 0;
    if (from) {
      const arc = Math.sin(Math.PI * fly);
      mark.position.set(mix(from.x, pose.x, fly), mix(from.y, pose.y, fly), mix(from.z, pose.z, fly) + arc * 0.2);
      mark.scale.setScalar(mix(from.s, pose.s, fly));
      mark.rotation.set((pose.rx + drag.y + pointer.y * 0.12) * fly + arc * 0.16, (pose.ry + sway + drag.x + pointer.x * 0.25) * fly - arc * 0.62, 0);
      camera.position.set(mix(0, view.pos.x, fly), mix(0, view.pos.y, fly), mix(from.camZ, view.pos.z, fly));
      camera.fov = mix(from.fov, view.fov, fly); camera.updateProjectionMatrix();
      camera.up.set(0, 1, 0);
      camera.lookAt(mix(0, view.look.x, fly), mix(0, view.look.y, fly), view.look.z);
      chrome.emissiveIntensity = 2.4 * (1 - ease(clamp((since - 0.2) / 0.95)));
      sweep.uSweep.value = mix(-1.25, 1.25, ease(clamp((since - 0.45) / 1.3)));
      sweep.uSweepA.value = 2.2 * hump(since, 0.45, 0.8, 1.45, 1.8);
      if (since > 1.05 && !intro.glint) { intro.glint = true; cue("glint", { pan: 0.2 }); }
    } else {
      mark.position.set(pose.x, pose.y, pose.z);
      mark.scale.setScalar(pose.s);
      mark.rotation.set(pose.rx + drag.y + pointer.y * 0.12, pose.ry + sway + drag.x + pointer.x * 0.25, 0);
      aim(camera, view, pointer, 0.18 * (1 - band(p, 0.4, 0.6)));
    }
    camera.updateMatrixWorld();

    u.uWord.value = 1; u.uCover.value = 0; u.uImg.value = 0; u.uType.value = 0; u.uGrid.value = 0;
    u.uLit.value = 0; u.uFlicker.value = calm ? 0 : 1;
    u.uBright.value = lit ? (from ? ease(clamp((since - 0.7) / 0.75)) : 1) : 0;
    u.uWave.value = from ? clamp((since - 1.05) / 1.6) * 1.45 : 2;
    u.uTime.value = t; u.uLeave.value = 0; u.uScroll.value = 0;
    u.uReveal.value = -1;
    floor.visible = true;
    floor.material.uniforms.uGlow.value = u.uBright.value;
    floor.material.uniforms.uMirror.value = 0.85 * u.uBright.value;
    const scan = { y: 0, a: 0 };
    if (from) {
      const half = u.uWordBox.value.y / 2;
      top.set(0, u.uWordBox.value.w + half, -R).project(camera);
      bottom.set(0, u.uWordBox.value.w - half, -R).project(camera);
      const yTop = (top.y + 1) / 2 + 0.02, yBottom = (bottom.y + 1) / 2 - 0.02, yGate = 1 - intro.rig.lineY / innerHeight;
      scan.y = yGate;
      let reveal = 1.1;
      if (since >= 1.35) scan.y = mix(yGate, yTop, ease2(clamp((since - 1.35) / 0.4)));
      if (since >= 1.75) { scan.y = mix(yTop, yBottom, ease2(clamp((since - 1.75) / 0.8))); reveal = scan.y; }
      if (since >= 2.55) reveal = -1;
      scan.a = (intro.fromGate ? 1 : ease(clamp(since / 0.5))) * (1 - ease(clamp((since - 2.55) / 0.4)));
      u.uReveal.value = reveal;
    }
    post.fade = lit ? (from && !intro.fromGate ? 1 - clamp(since / 0.45) : 0) : 1;
    post.k = from ? mix(0.03, 0.16, ease(clamp((since - 0.5) / 2.4))) : mix(0.16, 0.05, band(p, 0.4, 0.7));
    post.bloom = 0.16; post.ca = 0.8;
    if (mark.visible) updateEnv(false);
    return scan;
  }

  const covers = { list: [], from: null, at: 0 };
  function setCovers(list, release) {
    if (covers.from) release(covers.from);
    covers.from = covers.list.length ? covers.list : null;
    covers.at = performance.now();
    covers.list = list;
    covers.release = release;
  }
  function updateCovers(p, t, pointer) {
    mark.visible = false; floor.visible = false;
    const list = covers.list, count = Math.max(1, list.length);
    const at = clamp(p * 1.18 - 0.05) * (count - 1 + 0.001), i0 = Math.floor(at), i1 = Math.min(list.length - 1, i0 + 1);
    u.uWord.value = 0; u.uType.value = 0; u.uGrid.value = 0; u.uLit.value = 0; u.uImg.value = 0; u.uWave.value = 2; u.uReveal.value = -1; u.uLeave.value = 0;
    u.uCover.value = 1; u.uFlicker.value = 1; u.uTime.value = t;
    u.uBright.value = 1;
    u.uScroll.value = ((window.takeScroll ? window.takeScroll.y : 0) / innerHeight) * 0.35;
    u.tImg.value = list[i0]?.texture || blank;
    u.tImgB.value = list[i1]?.texture || blank;
    u.uSwap.value = ease(clamp(((at % 1) - 0.35) / 0.5));
    if (covers.from) {
      const k = clamp((performance.now() - covers.at) / 1400);
      if (k < 1) {
        u.tImg.value = covers.from[Math.min(i0, covers.from.length - 1)]?.texture || u.tImg.value;
        u.tImgB.value = list[i0]?.texture || blank;
        u.uSwap.value = ease(k);
      } else { covers.release(covers.from); covers.from = null; }
    }
    const y = 0.1 + (p - 0.5) * 0.25;
    camera.fov = narrow ? 56 : 38; camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0);
    camera.position.set(pointer.x * 0.12, -pointer.y * 0.08 + y, 3.6 - p * 0.5);
    camera.lookAt(0, y * 0.5, -2);
    camera.updateMatrixWorld();
    Object.assign(post, { bloom: 0.6, k: 0.22, ca: 1, fade: 0 });
  }

  async function load() {
    const [geometry] = await Promise.all([markGeometry(), document.fonts.load(`400 200px ${FONT.brand}`)]);
    mark.add(new THREE.Mesh(geometry, chrome));
    words.wide = wordTexture(["TAKE"], (px) => `400 ${px}px ${FONT.brand}`, 620, { pad: 0.02 });
    words.tall = wordTexture(["TA", "KE"], (px) => `400 ${px}px ${FONT.brand}`, 700, { pad: 0.02 });
    for (const w of Object.values(words)) w.texture.colorSpace = THREE.NoColorSpace;
    u.tType.value = backdropType("TAKE");
    layout();
    updateEnv(true);
    return geometry;
  }
  const words = {};
  function layout() {
    const word = narrow ? words.tall : words.wide;
    if (!word) return;
    const w = narrow ? 5.5 : 15.2;
    u.tWord.value = word.texture;
    u.uWordBox.value.set(w, w / word.aspect, 0, narrow ? 1.35 : 0.55);
  }
  function resize(w, h, dpr) {
    narrow = w < 761 && h > w;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    u.uResY.value = h * dpr;
    floor.userData.resize(w, h, dpr);
    layout();
  }
  return { scene, camera, post, wall: u, chrome, envMap: envRT.texture, load, ignite, spin, updateKv, updateCovers, setCovers, resize, updateEnv, get igniting() { return intro.on; }, viewAt: (p) => (narrow ? tallView : wide).at(p), get narrow() { return narrow; }, get cover() { return covers.list.at(-1)?.texture || null; } };
}
