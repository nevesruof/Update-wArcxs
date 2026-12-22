import * as THREE from "./vendor/three-r170.js?v=17";
import { Path, V3, aim, band, clamp, cue, ease, ease2, lift, mirrorFloor, mix, NOISE, shape, tall, wordTexture } from "./kit.js?v=17";

const START = 0.12, SPAN = 0.74, TURN = 0.862;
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
    word.texture.colorSpace = THREE.NoColorSpace;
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

  let door = null, screens = [], path = null;
  const reach = () => { const t = Math.tan(THREE.MathUtils.degToRad(21)); return Math.min(size.h / (2 * t), size.w / (2 * t * camera.aspect)); };
  const sideOf = (i) => (i === screens.length - 1 ? 0 : i % 2 ? -1 : 1);
  function arrange() {
    size = narrow ? { w: 3.15, h: 3.75 } : { w: 5.2, h: 2.925 };
    const step = narrow ? 11 : 10, y = narrow ? 2.35 : 1.96, away = narrow ? 8.6 : 7.8;
    const every = door ? [door, ...screens] : screens;
    for (const s of every) { s.u.uSize.value.set(size.w, size.h, 0.34); s.u.uAspect.value = size.w / size.h; }
    if (door) door.group.position.set(0, y, 0);
    const d = reach() * 0.985, keys = [
      { p: 0, pos: V3(0, y, d), look: V3(0, y, 0), fov: 42 },
      { p: 0.028, pos: V3(0, y, d + 0.5), look: V3(0, y, 0), fov: 42 },
      { p: 0.075, pos: V3(narrow ? -1.2 : -2.5, y - 0.35, d + (narrow ? 2.4 : 1.7)), look: V3(0.3, y - 0.3, -1), fov: narrow ? 48 : 42 },
    ];
    const n = screens.length;
    if (!n) {
      const back = narrow ? 3.4 : 2.6;
      path = new Path([keys[0], keys[1], { p: 0.32, pos: V3(0, y - 0.2, d + back), look: V3(0, y - 0.2, 0), fov: 42 }, { p: 0.9, pos: V3(0, y, d + back + 0.5), look: V3(0, y, 0), fov: 42 }, { p: 1, pos: V3(0, y, d + back - 1), look: V3(0, y, 0), fov: 42 }]);
      return;
    }
    screens.forEach((s, i) => {
      const side = sideOf(i), z = -step * (i + 1) - 1.5, x = side * (narrow ? 0.55 : 1.75);
      s.group.position.set(x, y, z);
      s.home = side * (narrow ? 0.1 : 0.2);
      const mid = START + (SPAN * (i + 0.5)) / n, hold = (SPAN / n) * 0.3;
      const eye = -side * (narrow ? 1 : 1.9), low = narrow ? 1.8 : 1.62;
      const look = V3(x * 0.4, narrow ? 1.5 : 1.2, z), fov = narrow ? 52 : 40;
      keys.push({ p: mid - hold, pos: V3(eye, low, z + away + 0.55), look, fov, curve: true });
      keys.push({ p: mid + hold, pos: V3(eye * 0.86, low - 0.06, z + away - 0.75), look, fov, linear: true });
      const w = narrow ? 2.45 : 3.9, pull = narrow ? 3 : 2.3, long = Math.min((w / s.paint.userData.aspect) * pull, narrow ? 4.4 : 3.7), wide = Math.min(w, (long / pull) * s.paint.userData.aspect);
      s.paint.scale.set(wide, long, 1);
      s.paint.position.z = z + 0.7 + long / 2;
      s.paint.position.x = narrow ? mix(look.x, eye, (0.7 + long / 2) / away) : eye * 0.3;
    });
    const last = screens.at(-1).group.position;
    keys.push({ p: 0.9, pos: V3(0, y, last.z + away - 0.4), look: V3(0, y, last.z), fov: 42 });
    keys.push({ p: 1, pos: V3(0, y, last.z + away - 2.6), look: V3(0, y, last.z), fov: 42 });
    path = new Path(keys);
  }
  function setDoor(item) {
    if (door) drop(door);
    door = makeScreen(item, 40);
    arrange();
  }
  function setGames(list) {
    screens.splice(0).forEach(drop);
    list.forEach((item, i) => {
      const s = makeScreen(item, 39 - i);
      s.paint = paintName(item.title, s);
      screens.push(s);
    });
    arrange();
  }

  function shut(s, k) {
    s.u.uLine.value = ease(band(k, 0.8, 1));
    s.group.scale.set(1, 1 + 9 * ease(band(k, 0.6, 1)), 1);
    s.u.uSize.value.z = mix(0.34, 0.03, band(k, 0.3, 0.9));
  }

  const at = V3();
  let passed = 0;
  function update(seg, p, t, dt, pointer) {
    if (!path) return;
    const q = Math.max(0, p), n = screens.length;
    aim(camera, path.at(q), pointer, 0.32 * band(q, 0.03, 0.12) * (1 - band(q, 0.84, 0.9)));
    const turn = ease2(band(q, TURN, 0.902));
    if (door) {
      // with no games to show, the capture is also the door out
      const u = door.u, k = n ? 0 : turn;
      shut(door, k);
      u.uBend.value = ease(band(q, 0.006, 0.05)) * (1 - k);
      u.uGlass.value = band(q, 0.01, 0.05);
      u.uGain.value = 1.02;
      door.light.u.uPower.value = 0.5 * ease(band(q, 0.012, 0.05)) * (1 - band(k, 0, 0.5));
      door.group.rotation.y = n ? 0.3 * ease(band(q, 0.03, 0.12)) : (calm ? 0 : pointer.x * 0.12 * band(q, 0.05, 0.2) * (1 - k)) + k * Math.PI * 0.5;
      door.group.visible = !n || q < START + (SPAN / n) * 0.9;
    }
    let reached = 0;
    lane.uGlow.value.forEach((g, i) => { const s = screens[i]; g.set(s ? s.group.position.z : 0, 0, 0, 0); });
    screens.forEach((s, i) => {
      const mid = START + (SPAN * (i + 0.5)) / n, near = 1 - clamp((Math.abs(q - mid) - (SPAN / n) * 0.45) / (SPAN / n) * 0.8);
      const wake = ease(band(q, i ? mid - (SPAN / n) * 1.5 : 0.04, i ? mid - (SPAN / n) * 0.7 : 0.1));
      if (wake > 0.5) reached = i + 1;
      const last = i === n - 1 ? turn : 0;
      if (lane.uGlow.value[i]) lane.uGlow.value[i].y = wake * (1 - last) * 0.8;
      s.u.uGain.value = wake * mix(0.75, 1, near);
      s.u.uGlass.value = 0.35 + 0.65 * wake;
      s.u.uBend.value = mix(0.35, 1, wake) * (1 - last);
      shut(s, last);
      s.light.u.uPower.value = 0.46 * wake * wake * (1 - (i === n - 1 ? band(last, 0, 0.5) : ease(band(q, 0.8, TURN))));
      s.group.rotation.y = s.home + (calm ? 0 : pointer.x * 0.05) + last * Math.PI * 0.5;
      s.paint.material.uniforms.uLit.value = wake * (1 - last);
      s.group.visible = s.paint.visible = camera.position.z > s.group.position.z - 7 && camera.position.z < s.group.position.z + 34;
    });
    if (reached !== passed) { if (reached > passed && passed > 0) cue("screen"); passed = reached; }
    const open = band(q, 0.01, 0.06);
    post.k = 0.07 * open; post.ca = 0.5 * open; post.vig = open; post.bloom = mix(0.12, 0.3, open);
  }
  function doorAt() {
    const s = screens.at(-1) || door;
    if (!s) return 0.5;
    return at.copy(s.group.position).project(camera).x * 0.5 + 0.5;
  }
  function resize(w, h, dpr) {
    const was = narrow;
    narrow = w / h < 0.9;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    floor.userData.resize(w, h, dpr);
    if (door || screens.length || was !== narrow) arrange();
  }
  return { scene, camera, post, update, resize, setDoor, setGames, doorAt, ready: true };
}
