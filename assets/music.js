import * as THREE from "./vendor/three-r170.js?v=20";
import { V3, aim, band, clamp, cue, ease, ease2, mix, NOISE, shape } from "./kit.js?v=20";
import { FLOOR_Y } from "./hall.js?v=20";

// screens of scroll: the way in, one for each record, and the way out. index.html counts with the same numbers
const COMING = 0.6, LEAVING = 0.5, FALL = 0.7;
const SIDE = 4.2, DEPTH = 0.07, Z = -2.6, MOST = 4;

// what colour a cover throws on the wall behind it. a black one still has to throw something
function glow(texture) {
  const out = new THREE.Color(0.8, 0.78, 0.75);
  try {
    const c = document.createElement("canvas"); c.width = c.height = 12;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(texture.image, 0, 0, 12, 12);
    const d = g.getImageData(0, 0, 12, 12).data; let r = 0, v = 0, b = 0, sum = 0;
    for (let i = 0; i < d.length; i += 4) { const top = Math.max(d[i], d[i + 1], d[i + 2]), k = 0.05 + (top - Math.min(d[i], d[i + 1], d[i + 2])) / 255 + top / 900; r += d[i] * k; v += d[i + 1] * k; b += d[i + 2] * k; sum += k * 255; }
    out.setRGB(r / sum, v / sum, b / sum, THREE.SRGBColorSpace);
    return out.multiplyScalar(0.85 / Math.max(out.r, out.g, out.b, 0.12));
  } catch { return out; }
}

// it happens in the same room as TAKE: the sleeve of the record stands on the water, as tall as the picture allows, and lights the wall by itself.
// when a song ends its sleeve falls into the water and the next one was right behind
export function createMusic({ hall, blank, calm }) {
  const { scene, camera, tile, sea } = hall;
  const post = { bloom: 0.16, k: 0.05, ca: 0.4, vig: 0.9, grain: 0.03, fade: 0 };
  const box = new THREE.BoxGeometry(SIDE, SIDE, DEPTH).translate(0, SIDE / 2, -DEPTH / 2), round = new THREE.CylinderGeometry(SIDE * 0.472, SIDE * 0.472, 0.022, 128).rotateX(Math.PI / 2);
  const POINT = "varying vec2 vUv; varying vec3 vN, vF, vW; void main(){ vUv = uv; vF = normal; vec4 w = modelMatrix*vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }";
  const sleeves = Array.from({ length: MOST }, () => {
    const u = { tMap: { value: blank }, tNext: { value: blank }, uTex: { value: new THREE.Vector2(1, 1) }, uSwap: { value: 0 }, uSweep: { value: -1 }, uLit: { value: 1 }, tEnv: { value: hall.envMap }, uSpin: { value: 0 } };
    const group = new THREE.Group(), card = new THREE.Mesh(box, new THREE.ShaderMaterial({
      uniforms: u, vertexShader: POINT,
      fragmentShader: `
        uniform sampler2D tMap, tNext; uniform samplerCube tEnv; uniform vec2 uTex; uniform float uSwap, uSweep, uLit; varying vec2 vUv; varying vec3 vN, vF, vW;
        ${NOISE}
        vec2 square(float t){ return (vUv - 0.5)*(t < 1.0 ? vec2(1.0, t) : vec2(1.0/t, 1.0)) + 0.5; }
        void main(){
          vec3 n = normalize(vN), v = normalize(cameraPosition - vW), look = reflect(-v, n)*vec3(-1.0, 1.0, 1.0); float rim = pow(1.0 - max(dot(n, v), 0.0), 4.0); vec3 col;
          if (vF.z > 0.5) {
            col = texture2D(tMap, square(uTex.x)).rgb;
            // a new song prints itself over the old one, from one corner to the other
            float edge = vUv.x*0.6 + (1.0 - vUv.y)*0.4, front = uSwap*1.3 - 0.15;
            if (uSwap > 0.0) col = mix(col, texture2D(tNext, square(uTex.y)).rgb, smoothstep(front + 0.02, front - 0.02, edge)) + vec3(1.0, 0.95, 0.88)*exp(-pow((edge - front)*26.0, 2.0))*0.5*step(uSwap, 0.999);
            // printed board with varnish: fibres you only notice up close, and a tall lamp that slides over it
            float fine = clamp(length(fwidth(vUv))*420.0, 0.0, 1.0), tooth = mix(vnoise(vUv*vec2(620.0, 540.0)), 0.5, fine);
            col *= 0.965 + 0.07*tooth;
            float lamp = vUv.x + (vUv.y - 0.5)*0.22 + 0.012*(vnoise(vUv*9.0) - 0.5) - uSweep, band_ = exp(-pow(lamp/0.055, 2.0)) + 0.35*exp(-pow((lamp - 0.13)/0.02, 2.0));
            col = col*(1.0 + band_*0.22) + vec3(1.0, 0.98, 0.95)*band_*(0.05 + 0.06*tooth) + textureCube(tEnv, look, 2.0).rgb*(0.006 + 0.25*rim);
            vec2 e = min(vUv, 1.0 - vUv); float worn = smoothstep(0.0055, 0.0, min(e.x, e.y))*(0.35 + 0.65*vnoise(vUv*vec2(90.0)));
            col = mix(col, vec3(0.62, 0.6, 0.56), worn*0.5);
          } else col = vec3(0.4, 0.385, 0.36)*(vF.y > 0.5 ? 0.6 : vF.z < -0.5 ? 0.05 : 0.16) + textureCube(tEnv, look, 3.0).rgb*0.04;
          gl_FragColor = vec4(col*uLit, 1.0);
        }`,
    }));
    const disc = new THREE.Mesh(round, new THREE.ShaderMaterial({
      uniforms: u, vertexShader: POINT.replace("varying vec2 vUv;", "varying vec2 vUv, vAt;").replace("vF = normal;", `vF = normal; vAt = position.xy/${(SIDE * 0.472).toFixed(4)};`),
      fragmentShader: `
        uniform sampler2D tMap; uniform samplerCube tEnv; uniform float uSpin, uLit; varying vec2 vUv, vAt; varying vec3 vN, vF, vW;
        void main(){
          float r = length(vAt), px = fwidth(r); vec3 n = normalize(vN), v = normalize(cameraPosition - vW), col;
          if (vF.z < 0.5) { gl_FragColor = vec4(vec3(0.01), 1.0); return; }
          float c = cos(uSpin), s = sin(uSpin); vec2 own = mat2(c, s, -s, c)*vAt;
          if (r < 0.335) col = texture2D(tMap, own/0.67 + 0.5).rgb*0.85*smoothstep(0.02, 0.024, r);
          else {
            // grooves comb the light: it only comes back along two fans, and they stay put while the record turns
            vec2 dir = vAt/max(r, 0.001), across = vec2(-dir.y, dir.x); vec3 h = normalize(normalize(vec3(-0.5, 1.4, 1.2)) + v);
            float comb = pow(max(1.0 - pow(dot(vec3(across, 0.0), h), 2.0), 0.0), 60.0), song = smoothstep(0.012, 0.0, abs(fract(r*7.3) - 0.5)*0.137);
            float cut = mix(0.75 + 0.25*sin(r*900.0 + 0.5*sin(own.x*7.0)), 0.8, clamp(px*300.0, 0.0, 1.0));
            col = vec3(0.0075) + vec3(0.62, 0.65, 0.7)*comb*0.34*cut*(1.0 - 0.6*song) + textureCube(tEnv, reflect(-v, n)*vec3(-1.0, 1.0, 1.0), 4.0).rgb*0.03;
            col *= smoothstep(1.0, 0.985, r)*0.9 + 0.1;
          }
          gl_FragColor = vec4(col*uLit, 1.0);
        }`,
    }));
    disc.position.set(0, SIDE / 2, -DEPTH / 2);
    group.add(card, disc); group.visible = false; scene.add(group);
    return { group, disc, u, glow: new THREE.Color(0.8, 0.78, 0.75) };
  });
  hall.guests.push(...sleeves.map((s) => s.group));

  let list = [], from = null, since = 0, live = false, narrow = false, turned = 0;
  function put(s, item) { const t = item?.texture; s.u.tMap.value = t || blank; s.u.uTex.value.x = t ? shape(t) : 1; s.glow = item?.glow || s.glow; }
  function setCovers(next, release) {
    next.forEach((item) => { if (item.texture) item.glow = glow(item.texture); });
    if (from) release(from.list);
    from = list.length ? { list, release } : null;
    list = next; since = performance.now();
    if (!from) return sleeves.forEach((s, i) => put(s, list[i]));
    sleeves.forEach((s, i) => { const t = (list[i] || list.at(-1))?.texture; s.u.tNext.value = t || blank; s.u.uTex.value.y = t ? shape(t) : 1; });
  }
  function settle() {
    if (!from) return 0;
    const k = clamp((performance.now() - since) / 1500);
    if (k < 1) return ease(k);
    sleeves.forEach((s, i) => put(s, list[i]));
    from.release(from.list); from = null;
    return 0;
  }

  const whole = () => COMING + Math.max(1, list.length) + LEAVING, tint = new THREE.Color(), eye = V3(), heard = { at: -1 };
  function update(seg, p, t, dt, pointer) {
    hall.updateKv(1, t, dt, pointer, true);
    const n = Math.max(1, list.length), x = Math.max(0, p) * whole() - COMING, now = clamp(Math.floor(x), 0, n - 1), f = clamp(x - now), swap = settle();
    const falling = now < n - 1 ? band(f, FALL, 1) : 0, a = calm ? Number(falling > 0.5) * Math.PI / 2 : (Math.PI / 2) * Math.pow(falling, 2.6);
    turned = live && !calm ? (turned + dt * 3.49) % (Math.PI * 2) : turned;
    tint.copy(sleeves[now].glow).lerp((sleeves[now + 1] || sleeves[now]).glow, ease(falling));
    if (swap) tint.lerp(list[now]?.glow || tint, swap);

    sleeves.forEach((s, i) => {
      const k = i - now, down = k === 0 ? a : 0;
      s.group.visible = i < n && k >= 0 && k < 3;
      if (!s.group.visible) return;
      const mine = k === 0 ? f : k === 1 ? -1 + f : -2, out = k ? 0 : ease2(band(x, i - (i ? 0 : 0.25), i + 0.3)) * (1 - ease2(i === n - 1 ? band(x, n - 0.35, n) : band(f, FALL - 0.16, FALL - 0.02)));
      s.group.position.set(narrow ? 0 : 1.42, FLOOR_Y - 0.03 - (k === 0 ? 0.25 * band(falling, 0.985, 1) : 0), Z - (k - (k > 0 ? ease(falling) : 0)) * 0.16);
      s.group.rotation.set(down, narrow ? 0 : -0.1 + pointer.x * 0.05, 0);
      s.disc.position.y = SIDE * (0.5 + 0.2 * out);
      s.disc.visible = out > 0.01;
      s.u.uSpin.value = -turned; s.u.uSwap.value = swap;
      s.u.uSweep.value = mix(-0.3, 1.45, mine < 0 ? 0 : band(mine, 0.02, FALL));
      s.u.uLit.value = k === 0 ? 1 : mix(0.32, 1, ease(falling));
    });

    // the wall takes the colour of the cover, and the water repeats both
    tile.uTint.value.set(tint.r, tint.g, tint.b, 1);
    const hit = band(falling, 0.93, 1), run = falling > 0.93 ? hit * 0.8 : f < 0.35 && now > 0 ? 0.8 + f * 9 : -99;
    if (!calm) sea.uWaves.value[0].set(narrow ? 0 : 1.42, Z + SIDE * 0.5, run, run > 0 ? 0.3 * Math.exp(-Math.max(run, 0) * 0.5) : 0);
    if (Math.abs(heard.at - x) < 0.3 && now === Math.floor(heard.at) && falling > 0.9 && heard.f <= 0.9) cue("release");
    heard.at = x; heard.f = falling;

    // close enough to see only ink, then back until the whole cover fits from edge to edge, and at the end close again to land on the desk
    const mid = sleeves[0].group.position.x, tan = (fov) => Math.tan(THREE.MathUtils.degToRad(fov / 2)), fov = narrow ? 50 : 36, cam = camera.aspect;
    const full = narrow ? (SIDE * 1.0) / (2 * tan(fov) * cam) : (SIDE * 1.23) / (2 * tan(fov)), near_ = Math.min(SIDE / (2 * tan(fov) * cam), SIDE / (2 * tan(fov))) * 0.8, last = Math.min(SIDE / (2 * tan(38) * cam), SIDE / (2 * tan(38))) * 0.98;
    const back = ease2(band(x, -COMING, 0.16)), breath = now || f > 0.16 ? band(f, now ? 0 : 0.16, FALL) : 0, end = ease2(band(x, n - 0.28, n + LEAVING * 0.96));
    const reach = mix(mix(near_, full * mix(narrow ? 0.94 : 0.97, 1.02, falling ? 1 - ease(falling) * 0.6 : breath), back), last, end), centre = FLOOR_Y + SIDE / 2;
    const low = narrow ? full * tan(fov) * 0.235 : full * tan(fov) * 0.05;
    const pan = (1 - back) * 0.55;
    eye.set(mix(mix(mid - pan, 0, back), mid, end), centre + (1 - back) * 0.5 - low * back * (1 - end) + (calm ? 0 : Math.sin(t * 0.35) * 0.015), Z + reach);
    aim(camera, { pos: eye, look: V3(eye.x, eye.y, Z), fov: mix(fov, 38, end) }, pointer, 0.14 * back * (1 - end));
    camera.updateMatrixWorld();
    hall.updateEnv(eye.set(mid, 0, Z + 1.5), false);
    Object.assign(post, { bloom: mix(0.1, 0.18, back) * (1 - 0.5 * end), k: 0.05 * back * (1 - end), ca: 0.4 * back * (1 - end), vig: 0.9 * back * (1 - end) });
  }
  return {
    scene, camera, post, update, setCovers,
    setLive(on) { live = on; },
    resize(w, h) { narrow = w / h < 0.9; },
    get cover() { return list.at(-1)?.texture || null; }, ready: true,
  };
}
