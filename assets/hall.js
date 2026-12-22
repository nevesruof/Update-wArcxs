import * as THREE from "./vendor/three-r170.js?v=19";
import { cutPath } from "./cut.js?v=19";
import { Path, V3, aim, band, clamp, ease, ease2, easeOut, lightCard, mirrorFloor, mix, cue } from "./kit.js?v=19";

export const R = 10, COLS = 46, ROWH = 0.95, FLOOR_Y = -2.15, SPLIT = COLS * 3, TW = (Math.PI * 2 * R) / SPLIT;
// a world hangs on the wall at this size, from the water up
export const FRAME = { h: 23 * (ROWH / 2), w: (23 * (ROWH / 2) * 16) / 9 };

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

  const TH = ROWH / 2, ARC = 38, RISE = 31;
  // each face of a tile holds a picture of the wall: the light of TAKE or one of the worlds of skell. turning them over changes the room
  const tile = {
    ...sea, uLine: { value: 0 }, uCalm: { value: calm ? 1 : 0 }, uTurn: { value: new THREE.Vector3(0, 0, -99) }, uKind: { value: new THREE.Vector2(0, 0) }, uShade: { value: 1 },
    tA: { value: blank }, tB: { value: blank }, tDepthA: { value: blank }, tDepthB: { value: blank }, uPar: { value: new THREE.Vector2() },
    tWord: { value: blank }, uWordBox: { value: new THREE.Vector4(1, 1, 0, 0) }, uWordUp: { value: new THREE.Vector2() }, uInkA: { value: V3(1, 1, 1) }, uInkB: { value: V3(1, 1, 1) },
  };
  const PICTURE = `
    const vec4 FRAME = vec4(${FRAME.w.toFixed(3)}, ${FRAME.h.toFixed(3)}, 0.0, ${(FLOOR_Y + FRAME.h / 2).toFixed(3)});
    vec2 frameUv(vec2 at){ return (at - FRAME.zw)/FRAME.xy + 0.5; }`;
  const tileMat = new THREE.ShaderMaterial({
    uniforms: tile,
    vertexShader: `
      attribute vec2 aAt; attribute vec2 aRnd;
      uniform vec3 uTurn; uniform vec2 uKind; uniform float uTime, uCalm;
      varying vec2 vAt, vRnd, vPart; varying vec3 vFace; varying float vAhead, vTilt, vOut, vFlip, vTick;
      ${WAVE}
      void main(){
        float th = aAt.x; vec3 n = vec3(-sin(th), 0.0, cos(th)), side = vec3(cos(th), 0.0, sin(th));
        vec3 base = vec3(sin(th)*${R.toFixed(1)}, aAt.y, -cos(th)*${R.toFixed(1)});
        float push = 0.0, tilt = 0.0, jitter = (aRnd.x - 0.5)*0.35;
        for (int i = 0; i < 4; i++) {
          vec4 w = uWaves[i];
          float s = length(base.xz - w.xy) + (aAt.y - ${FLOOR_Y.toFixed(2)}) + jitter;
          vec2 k = swell(s, w); push += k.x; tilt += k.y;
          if (i == 0) vAhead = w.z - s;
        }
        float s = length(base.xz - uTurn.xy) + (aAt.y - ${FLOOR_Y.toFixed(2)})*0.9 + jitter*2.0;
        float flip = smoothstep(0.0, 2.6, uTurn.z - s), going = smoothstep(0.0, 0.06, flip)*(1.0 - smoothstep(0.96, 1.0, flip));
        // the wall that shows light is never quite still, the one that shows a world has to be flat
        float alive = 1.0 - max(step(0.5, uKind.x), smoothstep(0.0, 0.2, flip));
        float drift = sin(th*7.0 + uTime*0.5 + aRnd.x*2.0)*sin(aAt.y*1.3 - uTime*0.36)*(1.0 - uCalm);
        vOut = push*1.05 + ((aRnd.y - 0.5)*0.12 + drift*0.09)*alive;
        vTilt = tilt + drift*0.16*alive; vFlip = flip;
        float deep = mix(1.1, 0.05, max(going, step(0.99, flip)));
        vec3 p = position*vec3(${TW.toFixed(5)}*mix(1.0, 0.95, going), ${TH.toFixed(5)}*mix(1.0, 0.93, going), deep);
        float a = -tilt*0.62 + flip*3.14159, c = cos(a), z = sin(a);
        p.z -= 0.55*step(flip, 0.001)*(deep/1.1);
        p.yz = vec2(p.y*c - p.z*z, p.y*z + p.z*c);
        vec3 w = base + side*p.x + vec3(0.0, p.y, 0.0) + n*(p.z + vOut + going*0.35);
        vAt = vec2(th*${R.toFixed(1)} + position.x*${TW.toFixed(5)}, aAt.y + position.y*${TH.toFixed(5)}*(normal.z < -0.5 ? -1.0 : 1.0));
        vPart = position.xy; vFace = normal; vRnd = aRnd;
        vTick = 1.0 - 0.3*step(0.99, fract(sin(dot(aRnd, vec2(91.7, 37.3)) + floor(uTime*2.0)*1.7)*4375.5))*(1.0 - uCalm);
        gl_Position = projectionMatrix*viewMatrix*vec4(w, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D tA, tB, tDepthA, tDepthB, tWord; uniform vec4 uWordBox; uniform vec2 uKind, uPar, uWordUp; uniform vec3 uInkA, uInkB; uniform float uMask, uTime, uLine, uCalm, uShade;
      varying vec2 vAt, vRnd, vPart; varying vec3 vFace; varying float vAhead, vTilt, vOut, vFlip, vTick;
      ${PICTURE}
      // the name stands in the sky of the picture: hills and trees stay in front of it
      vec3 world(sampler2D map, sampler2D deep, float up, vec3 ink){
        vec2 uv = frameUv(vAt); uv += uPar*(texture2D(deep, uv).r - 0.4);
        vec3 c = texture2D(map, uv).rgb; float sky = texture2D(deep, uv).g;
        vec2 q = (vAt - uWordBox.zw)/uWordBox.xy + 0.5; q.y += (1.0 - up)*1.15; q.x -= uPar.x*0.9;
        float word = texture2D(tWord, clamp(q, 0.0, 1.0)).r*step(0.0, q.x)*step(q.x, 1.0)*step(0.0, q.y)*step(q.y, 1.0);
        return mix(c, ink, word*smoothstep(0.35, 0.65, sky))*1.12;
      }
      vec3 light(){
        float h = vAt.y - ${FLOOR_Y.toFixed(2)};
        float rise = exp(-pow(max(h - 0.9, 0.0)/3.3, 2.0))*(0.5 + 0.5*smoothstep(0.0, 1.2, h)), wide = exp(-pow(vAt.x/8.2, 2.0));
        vec2 e = min(vPart + 0.5, 0.5 - vPart)*vec2(${TW.toFixed(4)}, ${TH.toFixed(4)});
        float seam = smoothstep(0.004, 0.02, min(e.x, e.y));
        float own = 0.8 + 0.2*vRnd.x + vTilt*0.8;
        return (mix(vec3(1.0, 0.8, 0.62), vec3(1.0, 0.985, 0.96), smoothstep(0.02, 0.5, rise*wide))*rise*wide*0.92*clamp(own, 0.1, 1.6)*vTick + vec3(0.004, 0.0045, 0.005)*(0.5 + vRnd.x))*mix(mix(0.8, 0.2, clamp(abs(vTilt)*1.6, 0.0, 1.0)), 1.0, seam);
      }
      void main(){
        float lit = mix(1.0, smoothstep(0.0, 0.55, vAhead - vRnd.y*0.25), uMask);
        float back = vAhead - vRnd.y*0.4, crest = (exp(-pow(back/0.16, 2.0))*2.6 + smoothstep(-0.1, 0.1, back)*exp(-max(back, 0.0)*2.4)*0.6)*uMask;
        vec3 hot = vec3(1.0, 0.33, 0.09), col;
        if (vFace.z > 0.5) col = uKind.x > 0.5 ? world(tA, tDepthA, uWordUp.x, uInkA) : light()*lit + vec3(0.004, 0.0045, 0.005)*(1.0 - lit);
        else if (vFace.z < -0.5) col = world(tB, tDepthB, uWordUp.y, uInkB);
        else col = vec3(0.05, 0.052, 0.056)*(vFace.y > 0.5 ? 1.0 : 0.3)*(0.3 + max(vOut, 0.0)*2.0)*lit*(1.0 - 0.7*uKind.x);
        col *= 0.55 + 0.45*abs(cos(vFlip*3.14159));
        col += hot*crest*(abs(vFace.z) > 0.5 ? (0.4 + 0.8*vRnd.y)*mix(1.5, 0.35, vPart.y + 0.5) : 1.4);
        col += hot*uLine*exp(-pow((vAt.y - ${(FLOOR_Y + 0.03).toFixed(3)})/0.035, 2.0))*exp(-pow(vAt.x/4.2, 2.0))*2.4;
        gl_FragColor = vec4(col*uShade, 1.0);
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
    w: 26, d: 26, y: FLOOR_Y, scale: lite ? 0.5 : 0.75, strength: 0.94, uniforms: sea,
    ground: `
      uniform float uTime, uDim;
      ${WAVE}
      vec4 ground(vec3 p){
        vec3 c = vec3(0.0016, 0.0018, 0.0022);
        vec2 slope = vec2(0.0);
        for (int i = 0; i < 4; i++) {
          vec4 w = uWaves[i]; vec2 d = p.xz - w.xy; float s = length(d);
          vec2 k = swell(s, w); slope += d/max(s, 0.05)*k.y;
          if (i == 0) c += vec3(1.0, 0.33, 0.09)*exp(-pow((w.z - s - 0.1)/0.16, 2.0))*uMask*w.w*0.8*smoothstep(0.1, 1.2, s) + vec3(0.32, 0.31, 0.3)*exp(-pow((w.z - s - 0.15)/0.3, 2.0))*(1.0 - uMask)*w.w;
        }
        float still = 0.012;
        slope += (vec2(vnoise(p.xz*1.3 + uTime*0.16), vnoise(p.zx*1.3 - uTime*0.13)) - 0.5)*still*2.0;
        mirrorK = mix(0.28 + 0.72*smoothstep(1.4, -2.2, p.z), 0.05 + 0.6*smoothstep(1.2, -4.5, p.z), uDim);
        mirrorShift = slope*vec2(0.05, 0.085)/max(1.0, distance(p, cameraPosition)*0.16);
        c += vec3(0.5, 0.6, 0.68)*pow(max(slope.y, 0.0), 2.0)*0.05;
        return vec4(c, 0.1 + 0.5*min(length(slope), 1.0));
      }`,
  });
  floor.userData.eye = camera;
  scene.add(floor);

  const envScene = new THREE.Scene();
  envScene.add(wallOf());
  const cards = new THREE.Group();
  envScene.add(cards);
  const card = (w, h, pos, p, tint = [1, 1.02, 1.06]) => lightCard(cards, w, h, pos, p * 0.55, tint);
  card(14, 3, [0, 8, 1], 5); card(2.2, 10, [-8, 1, 3], 4); card(2, 10, [8, 0, 1], 3); card(14, 0.8, [0, -3, 9], 2.2);
  card(0.8, 14, [-3.5, 0, 9], 2.4); card(8, 4, [0, 2, -9], 1.6); card(5, 0.6, [4, 5, 6], 6); card(1, 8, [4, 0, 9], 2); card(2, 0.4, [5, -5, 6], 2.5, [1, 0.55, 0.3]);
  const envRT = new THREE.WebGLCubeRenderTarget(lite ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cube = new THREE.CubeCamera(0.05, 60, envRT);
  envScene.add(cube);
  let envFrame = 0, envKey = "";
  function updateEnv(from, force) {
    if (!force && ++envFrame % (lite ? 8 : 4)) return;
    const key = [from.x, from.y, from.z, tile.uLine.value, tile.uMask.value, tile.uTurn.value.z, tile.uKind.value.x, sea.uWaves.value[0].z].map((v) => v.toFixed(2)).join("|");
    if (!force && key === envKey) return;
    envKey = key;
    cube.position.copy(from);
    cube.update(renderer, envScene);
  }

  const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.07, envMap: envRT.texture, envMapIntensity: 1.25 });
  // T, the emblem, K, E: four pieces cut from the same metal, and the emblem is the A
  const word = [0, 1, 2, 3].map(() => { const g = new THREE.Group(); scene.add(g); return g; }), mark = word[1];

  let narrow = false;
  const SLOTS = { wide: { s: 0.9, at: [[-2.86, -0.4], [-0.98, -0.4], [0.93, -0.4], [2.72, -0.4]] }, tall: { s: 0.81, at: [[-0.88, 1.28], [0.86, 1.26], [-0.86, -0.47], [0.83, -0.47]] } };
  const slot = (i) => { const { at } = narrow ? SLOTS.tall : SLOTS.wide, [x, y] = at[i]; return { x, y, z: -2.15 + x * x * 0.05, yaw: -x * 0.07 }; };
  const views = (n) => new Path(n
    ? [
        { p: 0, pos: V3(-0.12, -1.05, 4.6), look: V3(0, -0.42, -6), fov: 58 },
        { p: 0.28, pos: V3(0.1, -1.25, 4.3), look: V3(0, -0.5, -6), fov: 58 },
        { p: 0.5, pos: V3(0, -1.45, 3.9), look: V3(0, -0.9, -6), fov: 58 },
      ]
    : [
        { p: 0, pos: V3(-0.5, -1.2, 4.6), look: V3(0.1, -0.62, -6), fov: 41 },
        { p: 0.28, pos: V3(0.35, -1.4, 4.2), look: V3(0, -0.7, -6), fov: 41 },
        { p: 0.5, pos: V3(0, -1.5, 3.9), look: V3(0, -1.0, -6), fov: 42 },
      ]);
  const wide = views(false), tallView = views(true);

  // the outline in the html and the chrome here share these numbers, that is why one can turn into the other without a jump
  const GATE = { cam: V3(0, -1.35, 4.6), z: -2.6, gap: 0.3 };
  const HIT = 0.56, SETTLE = 4.4;
  const intro = { on: false, start: 0, hit: false, out: [] };
  const pulse = { x: 0.5, y: 0.5, r: 0, a: 0 };
  const waves = [];
  let next = 1;
  function splash(x, z, power, main = false) {
    const i = main ? 0 : next;
    if (!main) next = next % 3 + 1;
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
    Object.assign(intro, { on: !calm, start: performance.now() - (quick ? 240 : 0), hit: false, out: [] });
  }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), water = new THREE.Plane(V3(0, 1, 0), -FLOOR_Y), spot = V3();
  function touch(x, y) {
    if (calm || intro.on) return;
    ray.setFromCamera(ndc.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera);
    if (!ray.ray.intersectPlane(water, spot) || Math.hypot(spot.x, spot.z) > R) {
      // a finger on the wall sends the wave up from the water right under it
      const d = ray.ray.direction, o = ray.ray.origin, a = d.x * d.x + d.z * d.z, b = o.x * d.x + o.z * d.z;
      spot.copy(o).addScaledVector(d, (-b + Math.sqrt(b * b - a * (o.x * o.x + o.z * o.z - R * R))) / a).multiplyScalar(0.98);
    }
    splash(spot.x, spot.z, 0.4); cue("drip");
  }

  const drag = { x: 0, y: 0, vx: 0, vy: 0 };
  function spin(dx, dy) { drag.vx = dx * 6; drag.vy = dy * 4; drag.x += dx * 6; drag.y += dy * 4; }

  const low = V3(), overshoot = (k) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
  function updateKv(p, t, dt, pointer, lit) {
    const since = intro.on ? (performance.now() - intro.start) / 1000 : lit ? SETTLE : 0;
    if (intro.on && since >= SETTLE) intro.on = false;
    const waiting = !lit, gate = narrow ? 1 : 1.36, floorAt = (h, s) => FLOOR_Y + h + 0.889 * s, size = (narrow ? SLOTS.tall : SLOTS.wide).s;
    drag.vx *= 0.94; drag.vy *= 0.94;
    drag.x = (drag.x + drag.vx * dt * 3) * 0.975; drag.y = (drag.y + drag.vy * dt * 3) * 0.95;
    const breath = (i) => (calm ? 0 : Math.sin(t * 0.6 + i * 1.3) * 0.02);

    // the letters come out of the water one by one behind the wave and go back the same way
    [0, 2, 3].forEach((i, n) => {
      const g = word[i], a = slot(i), from = HIT + 0.42 + n * 0.2;
      const up = waiting ? 0 : overshoot(band(since, from, from + 1.9)), gone = ease2(band(p, 0.2 + n * 0.045, 0.4 + n * 0.045)), k = up * (1 - gone);
      g.visible = k > 0.001;
      if (!g.visible) return;
      if (intro.on && since > from + 0.3 && !intro.out[n]) { intro.out[n] = true; splash(a.x, a.z, 0.3); }
      g.scale.setScalar(size);
      g.position.set(a.x, mix(FLOOR_Y - 1.1 * size, a.y + breath(i), k), a.z);
      g.rotation.set((1 - k) * -0.7 + pointer.y * 0.1 + drag.y * 0.5, a.yaw + (1 - k) * 0.7 + pointer.x * 0.16 + drag.x * 0.5, 0);
    });

    const home = waiting ? 0 : ease2(band(since, 1.05, 3.3)), a = slot(1), again = ease2(band(p, 0.26, 0.42)), fall = band(p, 0.44, 0.5), under = band(p, 0.5, 0.58);
    const lift_ = floorAt(GATE.gap, gate) + (waiting && !calm ? Math.sin(t * 0.9) * 0.02 : 0);
    const windup = Math.sin(Math.PI * 0.5 * band(since, 0, 0.22)) * 0.15, k = band(since, 0.2, HIT + 0.05), sink = easeOut(band(since, HIT + 0.05, 1.2)), lean = band(since, 0.05, HIT) * 0.16;
    const dropped = waiting ? lift_ : lift_ + windup * (1 - k * k) - (GATE.gap + 0.12) * k * k - sink * 0.62;
    const s = mix(mix(gate, size * 1.06, home), size * 1.06, 0), top = FLOOR_Y + 0.42 + 0.889 * s;
    mark.visible = p < 0.585;
    mark.scale.setScalar(s);
    mark.position.set(mix(mix(0, a.x, home), 0, again), mix(mix(dropped, a.y + breath(1), home), top, again) - fall * fall * 0.5 - easeOut(under) * 2.4 * s, mix(mix(GATE.z, a.z, home), GATE.z, again));
    mark.rotation.set(mix(lean, pointer.y * 0.12 + drag.y, home), mix(-sink * 0.5, a.yaw + pointer.x * 0.2 + drag.x + again * 6.283, home), mix(-lean * 0.6, 0, home));
    if (!waiting && intro.on && since >= HIT && !intro.hit) { intro.hit = true; splash(0, GATE.z, 1, true); cue("drop"); }

    // the camera takes the hit: it is thrown back, springs and then walks to its place
    const view = (narrow ? tallView : wide).at(p), after = since - HIT, spring = intro.on && after > 0 ? Math.exp(-after * 2.3) : 0, walk = waiting ? 0 : ease2(band(since, 0.5, 3.6));
    const v = { pos: V3().lerpVectors(GATE.cam, view.pos, walk), look: V3().lerpVectors(low.set(0, GATE.cam.y, -6), view.look, walk), fov: mix(narrow ? 58 : 41, view.fov, walk) };
    v.pos.y += spring * Math.sin(after * 6.2) * 0.2; v.pos.z += spring * Math.sin(after * 4.4) * 0.5;
    v.fov += spring * Math.sin(after * 6.6) * 9;
    aim(camera, v, pointer, 0.16 * walk);
    camera.updateMatrixWorld();

    runWaves();
    pulse.a = 0;
    if (intro.on && waves[0] && after > 0) {
      low.set(waves[0].x, FLOOR_Y, waves[0].z).project(camera);
      Object.assign(pulse, { x: low.x * 0.5 + 0.5, y: low.y * 0.5 + 0.5, r: 1.9 * (1 - Math.exp(-after * 1.9)), a: 0.17 * Math.exp(-after * 1.5) * band(after, 0, 0.08) });
    }
    sea.uTime.value = t; sea.uDim.value = walk;
    sea.uMask.value = waiting || (intro.on && since < 3.2) ? 1 : 0;
    tile.uLine.value = waiting ? band(t, 0, 1.2) : 1 - band(since, HIT, HIT + 0.35);
    tile.uTurn.value.set(0, GATE.z, -99); tile.uKind.value.set(0, 0); tile.uShade.value = 1; tile.uPar.value.set(0, 0);
    clear();
    screenWall.visible = false; tiles.visible = floor.visible = cards.visible = true;
    Object.assign(post, { fade: 0, k: mix(0.02, 0.1, walk), bloom: 0.16, ca: 0.6, vig: 1 });
    if (p < 0.585) updateEnv(low.set(0, narrow ? 0.4 : -0.3, -2), false);
  }

  const covers = { list: [], from: null, at: 0 };
  function setCovers(list, release) {
    if (covers.from) release(covers.from);
    covers.from = covers.list.length ? covers.list : null;
    covers.at = performance.now();
    covers.list = list;
    covers.release = release;
  }
  // skell hangs its things in this same scene. whoever draws next has to find the room empty, even after a jump
  const guests = [];
  const clear = () => guests.forEach((g) => { g.visible = false; });
  function updateCovers(p, t, pointer) {
    clear();
    word.forEach((g) => { g.visible = false; }); tiles.visible = floor.visible = false; screenWall.visible = true;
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
    Object.assign(post, { bloom: 0.6, k: 0.22, ca: 1, vig: 1, fade: 0 });
  }

  async function load() {
    const cut = ["letterT", "markPath", "letterK", "letterE"].map(cutPath);
    cut.forEach((g, i) => word[i].add(new THREE.Mesh(g, chrome)));
    updateEnv(low.set(0, -0.3, -2), true);
    return cut[1];
  }
  function resize(w, h, dpr) {
    narrow = w < 761 && h > w;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    floor.userData.resize(w, h, dpr);
  }
  return {
    scene, camera, guests, post, pulse, sea, tile, cards, envMap: envRT.texture, PICTURE, load, ignite, spin, touch, splash, updateKv, updateCovers, updateEnv, setCovers, resize,
    get narrow() { return narrow; },
    get igniting() { return intro.on; },
    get cover() { return covers.list.at(-1)?.texture || null; },
  };
}
