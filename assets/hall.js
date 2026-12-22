import * as THREE from "./vendor/three-r170.js?v=17";
import { Path, V3, aim, asset, band, clamp, ease, ease2, easeOut, FONT, lightCard, loadBytes, mirrorFloor, mix, wordTexture, cue } from "./kit.js?v=17";

export const R = 10, COLS = 46, ROWH = 0.95, FLOOR_Y = -2.15;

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

  const u = { uTime: { value: 0 }, uSwap: { value: 0 }, uScroll: { value: 0 }, tImg: { value: blank }, tImgB: { value: blank } };
  const wallMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: u,
    vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      precision highp float;
      uniform float uTime, uSwap, uScroll; uniform sampler2D tImg, tImgB; varying vec3 vPos;
      #define PI 3.14159265
      const float COLS = ${COLS.toFixed(1)}; const float ROWH = ${ROWH.toFixed(3)};
      float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
      float lineAA(float d, float w){ float f = fwidth(d); return 1.0 - smoothstep(w-f, w+f, d); }
      vec3 pick(vec2 uv, float lod, float sw){ return mix(texture2D(tImg, uv, lod).rgb, texture2D(tImgB, uv, lod).rgb, sw); }
      void main(){
        float th = atan(vPos.x, -vPos.z), y = vPos.y + uScroll;
        vec2 g = vec2(th/(2.0*PI)*COLS, y/ROWH);
        vec2 cell = floor(g), f = fract(g);
        float split = step(hash(cell + 7.13), 0.08);
        vec2 sub = floor(f*2.0)*split; f = mix(f, fract(f*2.0), split);
        float sz = mix(1.0, 0.5, split);
        vec2 id = cell*2.0 + sub;
        float h1 = hash(id*1.37 + 3.1), h2 = hash(id*2.71 + 9.4);
        vec2 e = min(f, 1.0-f)*vec2(1.4,1.0)*sz;
        float body = smoothstep(0.008, 0.02, min(e.x, e.y));
        vec2 led = fract(g*vec2(34.0,26.0));
        float mesh = 0.72 + 0.28*smoothstep(0.0,0.3,min(led.x,led.y));
        float moire = 0.86 + 0.14*sin((g.y*9.0 + sin(g.x*0.9 + h1*6.0 + uTime*0.35)*1.6)*PI);
        float horizon = 0.7 + 0.3*exp(-pow(vPos.y/2.2, 2.0));
        float sw = smoothstep(h2*0.8, h2*0.8 + 0.2, uSwap);
        vec2 big = vec2(g.x/11.0 + 0.5, vPos.y/9.4 + 0.5);
        float inBig = step(abs(g.x), 5.5)*step(abs(vPos.y), 4.7);
        vec2 small = (f - 0.5)*vec2(1.0, 1.0/1.4) + 0.5;
        vec3 col = mix(pick(clamp(small, 0.0, 1.0), 0.5, sw)*0.42, pick(clamp(big, 0.0, 1.0), 0.0, sw)*1.05, inBig);
        col = pow(col, vec3(1.05))*mesh*(0.92 + 0.08*moire)*(0.8 + 0.4*h1*(1.0-inBig))*horizon*(0.6 + 0.5*exp(-th*th*1.2))*1.15*body;
        vec2 gd = abs(fract(g*4.0) - 0.5);
        float fine = max(lineAA(0.5-gd.x, 0.02), lineAA(0.5-gd.y, 0.02));
        col += vec3(0.6,0.7,0.75)*fine*0.007;
        vec2 cf = abs(fract(g/2.0 + 0.5) - 0.5)*vec2(2.8, 2.0);
        float cross = lineAA(cf.x, 0.012)*step(cf.y, 0.1) + lineAA(cf.y, 0.012)*step(cf.x, 0.14);
        col += vec3(0.8,0.9,0.95)*min(cross,1.0)*0.105;
        gl_FragColor = vec4(col*exp(-pow(vPos.y/5.2, 2.0)), 1.0);
      }`,
  });
  const wallGeo = new THREE.CylinderGeometry(R, R, 26, 256, 64, true);
  const screenWall = new THREE.Mesh(wallGeo, wallMat);
  scene.add(screenWall);

  // one wave runs through everything: it leaves the water, crosses the floor and climbs the wall as if both were the same skin
  const sea = { uWaves: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -99, 0)) }, uMask: { value: 0 }, uTime: { value: 0 }, uDim: { value: 0 } };
  const WAVE = `
    uniform vec4 uWaves[4]; uniform float uMask;
    vec2 swell(float s, vec4 w){ float u = w.z - s; if (u <= 0.0) return vec2(0.0); float e = w.w*exp(-u*0.4)*smoothstep(0.0, 0.7, u); return vec2(sin(u*1.75), cos(u*1.75))*e; }`;

  const SPLIT = COLS * 3, TW = (Math.PI * 2 * R) / SPLIT, TH = ROWH / 2, ARC = 38, RISE = 23;
  const tile = {
    ...sea, uRelief: { value: 1 }, uGlow: { value: 1 }, uLine: { value: 0 }, uCalm: { value: calm ? 1 : 0 },
    tWord: { value: blank }, uWordBox: { value: new THREE.Vector4(1, 1, 0, 0) }, uLod: { value: 5 },
  };
  const tileMat = new THREE.ShaderMaterial({
    uniforms: tile,
    vertexShader: `
      attribute vec2 aAt; attribute vec2 aRnd;
      uniform vec4 uWordBox; uniform sampler2D tWord; uniform float uRelief, uLod;
      varying vec2 vAt, vRnd, vPart; varying vec3 vFace; varying float vAhead, vTilt, vOut, vInk;
      ${WAVE}
      void main(){
        float th = aAt.x; vec3 n = vec3(-sin(th), 0.0, cos(th)), side = vec3(cos(th), 0.0, sin(th));
        vec3 base = vec3(sin(th)*${R.toFixed(1)}, aAt.y, -cos(th)*${R.toFixed(1)});
        float push = 0.0, tilt = 0.0;
        for (int i = 0; i < 4; i++) {
          vec4 w = uWaves[i];
          float s = length(base.xz - w.xy) + (aAt.y - ${FLOOR_Y.toFixed(2)}) + (aRnd.x - 0.5)*0.35;
          vec2 k = swell(s, w); push += k.x; tilt += k.y;
          if (i == 0) vAhead = w.z - s;
        }
        vec2 wuv = vec2(th*${R.toFixed(1)} - uWordBox.z, aAt.y - uWordBox.w)/uWordBox.xy + 0.5;
        float inside = step(-0.02, wuv.x)*step(wuv.x, 1.02)*step(-0.02, wuv.y)*step(wuv.y, 1.02);
        vInk = textureLod(tWord, clamp(wuv, 0.0, 1.0), uLod).r*inside;
        float seen = mix(1.0, smoothstep(0.1, 1.4, vAhead), uMask);
        vOut = push*1.05 + (vInk*0.34 + (aRnd.y - 0.5)*0.05)*uRelief*seen;
        vTilt = tilt;
        vec3 p = position*vec3(${(TW * 0.984).toFixed(4)}, ${(TH * 0.984).toFixed(4)}, 1.1); p.z -= 0.55;
        float a = -tilt*0.62, c = cos(a), z = sin(a);
        p.yz = vec2(p.y*c - p.z*z, p.y*z + p.z*c);
        vec3 w = base + side*p.x + vec3(0.0, p.y, 0.0) + n*(p.z + vOut);
        vAt = vec2(th*${R.toFixed(1)} + position.x*${TW.toFixed(5)}, aAt.y + position.y*${TH.toFixed(4)}); vPart = position.xy; vFace = normal; vRnd = aRnd;
        gl_Position = projectionMatrix*viewMatrix*vec4(w, 1.0);
      }`,
    fragmentShader: `
      uniform vec4 uWordBox; uniform sampler2D tWord; uniform float uMask, uGlow, uTime, uLine, uCalm;
      varying vec2 vAt, vRnd, vPart; varying vec3 vFace; varying float vAhead, vTilt, vOut, vInk;
      void main(){
        vec2 wuv = (vAt - uWordBox.zw)/uWordBox.xy + 0.5, q = clamp(wuv, 0.0, 1.0);
        float inside = step(0.0, wuv.x)*step(wuv.x, 1.0)*step(0.0, wuv.y)*step(wuv.y, 1.0);
        float lit = mix(1.0, smoothstep(0.0, 0.55, vAhead - vRnd.y*0.25), uMask);
        float spill = textureLod(tWord, q, 6.5).r*exp(-length(max(abs(wuv - 0.5) - 0.5, 0.0)*uWordBox.xy)*0.75)*lit;
        float back = vAhead - vRnd.y*0.4, crest = (exp(-pow(back/0.16, 2.0))*2.6 + smoothstep(-0.1, 0.1, back)*exp(-max(back, 0.0)*2.4)*0.6)*uMask*uGlow;
        vec3 hot = vec3(1.0, 0.33, 0.09), col;
        if (vFace.z > 0.5) {
          vec2 led = fract(vec2(vAt.x/${((Math.PI * 2 * R) / COLS).toFixed(5)}*34.0, vAt.y/${ROWH.toFixed(3)}*26.0));
          float mesh = 0.72 + 0.28*smoothstep(0.0, 0.3, min(led.x, led.y));
          float ink = texture2D(tWord, q).r*inside*lit;
          float roll = 0.93 + 0.07*sin((vAt.y/${ROWH.toFixed(3)}*9.0 + sin(vAt.x*0.6 + vRnd.x*6.0 + uTime*0.35)*1.6)*3.14159);
          float tick = 1.0 - 0.45*step(0.988, fract(sin(dot(vRnd, vec2(91.7, 37.3)) + floor(uTime*3.0)*1.7)*4375.5))*(1.0 - uCalm);
          vec2 e = min(vPart + 0.5, 0.5 - vPart)*vec2(${TW.toFixed(4)}, ${TH.toFixed(4)});
          float rim = 1.0 - smoothstep(0.006, 0.02, min(e.x, e.y));
          vec3 face = vec3(0.0055, 0.006, 0.007)*(0.5 + vRnd.x)*mesh + vec3(0.034, 0.035, 0.037)*spill*(0.6 + 0.7*vRnd.y)*mesh;
          face += (vec3(0.02) + vec3(0.1)*spill)*rim;
          col = mix(face, vec3(1.32, 1.34, 1.36)*(0.66 + 0.34*mesh)*roll*tick*clamp(1.0 + vTilt*0.75, 0.12, 1.7), ink);
          col += vec3(0.6, 0.74, 0.86)*pow(max(vTilt, 0.0), 2.0)*(0.25 + 0.5*vRnd.x)*(0.35 + rim);
        } else {
          float near_ = textureLod(tWord, q, 4.5).r*inside*lit;
          float in_ = smoothstep(-0.02, 0.4, vOut);
          col = vec3(0.62, 0.63, 0.65)*near_*0.5*in_*(vFace.y > 0.5 ? 0.6 : 1.0) + vec3(0.05, 0.058, 0.066)*max(vOut, 0.0)*(vFace.y > 0.5 ? 1.6 : 0.4)*lit;
        }
        col += hot*crest*(vFace.z > 0.5 ? (0.4 + 0.8*vRnd.y)*mix(1.5, 0.35, vPart.y + 0.5) : 1.4);
        col += hot*uLine*exp(-pow((vAt.y - ${(FLOOR_Y + 0.03).toFixed(3)})/0.035, 2.0))*exp(-pow(vAt.x/4.2, 2.0))*2.4;
        gl_FragColor = vec4(col*exp(-pow(vAt.y/6.6, 2.0)), 1.0);
      }`,
  });
  const tileGeo = new THREE.BoxGeometry(1, 1, 1), N = ARC * 2 * RISE, at = new Float32Array(N * 2), rnd = new Float32Array(N * 2);
  const roll = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
  for (let j = 0, k = 0; j < RISE; j++) for (let i = -ARC; i < ARC; i++, k++) {
    at.set([((i + 0.5) / SPLIT) * Math.PI * 2, (j + 0.5) * TH + FLOOR_Y], k * 2);
    rnd.set([roll(i, j), roll(j + 40, i)], k * 2);
  }
  tileGeo.setAttribute("aAt", new THREE.InstancedBufferAttribute(at, 2));
  tileGeo.setAttribute("aRnd", new THREE.InstancedBufferAttribute(rnd, 2));
  const wallOf = () => { const m = new THREE.InstancedMesh(tileGeo, tileMat, N); m.frustumCulled = false; return m; };
  const tiles = wallOf();
  scene.add(tiles);

  const floor = mirrorFloor({
    w: 26, d: 26, y: FLOOR_Y, scale: lite ? 0.4 : 0.75, strength: 0.94, uniforms: sea,
    ground: `
      uniform float uTime, uDim;
      ${WAVE}
      vec4 ground(vec3 p){
        vec3 c = vec3(0.0016, 0.0018, 0.0022);
        vec2 slope = vec2(0.0);
        for (int i = 0; i < 4; i++) {
          vec4 w = uWaves[i]; vec2 d = p.xz - w.xy; float s = length(d);
          vec2 k = swell(s, w); slope += d/max(s, 0.05)*k.y;
          if (i == 0) c += vec3(1.0, 0.33, 0.09)*exp(-pow((w.z - s - 0.1)/0.16, 2.0))*uMask*w.w*0.8*smoothstep(0.1, 1.2, s);
        }
        float still = 0.012;
        slope += (vec2(vnoise(p.xz*1.3 + uTime*0.16), vnoise(p.zx*1.3 - uTime*0.13)) - 0.5)*still*2.0;
        mirrorK = mix(0.28 + 0.72*smoothstep(1.4, -2.2, p.z), 0.05 + 0.5*smoothstep(0.9, -4.5, p.z), uDim);
        mirrorShift = slope*vec2(0.05, 0.085)/max(1.0, distance(p, cameraPosition)*0.16);
        c += vec3(0.5, 0.6, 0.68)*pow(max(slope.y, 0.0), 2.0)*0.05;
        return vec4(c, 0.1 + 0.5*min(length(slope), 1.0));
      }`,
  });
  floor.userData.eye = camera;
  scene.add(floor);

  const envScene = new THREE.Scene();
  envScene.add(wallOf());
  const card = (w, h, pos, p, tint = [1, 1.02, 1.06]) => lightCard(envScene, w, h, pos, p * 0.55, tint);
  card(14, 3, [0, 8, 1], 5); card(2.2, 10, [-8, 1, 3], 4); card(2, 10, [8, 0, 1], 3); card(14, 0.8, [0, -3, 9], 2.2);
  card(0.8, 14, [-3.5, 0, 9], 2.4); card(8, 4, [0, 2, -9], 1.6); card(5, 0.6, [4, 5, 6], 6); card(1, 8, [4, 0, 9], 2); card(2, 0.4, [5, -5, 6], 2.5, [1, 0.55, 0.3]);
  const envRT = new THREE.WebGLCubeRenderTarget(lite ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cube = new THREE.CubeCamera(0.05, 60, envRT);
  envScene.add(cube);
  let envFrame = 0, envKey = "";
  function updateEnv(force) {
    if (!force && ++envFrame % (lite ? 8 : 4)) return;
    const key = [mark.position.x, mark.position.y, mark.position.z, tile.uRelief.value, tile.uLine.value, tile.uMask.value, sea.uWaves.value[0].z].map((v) => v.toFixed(3)).join("|");
    if (!force && key === envKey) return;
    envKey = key;
    cube.position.copy(mark.position);
    cube.update(renderer, envScene);
  }

  const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.07, envMap: envRT.texture, envMapIntensity: 1.25 });
  const mark = new THREE.Group();
  scene.add(mark);

  let narrow = false;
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
  const wide = views(false), tallView = views(true);

  // the outline in the html and the chrome here share these numbers, that is why one can turn into the other without a jump
  const GATE = { cam: V3(0, -1.35, 4.6), z: -2.6, gap: 0.3 };
  const HIT = 0.56, SETTLE = 4.4;
  const intro = { on: false, start: 0, hit: false, left: false, scale: 1 };
  const pulse = { x: 0.5, y: 0.5, r: 0, a: 0 };
  const waves = [];
  let slot = 1;
  function splash(x, z, power, main = false) {
    const i = main ? 0 : slot;
    if (!main) slot = slot % 3 + 1;
    waves[i] = { x, z, power, at: performance.now(), speed: main ? 1.3 : 0.85, reach: main ? 27 : 13 };
  }
  function runWaves() {
    sea.uWaves.value.forEach((v, i) => {
      const w = waves[i];
      if (!w) return void v.set(0, 0, -99, 0);
      const t = (performance.now() - w.at) / 1000;
      if (t > 7) { waves[i] = null; return void v.set(0, 0, i ? -99 : 60, 0); }
      v.set(w.x, w.z, w.reach * (1 - Math.exp(-w.speed * Math.pow(t, 1.12))), w.power * Math.exp(-t * (i ? 1.1 : 0.62)));
    });
  }
  function ignite(quick) {
    Object.assign(intro, { on: !calm, start: performance.now() - (quick ? 240 : 0), hit: false, left: false });
  }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), water = new THREE.Plane(V3(0, 1, 0), -FLOOR_Y), spot = V3();
  function touch(x, y) {
    if (calm || intro.on) return;
    ray.setFromCamera(ndc.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera);
    if (ray.ray.intersectPlane(water, spot) && Math.hypot(spot.x, spot.z) < R) return splash(spot.x, spot.z, 0.42), cue("drip");
    const d = ray.ray.direction, o = ray.ray.origin, a = d.x * d.x + d.z * d.z, b = o.x * d.x + o.z * d.z, k = (-b + Math.sqrt(b * b - a * (o.x * o.x + o.z * o.z - R * R))) / a;
    spot.copy(o).addScaledVector(d, k);
    // hitting the wall sends the wave up from the water right under it, slower the higher the finger
    splash(spot.x * 0.98, spot.z * 0.98, 0.34); cue("drip");
  }

  const drag = { x: 0, y: 0, vx: 0, vy: 0 };
  function spin(dx, dy) { drag.vx = dx * 6; drag.vy = dy * 4; drag.x += dx * 6; drag.y += dy * 4; }

  const pose = { x: 0, y: 0, z: 0, s: 1, rx: 0, ry: 0 }, low = V3();
  let drip = 0;
  function updateKv(p, t, dt, pointer, lit) {
    const since = intro.on ? (performance.now() - intro.start) / 1000 : lit ? SETTLE : 0;
    if (intro.on && since >= SETTLE) intro.on = false;
    const waiting = !lit, s = narrow ? 1 : 1.36, floorAt = (h) => FLOOR_Y + h + 0.889 * s;
    drag.vx *= 0.94; drag.vy *= 0.94;
    drag.x = (drag.x + drag.vx * dt * 3) * 0.985; drag.y = (drag.y + drag.vy * dt * 3) * 0.96;

    const view = (narrow ? tallView : wide).at(p), out = band(p, 0.3, 0.66), sway = calm ? 0 : Math.sin(t * 0.35) * 0.14;
    pose.x = (narrow ? 0.05 : 0.62) + out * out * 1.5;
    pose.y = (narrow ? 0.05 : -0.42) + band(p, 0, 0.4) * 0.2 + out * out * 2.6;
    pose.z = (narrow ? -2.1 : -1.5) + out * out * 3.6;
    pose.rx = 0.1 - out * 0.7 + drag.y + pointer.y * 0.12; pose.ry = -0.35 + p * 1.6 + sway + drag.x + pointer.x * 0.25;
    mark.visible = p < 0.68;
    mark.scale.setScalar(s);

    const home = waiting ? 0 : ease2(band(since, 1.05, 3.5));
    if (home < 1) {
      const rise = floorAt(GATE.gap) + (waiting && !calm ? Math.sin(t * 0.9) * 0.02 * band(t - drip, 0, 2) : 0);
      const windup = Math.sin(Math.PI * 0.5 * band(since, 0, 0.22)) * 0.15, k = band(since, 0.2, HIT + 0.05), sink = easeOut(band(since, HIT + 0.05, 1.2));
      const y = rise + windup * (1 - k * k) - (GATE.gap + 0.12) * k * k - sink * 0.62;
      const lean = band(since, 0.05, HIT) * 0.16;
      mark.position.set(mix(0, pose.x, home), mix(y, pose.y, home), mix(GATE.z, pose.z, home));
      mark.rotation.set(mix(lean, pose.rx, home), mix(-sink * 0.5, pose.ry, home), mix(-lean * 0.6, 0, home));
      if (!waiting && since >= HIT && !intro.hit) { intro.hit = true; splash(0, GATE.z, 1, true); cue("drop"); }
      if (since > 1.95 && !intro.left) { intro.left = true; splash(mark.position.x, mark.position.z, 0.4); }
    } else {
      mark.position.set(pose.x, pose.y, pose.z);
      mark.rotation.set(pose.rx, pose.ry, 0);
    }

    // the camera takes the hit: it is thrown back, springs and then walks to its place
    const after = since - HIT, spring = intro.on && after > 0 ? Math.exp(-after * 2.3) : 0, walk = waiting ? 0 : ease2(band(since, 0.5, 3.6));
    const v = { pos: V3().lerpVectors(GATE.cam, view.pos, walk), look: V3().lerpVectors(low.set(0, GATE.cam.y, -6), view.look, walk), fov: mix(narrow ? 58 : 41, view.fov, walk), roll: view.roll * walk };
    v.pos.y += spring * Math.sin(after * 6.2) * 0.2; v.pos.z += spring * Math.sin(after * 4.4) * 0.5;
    v.fov += spring * Math.sin(after * 6.6) * 9;
    aim(camera, v, pointer, 0.18 * walk * (1 - band(p, 0.4, 0.6)));
    camera.updateMatrixWorld();

    runWaves();
    const w = waves[0];
    pulse.a = 0;
    if (intro.on && w && after > 0) {
      low.set(w.x, FLOOR_Y, w.z).project(camera);
      Object.assign(pulse, { x: low.x * 0.5 + 0.5, y: low.y * 0.5 + 0.5, r: 1.9 * (1 - Math.exp(-after * 1.9)), a: 0.17 * Math.exp(-after * 1.5) * band(after, 0, 0.08) });
    }
    sea.uTime.value = t; sea.uDim.value = walk;
    sea.uMask.value = waiting || (intro.on && since < 3.2) ? 1 : 0;
    tile.uLine.value = waiting ? band(t, 0, 1.2) : 1 - band(since, HIT, HIT + 0.35);
    tile.uRelief.value = (1 - ease(band(p, 0.36, 0.56))) * (intro.on ? ease(band(since, 1, 2.6)) : 1);
    screenWall.visible = false; tiles.visible = floor.visible = true;
    post.fade = 0; post.k = mix(0.02, 0.16, walk) * (1 - band(p, 0.4, 0.7) * 0.7);
    post.bloom = 0.17; post.ca = 0.8;
    if (mark.visible) updateEnv(false);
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
    mark.visible = tiles.visible = floor.visible = false; screenWall.visible = true;
    const list = covers.list, count = Math.max(1, list.length);
    const at = clamp(p * 1.18 - 0.05) * (count - 1 + 0.001), i0 = Math.floor(at), i1 = Math.min(list.length - 1, i0 + 1);
    u.uTime.value = t; pulse.a = 0;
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
    layout();
    updateEnv(true);
    return geometry;
  }
  const words = {};
  function layout() {
    const word = narrow ? words.tall : words.wide;
    if (!word) return;
    const w = narrow ? 5.5 : 15.2;
    tile.tWord.value = word.texture;
    tile.uWordBox.value.set(w, w / word.aspect, 0, narrow ? 1.35 : 0.55);
    tile.uLod.value = Math.log2((word.texture.image.width * TW) / w);
  }
  function resize(w, h, dpr) {
    narrow = w < 761 && h > w;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    floor.userData.resize(w, h, dpr);
    layout();
  }
  return {
    scene, camera, post, pulse, tile, load, ignite, spin, touch, updateKv, updateCovers, setCovers, resize,
    viewAt: (p) => (narrow ? tallView : wide).at(p),
    get igniting() { return intro.on; },
    get cover() { return covers.list.at(-1)?.texture || null; },
  };
}
