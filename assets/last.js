import * as THREE from "./vendor/three-r170.js?v=28";
import { aim, asset, bakeEnv, band, canvasTexture, clamp, crossing, cue, ease, ease2, lightCard, loadBytes, mirrorFloor, mix, tall, V3, view } from "./kit.js?v=28";
import { markField } from "./lock.js?v=28";

const RATE = 60, HAND = 0.8, HIT = 0.781, END = 4.2, REST = { x: -0.348, z: 0.035 };
const CENTER = V3(0.0393, 0.011, 0.0142), SUN = V3(-0.5, 0.8, -0.24).normalize();
const LINES = ["That’s", "All."], CAP = 1.5, GAP = 0.24;

export function createLast({ renderer, lite, calm, markGeometry, seam }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80);
  const post = { bloom: 0.22, k: 0.02, ca: 0.35, vig: 0.9, grain: 0.03, fade: 0 };

  const env = new THREE.Scene();
  lightCard(env, 5, 5, SUN.clone().multiplyScalar(9).toArray(), 9, [1, 0.94, 0.85]);
  lightCard(env, 1.2, 12, [9, 3, 1], 3.2, [0.82, 0.9, 1]);
  lightCard(env, 9, 0.7, [0, 4, 9], 2.6, [1, 0.97, 0.93]);
  lightCard(env, 0.6, 8, [-9, 1, 4], 2, [1, 0.95, 0.88]);
  lightCard(env, 7, 1.1, [2, 8, 4], 2.4, [0.9, 0.95, 1]);
  lightCard(env, 9, 9, [0, -6, 0], 0.05, [1, 0.92, 0.82]);
  const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.075, envMap: bakeEnv(renderer, env) });
  const mark = new THREE.Mesh(markGeometry, chrome);
  scene.add(mark);

  const probe = document.createElement("canvas").getContext("2d");
  probe.font = tall(700, 800);
  const [first, second] = LINES.map((line) => probe.measureText(line)), px = 700, up = probe.measureText("T").actualBoundingBoxAscent, S = CAP / up, STEP = up * 1.27, PAD = 30;
  const size = [Math.max(first.width, second.width) + PAD * 2, up + STEP + PAD * 2], k = lite ? 0.72 : 1;
  const words = canvasTexture(Math.round(size[0] * k), Math.round(size[1] * k), (g) => {
    g.scale(k, k); g.fillStyle = "#fff"; g.font = tall(px, 800);
    LINES.forEach((line, i) => g.fillText(line, PAD, PAD + up + i * STEP));
  }, THREE.NoColorSpace, THREE.RedFormat);
  const row = second.width * S + GAP + 2, wide = Math.max(row, first.width * S), left = REST.x - 1 - GAP - second.width * S, deep = (up + STEP) * S;
  const middle = V3(left + wide / 2, 0, REST.z + CAP / 2 - deep / 2);

  const u = {
    tMark: { value: markField() }, tWords: { value: words }, uCoin: { value: new THREE.Matrix4() }, uLit: { value: 0 }, uSay: { value: new THREE.Vector2() },
    uBox: { value: new THREE.Vector4(left - PAD * S, REST.z + CAP / 2 - (PAD + up + STEP) * S, size[0] * S, size[1] * S) }, uPool: { value: new THREE.Vector4(middle.x, middle.z, 1, 1) },
  };
  const floor = mirrorFloor({
    w: 60, d: 60, scale: lite ? 0.4 : 0.6, strength: 0.75, uniforms: u,
    ground: `
      uniform sampler2D tMark, tWords; uniform mat4 uCoin; uniform vec4 uBox, uPool; uniform vec2 uSay; uniform float uLit;
      const vec3 SUN = vec3(${SUN.toArray().map((v) => v.toFixed(4)).join(", ")});
      float edge(vec2 q){ vec2 c = clamp(q, -1.2, 1.2); float r = length(q); return mix(texture2D(tMark, c/2.5 + 0.5).r, r - 0.72, smoothstep(0.9, 1.2, r)); }
      vec2 through(vec3 at, vec3 dir, float near_, float open){
        vec3 q = (uCoin*vec4(at, 1.0)).xyz, d = mat3(uCoin)*dir;
        float s = -q.z/(abs(d.z) < 0.05 ? (d.z < 0.0 ? -0.05 : 0.05) : d.z), w = (near_ + open*max(s, 0.0))/sqrt(max(abs(d.z), 0.15));
        return vec2(s > 0.0 ? smoothstep(w, -w, edge(q.xy + d.xy*s) - 0.02) : 0.0, s);
      }
      vec4 ground(vec3 p){
        float fine = vnoise(p.xz*46.0)*0.55 + vnoise(p.xz*170.0)*0.45, cloud = fbm(p.xz*0.55 + 4.0);
        vec2 away = (p.xz - uPool.xy)/uPool.zw;
        float pool = exp(-dot(away, away)*0.9)*uLit;
        vec3 n = vec3(uCoin[0][2], uCoin[1][2], uCoin[2][2]), back = 2.0*dot(SUN, n)*n - SUN;
        vec2 shade = through(p, SUN, 0.012, 0.045), under = through(p, vec3(0.0, 1.0, 0.0), 0.05, 0.42);
        float sun = 1.0 - 0.94*shade.x, sky = 1.0 - 0.8*under.x*exp(-under.y*0.9);
        float glint = 0.0;
        if (back.y < -0.03) { vec2 g = through(p, -back, 0.05, 0.075); glint = g.x*exp(-g.y*0.32)*min(1.0, -back.y*2.2); }
        vec3 warm = vec3(1.0, 0.93, 0.83);
        vec3 light = warm*pool*(sun*0.86 + 0.14)*sky + vec3(1.0, 0.96, 0.9)*glint*uLit*0.75;
        vec3 c = light*vec3(0.054, 0.051, 0.0475)*(0.66 + 0.3*cloud + 0.42*fine);
        mirrorK = 0.5 + 0.35*fine;
        vec2 uv = vec2((p.x - uBox.x)/uBox.z, 1.0 - (p.z - uBox.y)/uBox.w);
        if (all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)))) {
          float m = texture2D(tWords, uv).r, said = uv.y > ${(1 - (PAD + up + (STEP - up) / 2) / size[1]).toFixed(4)} ? uSay.x : uSay.y;
          vec2 e = vec2(0.0035, 0.0045);
          float cut = texture2D(tWords, uv + e*vec2(-1.0, 1.0)).r - texture2D(tWords, uv - e*vec2(-1.0, 1.0)).r;
          float front = said*1.72 - 0.36 - uv.x, here_ = smoothstep(0.0, 0.3, front), flash = exp(-pow((front - 0.13)*8.0, 2.0))*(1.0 - said);
          float brush = 0.86 + 0.16*vnoise(vec2(p.x*3.0, p.z*150.0)) + 0.1*(cloud - 0.5);
          vec3 metal = (light*(0.8 + 0.34*(uv.y - 0.5) - 0.2*(uv.x - 0.5)) + warm*pool*flash*1.5)*brush;
          c = mix(c, metal, m*max(here_, flash)) + warm*pool*sun*cut*0.16*here_;
          mirrorK = mix(mirrorK, 1.15, m*here_);
        }
        return vec4(max(c, 0.0), 0.2);
      }`,
  });
  scene.userData.floor = floor;
  scene.add(floor);

  let track = null, clock = calm ? END : -HAND, narrow = false, said = false;
  loadBytes(asset("fall.bin?v=28")).then((bytes) => { track = new Int16Array(bytes); }).catch((error) => console.warn("fall", error));
  const a = new THREE.Quaternion(), b = new THREE.Quaternion(), idle = new THREE.Quaternion(), euler = new THREE.Euler(), core = V3(), offset = V3();
  function place(t, pointer) {
    const last = track.length / 7 - 1, f = clamp((clock + HAND) * RATE, 0, last), i = Math.min(last - 1, Math.floor(f)) * 7, w = f - i / 7, at = (n) => mix(track[i + n], track[i + 7 + n], w) / 8000;
    core.set(at(0), at(1), at(2));
    a.fromArray(track, i + 3); b.fromArray(track, i + 10);
    a.normalize().slerp(b.normalize(), w);
    const held = calm ? 0 : 1 - ease(band(clock, -HAND, -HAND + 0.3));
    if (held) a.premultiply(idle.setFromEuler(euler.set(pointer.y * 0.08 * held, (Math.sin(t * 0.3) * 0.05 + pointer.x * 0.12) * held, 0)));
    mark.quaternion.copy(a);
    mark.position.copy(core).sub(offset.copy(CENTER).applyQuaternion(a));
    mark.updateMatrixWorld();
    u.uCoin.value.copy(mark.matrixWorld).invert();
  }

  const step = crossing(), shot = { pos: V3(), look: V3(), fov: 38 };
  function update(seg, p, t, dt, pointer) {
    if (!track) return;
    if (!calm) {
      if (p > 0.7) clock = Math.min(END, clock + dt);
      else if (p < 0.61) clock = -HAND;
      else if (p < 0.685) clock = Math.max(-HAND, Math.min(clock, 3.4) - dt * 3.6);
    }
    place(t, pointer);
    step.move(clock + HAND);
    if (step.up(HIT + HAND)) cue("coin");

    u.uLit.value = ease(band(clock, -0.7, 0.5));
    u.uSay.value.set(ease2(band(clock, 1.95, 2.95)), ease2(band(clock, 2.75, 3.5)));

    const fov = narrow ? 40 : 32, half = Math.tan((fov * Math.PI) / 360), aspect = camera.aspect;
    const from = 1.9 / (2 * (seam.h || 0.25) * half), to = Math.max(wide / (narrow ? 0.81 : 0.6), (deep / (narrow ? 0.5 : 0.56)) * aspect) / (2 * half * aspect);
    const fall = ease(band(clock, 0.12, 0.98)), over = ease2(band(clock, 0.42, 2.9)), round = Math.sin(Math.PI * band(clock, 0.3, 2.9));
    const lift = 1.17 * over + 0.1 * fall * (1 - over), side = -0.24 * round, d = mix(from, to, over) - 1.6 * fall * (1 - over);
    shot.look.set(middle.x * over, mix(3, 0.85, fall) * (1 - over), middle.z * over);
    shot.pos.set(Math.sin(side) * Math.cos(lift), Math.sin(lift), Math.cos(side) * Math.cos(lift)).multiplyScalar(d).add(shot.look);
    u.uPool.value.x = middle.x * over; u.uPool.value.y = middle.z * over;
    const since = clock - HIT;
    if (!calm && since > 0 && since < 0.6) { const kick = 0.03 * Math.exp(-since * 9) * Math.sin(since * 42); shot.pos.y += kick; shot.look.y += kick; }
    shot.fov = fov;
    aim(camera, shot, pointer, 0.16 * over);

    if (clock >= 3.4 !== said) { said = clock >= 3.4; document.documentElement.classList.toggle("over", said); }
  }
  function leave() {
    clock = calm ? END : -HAND; said = false;
    document.documentElement.classList.remove("over");
  }
  function resize(w, h, dpr) {
    narrow = w / h < 0.9;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    floor.userData.resize(w, h, dpr);
    u.uPool.value.set(middle.x, middle.z, wide * 0.62, deep * (narrow ? 0.95 : 0.78));
  }
  resize(view.w, view.h, 1);
  return { scene, camera, post, update, resize, leave, get ready() { return Boolean(track); } };
}
