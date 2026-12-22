import * as THREE from "./vendor/three-r170.js?v=19";
import { Path, V3, aim, band, clamp, cue, ease, ease2, lift, mirrorFloor, mix, NOISE, shape, tall, wallPicture, wordTexture } from "./kit.js?v=19";
import { FRAME, R, ROWH, SPLIT, TW } from "./hall.js?v=19";

// how much of the page each part takes, in screens. index.html counts with the same three numbers
const COMING = 1.7, EACH = 1.1, LEAVING = 1;
const COVER = "vec2 cover(vec2 uv, float t){ vec2 s = uAspect > t ? vec2(1.0, t/uAspect) : vec2(uAspect/t, 1.0); return (uv - 0.5)*s + 0.5; }";

function slab(blank) {
  const shared = { tMap: { value: blank }, uAspect: { value: 1.78 }, uTex: { value: 1.78 }, uLift: { value: 1 }, uGain: { value: 1 }, uSize: { value: V3(1, 1, 0.3) }, uBend: { value: 0 }, uR: { value: 7 } };
  const face = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1, 48, 1, 1), new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { ...shared, uLine: { value: 0 }, uGlass: { value: 1 } },
    vertexShader: `
      uniform vec3 uSize; uniform float uBend, uR; varying vec3 vAt, vFace, vN, vW;
      void main(){
        vec3 q = position*uSize, n = normal; q.z -= uSize.z*0.5;
        vAt = position + 0.5; vFace = normal;
        if (uBend > 0.0001) { float r = uR/uBend, a = q.x/r; q = vec3(sin(a)*(r + q.z), q.y, cos(a)*(r + q.z) - r); n = vec3(n.x*cos(a) + n.z*sin(a), n.y, n.z*cos(a) - n.x*sin(a)); }
        vec4 w = modelMatrix*vec4(q, 1.0); vW = w.xyz; vN = mat3(modelMatrix)*n;
        gl_Position = projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `
      uniform sampler2D tMap; uniform float uAspect, uTex, uLift, uGain, uLine, uGlass; varying vec3 vAt, vFace, vN, vW;
      ${COVER}
      void main(){
        vec3 v = normalize(cameraPosition - vW), n = normalize(vN), r = reflect(-v, n);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 col;
        if (vFace.z > 0.5) col = pow(texture2D(tMap, cover(vAt.xy, uTex)).rgb, vec3(uLift));
        else {
          vec2 edge = clamp(vAt.xy, 0.012, 0.988);
          vec3 lit = pow(textureLod(tMap, cover(edge, uTex), 3.0).rgb, vec3(uLift*0.85));
          float back = vFace.z < -0.5 ? 0.12 : mix(0.16, 1.7, pow(max(vAt.z, 0.0), 3.0));
          col = lit*back + vec3(0.5, 0.56, 0.62)*smoothstep(0.965, 1.0, vAt.z)*step(-0.5, vFace.z);
        }
        float tube = smoothstep(0.35, 0.4, r.y)*smoothstep(0.52, 0.47, r.y)*smoothstep(0.75, 0.3, abs(r.x));
        col = col*uGain + (vec3(0.9, 0.95, 1.0)*(tube*0.1 + fres*0.32))*uGlass;
        col = mix(col, vec3(4.2, 4.1, 3.9), uLine);
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
  return { face, shared };
}
// the picture keeps going after the glass: i march straight back through it and let every pixel drag its own colour
function beam(shared, steps) {
  const reach = { uReach: { value: 8.5 }, uSpread: { value: 0.035 }, uPower: { value: 1 }, uTime: { value: 0 } };
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({
    uniforms: { ...shared, ...reach }, transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform vec3 uSize; uniform float uReach, uSpread; varying vec3 vP; varying vec3 vEye;
      void main(){
        float grow = 1.0 + uReach*uSpread;
        vP = vec3(position.xy*uSize.xy*grow, (position.z - 0.5)*(uReach + 1.0));
        vEye = (inverse(modelMatrix)*vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(vP, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D tMap; uniform vec3 uSize; uniform float uAspect, uTex, uLift, uBend, uR, uReach, uSpread, uPower, uTime; varying vec3 vP; varying vec3 vEye;
      ${COVER}
      float grain(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      void main(){
        vec3 d = normalize(vP - vEye), inv = 1.0/d;
        float grow = 1.0 + uReach*uSpread;
        vec3 lo = vec3(-uSize.xy*grow*0.5, -uReach - 1.0), hi = vec3(uSize.xy*grow*0.5, 0.0);
        vec3 a = (lo - vEye)*inv, b = (hi - vEye)*inv, n = min(a, b), f = max(a, b);
        float t0 = max(max(max(n.x, n.y), n.z), 0.0), t1 = min(min(f.x, f.y), f.z);
        if (t1 <= t0) discard;
        float dt = (t1 - t0)/${steps}.0, t = t0 + dt*grain(gl_FragCoord.xy);
        vec3 sum = vec3(0.0);
        for (int i = 0; i < ${steps}; i++, t += dt) {
          vec3 q = vEye + d*t;
          float r = uR/max(uBend, 0.001), x = q.x/(1.0 - q.z*uSpread), y = q.y/(1.0 - q.z*uSpread);
          float back = -(r - sqrt(max(r*r - x*x, 0.0))) - q.z;
          if (back < 0.0 || back > uReach) continue;
          vec2 uv = vec2(asin(clamp(x/r, -1.0, 1.0))*r/uSize.x, y/uSize.y) + 0.5;
          vec2 e = smoothstep(vec2(0.0), vec2(0.004) + back*0.008, uv)*smoothstep(vec2(0.0), vec2(0.004) + back*0.008, 1.0 - uv);
          if (e.x*e.y <= 0.0) continue;
          vec3 c = pow(textureLod(tMap, cover(uv, uTex), 2.0 + back*0.45).rgb, vec3(uLift*1.5));
          sum += c*e.x*e.y*exp(-back*0.3)*smoothstep(uReach, uReach*0.3, back);
        }
        gl_FragColor = vec4(sum*dt*uPower, 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return { mesh, u: { ...shared, ...reach } };
}
// the wall of skell does not end, it comes apart: every block of it flies ahead, turns over and lands as a piece of the first screen.
// the start is the wall of the other room to the pixel, only smaller, and since the eye shrinks with it nobody can tell
function createBlocks(wall) {
  const rows = Math.round(FRAME.h / (ROWH / 2)), own = { uK: { value: 0 }, uTo: { value: new THREE.Matrix4() }, uTurn: { value: 0 }, uMid: { value: 0 }, uGrid: { value: new THREE.Vector3(1, rows, 1) }, tWall: { value: wall } };
  const material = new THREE.ShaderMaterial({
    uniforms: own,
    vertexShader: `
      attribute vec2 aCell, aRnd; uniform float uK, uTurn, uMid, uBend, uR; uniform mat4 uTo; uniform vec3 uGrid, uSize; varying vec2 vWall, vScreen; varying vec3 vFace; varying float vK, vShade;
      const float PI = 3.14159265;
      void main(){
        float s = uGrid.z, cols = uGrid.x, rows = uGrid.y, th = aCell.x*${((Math.PI * 2) / SPLIT).toFixed(6)}, r = ${R.toFixed(1)}*s;
        vec2 cell = vec2(${TW.toFixed(5)}, ${(ROWH / 2).toFixed(5)})*s, to = uSize.xy/vec2(cols, rows);
        float far_ = length(aCell/vec2(cols, rows)*vec2(1.5, 1.0));
        float k = clamp((uK*1.62 - far_*0.52 - aRnd.x*0.1)/0.5, 0.0, 1.0), e = k*k*(3.0 - 2.0*k), air = sin(PI*k);
        vK = k;
        vec3 from = vec3(sin(th)*r, uMid + aCell.y*cell.y, r - cos(th)*r), n0 = vec3(-sin(th), 0.0, cos(th));
        float x = aCell.x*to.x, bend = max(uBend, 0.0001), rr = uR/bend, a = x/rr;
        vec3 there = (uTo*vec4(sin(a)*rr, aCell.y*to.y, cos(a)*rr - rr, 1.0)).xyz;
        float yaw = mix(-th, a + uTurn, e), flip = PI*smoothstep(0.12, 0.86, k);
        float deep = mix(mix(0.05*s, cell.x*0.9, smoothstep(0.0, 0.08, k)), uSize.z, smoothstep(0.86, 1.0, k));
        vec3 v = position*vec3(mix(cell, to, e)*mix(1.0, 0.92, smoothstep(0.0, 0.1, k)*(1.0 - smoothstep(0.92, 1.0, k))), deep);
        float roll = air*(aRnd.y - 0.5)*1.3, c = cos(flip), q = sin(flip);
        v.xy = mat2(cos(roll), sin(roll), -sin(roll), cos(roll))*v.xy;
        v = vec3(v.x, v.y*c - v.z*q, v.y*q + v.z*c); v.z -= deep*0.5;
        vec3 face = vec3(normal.x, normal.y*c - normal.z*q, normal.y*q + normal.z*c);
        v = vec3(v.x*cos(yaw) + v.z*sin(yaw), v.y, v.z*cos(yaw) - v.x*sin(yaw));
        // they open like a tunnel, i go through the middle of it
        vec2 out_ = normalize(aCell + (aRnd - 0.5)*3.0 + 0.001)*air*(0.34 + aRnd.y*0.8);
        vec3 w = mix(from, there, e);
        w.x += out_.x*1.3; w.y = max(w.y + out_.y*mix(0.35, 1.0, step(0.0, out_.y)), mix(-9.0, 0.09, smoothstep(0.02, 0.2, k)*(1.0 - smoothstep(0.8, 0.98, k))));
        w += v;
        vec2 at = vec2(aCell.x + position.x, aCell.y + position.y);
        vWall = at*vec2(${TW.toFixed(5)}, ${(ROWH / 2).toFixed(5)})/vec2(${FRAME.w.toFixed(4)}, ${FRAME.h.toFixed(4)}) + 0.5;
        vScreen = vec2(aCell.x + position.x, aCell.y - position.y)/vec2(cols, rows) + 0.5;
        vFace = normal; vShade = mix(1.0, 0.3 + 0.7*abs(face.z), min(air*3.0, 1.0));
        gl_Position = projectionMatrix*viewMatrix*vec4(w, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D tWall, tMap; uniform float uAspect, uTex, uLift, uGain; varying vec2 vWall, vScreen; varying vec3 vFace; varying float vK, vShade;
      ${COVER}
      void main(){
        vec2 q = cover(vScreen, uTex); vec3 col;
        if (vFace.z > 0.5) col = texture2D(tWall, vWall).rgb*1.12;
        else if (vFace.z < -0.5) col = pow(texture2D(tMap, q).rgb, vec3(uLift))*uGain;
        else col = mix(textureLod(tWall, vWall, 4.0).rgb, textureLod(tMap, q, 4.0).rgb*uGain, smoothstep(0.35, 0.7, vK))*0.34 + vec3(0.02, 0.021, 0.023)*(vFace.y > 0.5 ? 1.0 : 0.3);
        gl_FragColor = vec4(col*vShade, 1.0);
      }`,
  });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, 44 * rows);
  mesh.frustumCulled = false; mesh.visible = false;
  const roll = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
  function lay(size) {
    const scale = size.h / FRAME.h, cols = Math.min(44, Math.ceil(size.w / (TW * scale) / 2) * 2), cell = new Float32Array(cols * rows * 2), rnd = new Float32Array(cols * rows * 2);
    for (let j = 0, i = 0; j < rows; j++) for (let c = 0; c < cols; c++, i++) { cell.set([c + 0.5 - cols / 2, j + 0.5 - rows / 2], i * 2); rnd.set([roll(c, j), roll(j + 40, c)], i * 2); }
    mesh.geometry.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 2));
    mesh.geometry.setAttribute("aRnd", new THREE.InstancedBufferAttribute(rnd, 2));
    mesh.count = cols * rows;
    own.uGrid.value.set(cols, rows, scale);
    return scale;
  }
  // it wears the picture of whatever screen it is about to become
  const wear = (u) => Object.assign(material.uniforms, { tMap: u.tMap, uTex: u.uTex, uLift: u.uLift, uGain: u.uGain, uAspect: u.uAspect, uSize: u.uSize, uBend: u.uBend, uR: u.uR });
  return { mesh, own, lay, wear };
}
function split(name) {
  const words = String(name || "").toUpperCase().split(/\s+/).filter(Boolean);
  const total = words.join(" ").length;
  if (words.length < 2 || total < 9) return [words.join(" ")];
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" "), b = words.slice(i).join(" "), worst = Math.max(a.length, b.length);
    if (!best || worst < best.worst) best = { worst, lines: [a, b] };
  }
  return best.lines;
}

export function createGames({ lite, calm, blank }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 160);
  const post = { bloom: 0.12, k: 0, ca: 0, vig: 0, grain: 0.03, fade: 0 };
  const steps = lite ? 9 : 18;

  const floor = mirrorFloor({
    w: 60, d: 160, scale: lite ? 0.35 : 0.6, strength: 0.95,
    ground: `
      vec4 ground(vec3 p){
        float grit = vnoise(p.xz*46.0)*0.6 + vnoise(p.xz*140.0)*0.4;
        float pool = smoothstep(0.42, 0.66, fbm(p.xz*0.42 + 3.0));
        mirrorK = mix(0.42 + 0.3*grit, 1.0, pool);
        return vec4(vec3(0.0052, 0.0054, 0.006)*(0.4 + 1.1*grit)*(1.0 - 0.6*pool), mix(1.5, 0.18, pool));
      }`,
  });
  floor.position.z = -50;
  floor.userData.eye = camera;
  scene.add(floor);

  const lane = { uGlow: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) } };
  const kerb = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 120), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: lane,
    vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }",
    fragmentShader: `
      uniform vec4 uGlow[8]; varying vec3 vW;
      ${NOISE}
      void main(){
        float line = smoothstep(0.075, 0.06, abs(abs(vW.x) - 4.3));
        if (line <= 0.0) discard;
        float wear = smoothstep(0.24, 0.5, fbm(vW.xz*2.3)*0.7 + vnoise(vW.xz*50.0)*0.38);
        float lit = 0.0;
        for (int i = 0; i < 8; i++) { float d = vW.z - uGlow[i].x; lit += uGlow[i].y*exp(-d*d*(d > 0.0 ? 0.03 : 0.012)); }
        gl_FragColor = vec4(vec3(0.72)*line*wear*min(lit, 1.0), 1.0);
      }`,
  }));
  kerb.rotation.x = -Math.PI / 2;
  kerb.position.set(0, 0.003, -50);
  kerb.renderOrder = -2;
  scene.add(kerb);

  let narrow = false, size = { w: 5.2, h: 2.925 };
  function makeScreen(item, order) {
    const { face, shared } = slab(blank);
    const light = beam(shared, steps);
    const group = new THREE.Group();
    group.add(face, light.mesh);
    if (item?.texture) { shared.tMap.value = item.texture; shared.uTex.value = shape(item.texture); shared.uLift.value = lift(item.texture); }
    face.renderOrder = order * 2 + 1;
    light.mesh.renderOrder = order * 2;
    scene.add(group);
    return { group, face, light, u: face.material.uniforms };
  }
  function drop(s) {
    s.group.removeFromParent();
    s.face.geometry.dispose(); s.face.material.dispose();
    s.light.mesh.geometry.dispose(); s.light.mesh.material.dispose();
    if (s.paint) { s.paint.removeFromParent(); s.paint.material.uniforms.tWord.value.dispose(); s.paint.material.dispose(); s.paint.geometry.dispose(); }
  }
  // i pull the letters long, like road paint, so they read right from the height of a driver
  function paintName(name, s) {
    const lines = split(name), word = wordTexture(lines, (px) => tall(px, 800), 420, { pad: 0.03, leading: 1.1 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { tWord: { value: word.texture }, tMap: s.u.tMap, uLit: { value: 0 }, uLift: s.u.uLift },
      vertexShader: "varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }",
      fragmentShader: `
        uniform sampler2D tWord, tMap; uniform float uLit, uLift; varying vec2 vUv; varying vec3 vW;
        ${NOISE}
        void main(){
          float a = texture2D(tWord, vUv).r;
          float wear = smoothstep(0.24, 0.5, fbm(vW.xz*3.1)*0.7 + vnoise(vW.xz*60.0)*0.38);
          vec3 tint = pow(textureLod(tMap, vec2(vUv.x, 0.35), 6.0).rgb, vec3(uLift));
          float near_ = mix(0.42, 1.0, vUv.y);
          gl_FragColor = vec4((vec3(0.62) + tint*0.75)*a*wear*near_*uLit, 1.0);
        }`,
    }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.004;
    mesh.userData.aspect = word.aspect;
    mesh.renderOrder = -1;
    scene.add(mesh);
    return mesh;
  }

  const blocks = createBlocks(blank);
  scene.add(blocks.mesh);
  let last = null, screens = [], path = null, start = 0.2, span = 0.6;
  // where the eye of the other room stops in front of its wall, brought to the size of this one
  const reach = (scale) => { const t = 2 * Math.tan(THREE.MathUtils.degToRad(21)); return Math.min(FRAME.h / t, FRAME.w / (t * camera.aspect)) * 0.96 * scale; };
  const sideOf = (i) => (i === screens.length - 1 ? 0 : i % 2 ? -1 : 1);
  function arrange() {
    const n = screens.length;
    if (!n) return;
    size = narrow ? { w: 3.15, h: 3.75 } : { w: 5.2, h: 2.925 };
    const step = narrow ? 11 : 10, y = narrow ? 2.35 : 1.96, away = narrow ? 8.6 : 7.8, whole = COMING + EACH * n + LEAVING;
    start = COMING / whole; span = (EACH * n) / whole;
    const d = reach(blocks.lay(size));
    blocks.own.uMid.value = y;
    blocks.wear(screens[0].u);
    const keys = [{ p: 0, pos: V3(0, y, d), look: V3(0, y, 0), fov: 42 }, { p: start * 0.08, pos: V3(0, y, d), look: V3(0, y, 0), fov: 42 }];
    screens.forEach((s, i) => {
      const side = sideOf(i), z = -step * (i + 1) - 1.5, x = side * (narrow ? 0.55 : 1.75);
      s.u.uSize.value.set(size.w, size.h, 0.34); s.u.uAspect.value = size.w / size.h;
      s.group.position.set(x, y, z);
      s.home = side * (narrow ? 0.1 : 0.2);
      const mid = start + (span * (i + 0.5)) / n, hold = (span / n) * 0.3;
      const eye = -side * (narrow ? 1 : 1.9), low = narrow ? 1.8 : 1.62;
      const look = V3(x * 0.4, narrow ? 1.5 : 1.2, z), fov = narrow ? 52 : 40;
      if (!i) keys.push({ p: start * 0.6, pos: V3(eye * 0.25, y - 0.12, -0.7), look: V3(x * 0.3, y - 0.2, z), fov: narrow ? 52 : 46, curve: true });
      keys.push({ p: mid - hold, pos: V3(eye, low, z + away + 0.55), look, fov, curve: true });
      keys.push({ p: mid + hold, pos: V3(eye * 0.86, low - 0.06, z + away - 0.75), look, fov, linear: true });
      if (!s.paint) return;
      const w = narrow ? 2.45 : 3.9, pull = narrow ? 3 : 2.3, long = Math.min((w / s.paint.userData.aspect) * pull, narrow ? 4.4 : 3.7), wide = Math.min(w, (long / pull) * s.paint.userData.aspect);
      s.paint.scale.set(wide, long, 1);
      s.paint.position.z = z + 0.7 + long / 2;
      s.paint.position.x = narrow ? mix(look.x, eye, (0.7 + long / 2) / away) : eye * 0.3;
    });
    const end = screens.at(-1).group.position, out = start + span;
    keys.push({ p: mix(out, 1, 0.286), pos: V3(0, y, end.z + away - 0.4), look: V3(0, y, end.z), fov: 42 });
    keys.push({ p: 1, pos: V3(0, y, end.z + away - 2.6), look: V3(0, y, end.z), fov: 42 });
    path = new Path(keys);
  }
  // with no games to show, the last picture of skell lands in their place and is still the way out
  function setLast(item) {
    last = item;
    if (!screens.length || !screens[0].paint) setGames([]);
  }
  function setGames(list) {
    screens.splice(0).forEach(drop);
    (list.length ? list : last ? [last] : []).forEach((item, i) => {
      const s = makeScreen(item, 39 - i);
      if (item.title) s.paint = paintName(item.title, s);
      screens.push(s);
    });
    arrange();
  }

  function shut(s, k) {
    s.u.uLine.value = ease(band(k, 0.8, 1));
    s.group.scale.set(1, 1 + 9 * ease(band(k, 0.6, 1)), 1);
    s.u.uSize.value.z = mix(0.34, 0.03, band(k, 0.3, 0.9));
  }
  // zero until the last screen is behind, one when the next room starts
  const out = (p) => band(p, start + span, 1);

  const at = V3();
  let passed = 0, before = 0;
  function update(seg, p, t, dt, pointer) {
    if (!path) return;
    const q = Math.max(0, p), n = screens.length, gone = out(q), k = calm ? Number(q > start * 0.3) : band(q, start * 0.05, start * 0.98);
    aim(camera, path.at(q), pointer, 0.32 * band(q, start * 0.5, start) * (1 - band(gone, 0, 0.28)));
    if (before < 0.12 && k >= 0.12) cue("fall");
    before = k;
    const turn = ease2(band(gone, 0.014, 0.3));
    let reached = 0;
    lane.uGlow.value.forEach((g, i) => { const s = screens[i]; g.set(s ? s.group.position.z : 0, 0, 0, 0); });
    screens.forEach((s, i) => {
      const mid = start + (span * (i + 0.5)) / n, near = 1 - clamp((Math.abs(q - mid) - (span / n) * 0.45) / (span / n) * 0.8);
      const wake = i ? ease(band(q, mid - (span / n) * 1.5, mid - (span / n) * 0.7)) : 1, full = i ? wake : band(k, 0.9, 1);
      if (i ? wake > 0.5 : k >= 0.9) reached = i + 1;
      const shutting = i === n - 1 ? turn : 0;
      if (lane.uGlow.value[i]) lane.uGlow.value[i].y = (i ? wake : band(k, 0.4, 1)) * (1 - shutting) * 0.8;
      s.u.uGain.value = wake * mix(0.75, 1, near);
      s.u.uGlass.value = i ? 0.35 + 0.65 * wake : full;
      s.u.uBend.value = mix(0.35, 1, wake) * (1 - shutting);
      shut(s, shutting);
      s.light.u.uPower.value = 0.46 * wake * wake * full * (1 - (i === n - 1 ? band(shutting, 0, 0.5) : ease(band(q, start + span * 0.92, start + span))));
      s.group.rotation.y = s.home + (calm ? 0 : pointer.x * 0.05) + shutting * Math.PI * 0.5;
      s.group.visible = wake > 0 && camera.position.z > s.group.position.z - 7 && camera.position.z < s.group.position.z + 34;
      if (s.paint) { s.paint.material.uniforms.uLit.value = (i ? wake : band(k, 0.8, 1)) * (1 - shutting); s.paint.visible = s.group.visible; }
    });
    const first = screens[0], flying = k < 1;
    blocks.mesh.visible = flying;
    first.face.visible = !flying;
    if (flying) {
      first.group.updateMatrixWorld();
      blocks.own.uTo.value.copy(first.group.matrixWorld);
      blocks.own.uTurn.value = first.group.rotation.y;
      blocks.own.uK.value = k;
    }
    if (reached !== passed) { if (reached > passed) cue("screen"); passed = reached; }
    const open = band(k, 0.02, 0.3);
    post.k = 0.07 * open; post.ca = 0.5 * open; post.vig = open; post.bloom = mix(0.1, 0.3, open);
  }
  function doorAt() {
    const s = screens.at(-1);
    return s ? at.copy(s.group.position).project(camera).x * 0.5 + 0.5 : 0.5;
  }
  function resize(w, h, dpr) {
    narrow = w / h < 0.9;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    floor.userData.resize(w, h, dpr);
    arrange();
  }
  const wall = wallPicture("world-3.webp").then((t) => { if (t) blocks.own.tWall.value = t; });
  return { scene, camera, post, update, resize, setLast, setGames, doorAt, out, wall, get ready() { return Boolean(path); } };
}
