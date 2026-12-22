import * as THREE from "./vendor/three-r170.js?v=18";
import { Path, V3, aim, asset, band, canvasTexture, clamp, cue, ease, ease2, loadBytes, mix, screenMaterial, shape } from "./kit.js?v=18";
import { FLOOR_Y, FRAME, R } from "./hall.js?v=18";

// skell happens in the same room as TAKE: the wall turns over and each capture becomes the place, with the emblem standing in it.
// what the emblem is made of comes from the captures too, dark chrome in the first world and glass in the second
const WORLDS = [
  { ink: [0.95, 0.93, 1.0], word: 0.62 },
  { ink: [1.0, 0.93, 0.78], word: 0.66 },
  { ink: [0, 0, 0], word: 0 },
];
const ACT = [[-1, -0.24], [0.34, 0.52], [0.74, 0.88]];

// the emblem comes as half a relief, places, heights, normals and triangles in a row, and its other half is the mirror
function relief(buf) {
  const REACH = 0.6, head = new DataView(buf), nv = head.getUint32(0, true), nt = head.getUint32(4, true), top = head.getFloat32(8, true);
  const xy = new Int16Array(buf, 12, nv * 2), zz = new Uint16Array(buf, 12 + nv * 4, nv), nn = new Int16Array(buf, 12 + nv * 6, nv * 3), idx = new Uint16Array(buf, 12 + nv * 12, nt * 3);
  const pos = new Float32Array(nv * 6), nor = new Float32Array(nv * 6), ind = new Uint16Array(nt * 6);
  for (let i = 0; i < nv; i++) for (const [at, side] of [[i, 1], [nv + i, -1]]) {
    pos.set([(xy[i * 2] / 32767) * REACH, (xy[i * 2 + 1] / 32767) * REACH, (zz[i] / 65535) * top * side], at * 3);
    nor.set([nn[i * 3] / 32767, nn[i * 3 + 1] / 32767, (nn[i * 3 + 2] / 32767) * side], at * 3);
  }
  for (let t = 0; t < nt; t++) { const [a, b, c] = idx.subarray(t * 3, t * 3 + 3); ind.set([a, b, c, nv + a, nv + c, nv + b], t * 6); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(ind, 1));
  return g;
}
// the word has to be as tall as the sky, so i draw its letters to measure instead of stretching a font
function drawName(g, c, wide) {
  const W = c.width, H = c.height, gap = W * (wide ? 0.026 : 0.034), cw = (W - gap * 4) / 5, s = cw * (wide ? 0.27 : 0.29), b = s * (wide ? 0.92 : 0.96);
  g.fillStyle = g.strokeStyle = "#fff";
  const at = (i) => i * (cw + gap), bar = (x, y, w, h) => g.fillRect(x, y, w, h), poly = (...p) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  const x0 = s / 2, x1 = cw - s / 2, r = (x1 - x0) / 2, m = cw / 2;
  g.lineWidth = s; g.beginPath();
  g.moveTo(x1, H * 0.29); g.lineTo(x1, s / 2 + r); g.arc(m, s / 2 + r, r, 0, Math.PI, true); g.lineTo(x0, H * 0.33);
  g.bezierCurveTo(x0, H * 0.5, x1, H * 0.5, x1, H * 0.67);
  g.lineTo(x1, H - s / 2 - r); g.arc(m, H - s / 2 - r, r, 0, Math.PI); g.lineTo(x0, H * 0.71); g.stroke();
  const k = at(1), t = s * 1.12, joint = H * 0.56;
  bar(k, 0, s, H);
  poly([k + cw - t, 0], [k + cw, 0], [k + s, joint + (t * joint) / (cw - s)], [k + s, joint * ((cw - t - s) / (cw - s)) + 0.02 * H]);
  poly([k + s + (cw - s) * 0.18, joint * 0.86], [k + s + (cw - s) * 0.18 + t, joint * 0.6], [k + cw, H], [k + cw - t, H]);
  const e = at(2);
  bar(e, 0, s, H); bar(e, 0, cw, b); bar(e, H - b, cw, b); bar(e, H * 0.47 - b / 2, cw * 0.86, b);
  for (const l of [at(3), at(4)]) { bar(l, 0, s, H); bar(l, H - b, cw, b); }
}

export function createSkell({ renderer, calm, hall, blank }) {
  const { scene, camera, tile, sea, PICTURE } = hall;
  const post = { bloom: 0.16, k: 0.06, ca: 0.4, vig: 0.85, grain: 0.03, fade: 0 };
  const names = { wide: canvasTexture(1536, 440, (g, c) => drawName(g, c, true), THREE.NoColorSpace), tall: canvasTexture(1024, 690, (g, c) => drawName(g, c, false), THREE.NoColorSpace) };
  const loader = new THREE.TextureLoader();
  let ready = false;
  const load = (file, space) => loader.loadAsync(asset(`skell/${file}`)).then((t) => {
    t.colorSpace = space; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 8;
    return t;
  }).catch(() => blank);
  const pictures = WORLDS.map(() => ({ map: blank, deep: blank }));
  Promise.all(WORLDS.map(async (_, i) => { const [map, deep] = await Promise.all([load(`world-${i + 1}.webp`, THREE.SRGBColorSpace), load(`depth-${i + 1}.webp`, THREE.NoColorSpace)]); pictures[i] = { map, deep }; })).then(async () => {
    for (const p of pictures) for (const t of [p.map, p.deep]) { if (t !== blank) renderer.initTexture(t); await new Promise(requestAnimationFrame); }
    ready = true;
  });

  const skin = {
    tEnv: { value: hall.envMap }, tA: tile.tA, tB: tile.tB, uTurn: tile.uTurn, uGlass: { value: 0 }, uFade: { value: 1 },
  };
  const emblem = new THREE.Group();
  loadBytes(asset(document.querySelector('meta[name="take-skell"]')?.content || "skell.bin")).then((bytes) => {
    emblem.add(new THREE.Mesh(relief(bytes), new THREE.ShaderMaterial({
      uniforms: skin,
      vertexShader: "varying vec3 vN, vP; void main(){ vec4 w = modelMatrix*vec4(position, 1.0); vP = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }",
      fragmentShader: `
        uniform samplerCube tEnv; uniform sampler2D tA, tB; uniform vec3 uTurn; uniform float uGlass, uFade; varying vec3 vN, vP;
        ${PICTURE}
        // glass needs no second pass here: the wall is a cylinder, so i know what any bent ray is going to hit
        vec3 through(vec3 o, vec3 d){
          float a = dot(d.xz, d.xz), b = dot(o.xz, d.xz), t = (-b + sqrt(max(b*b - a*(dot(o.xz, o.xz) - ${(R * R).toFixed(1)}), 0.0)))/max(a, 0.0001);
          vec3 h = o + d*t; float down = step(h.y, ${FLOOR_Y.toFixed(2)}); h.y = mix(h.y, 2.0*${FLOOR_Y.toFixed(2)} - h.y, down);
          vec2 at = vec2(atan(h.x, -h.z)*${R.toFixed(1)}, h.y), uv = frameUv(at);
          float s = length(h.xz - uTurn.xy) + (h.y - ${FLOOR_Y.toFixed(2)})*0.9;
          return mix(texture2D(tA, uv).rgb, texture2D(tB, uv).rgb, smoothstep(0.8, 1.8, uTurn.z - s))*(1.0 - 0.45*down);
        }
        void main(){
          vec3 n = normalize(vN), v = normalize(cameraPosition - vP); if (dot(n, v) < 0.0) n = -n;
          float nv = clamp(dot(n, v), 0.0, 1.0), rim = pow(1.0 - nv, 3.0);
          vec3 seen = textureCube(tEnv, reflect(-v, n)*vec3(-1.0, 1.0, 1.0)).rgb;
          vec3 dark = seen*(0.16 + 1.05*rim) + pow(max(seen - 0.55, 0.0), vec3(1.4))*0.9;
          vec3 glass = dark;
          if (uGlass > 0.001) {
            glass = vec3(through(vP, refract(-v, n, 0.80)).r, through(vP, refract(-v, n, 0.775)).g, through(vP, refract(-v, n, 0.75)).b);
            glass = glass*(0.72 + 0.4*pow(nv, 2.0))*vec3(1.0, 0.99, 0.97) + seen*(0.05 + 0.95*rim)*0.9 + pow(max(seen - 0.8, 0.0), vec3(1.2))*0.7;
          }
          gl_FragColor = vec4(mix(dark, glass, uGlass)*uFade, 1.0);
        }`,
    })));
  }).catch((error) => console.warn("skell", error));
  emblem.visible = false;
  scene.add(emblem);

  let captures = [];
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(16, 9), screenMaterial({ rim: 0, blank }));
  photo.material.depthTest = false; photo.renderOrder = 5; photo.visible = false;
  scene.add(photo);
  const setCaptures = (list) => { captures = list; paint(); };

  let path = null, narrow = false;
  const HOME = () => (narrow ? { x: 0, y: 0.62, z: -3.2, s: 3.5 } : { x: 2.75, y: 0.66, z: -3.2, s: 4.1 });
  function plot() {
    const n = narrow, reach = Math.min(FRAME.h / (2 * Math.tan(THREE.MathUtils.degToRad(21))), FRAME.w / (2 * Math.tan(THREE.MathUtils.degToRad(21)) * camera.aspect)), mid = FLOOR_Y + FRAME.h / 2;
    path = new Path(n
      ? [
          { p: 0, pos: V3(0, -1.5, 5.4), look: V3(0, 0.55, -6), fov: 56 },
          { p: 0.14, pos: V3(-0.9, -1.55, 5.0), look: V3(0, 0.75, -6), fov: 56 },
          { p: 0.36, pos: V3(0.9, -1.35, 4.5), look: V3(0, 0.8, -6), fov: 56 },
          { p: 0.52, pos: V3(1.1, -1.6, 4.3), look: V3(0.1, 0.8, -6), fov: 56 },
          { p: 0.76, pos: V3(-1.0, -1.1, 3.6), look: V3(0, 0.9, -6), fov: 54 },
          { p: 0.97, pos: V3(0, mid, -R + reach * 0.96), look: V3(0, mid, -R), fov: 42 },
        ]
      : [
          { p: 0, pos: V3(0, -1.5, 4.7), look: V3(0, 0.3, -6), fov: 45 },
          { p: 0.14, pos: V3(-0.9, -1.6, 4.2), look: V3(0, 0.75, -6), fov: 45 },
          { p: 0.36, pos: V3(0.9, -1.35, 3.6), look: V3(0.3, 0.8, -6), fov: 45 },
          { p: 0.52, pos: V3(1.2, -1.65, 3.2), look: V3(0.4, 0.95, -6), fov: 46 },
          { p: 0.76, pos: V3(-1.7, -1.1, 2.6), look: V3(-0.4, 1.0, -6), fov: 46 },
          { p: 0.97, pos: V3(0, mid, -R + reach * 0.96), look: V3(0, mid, -R), fov: 42 },
        ]);
  }
  const view = { pos: V3(), look: V3(), fov: 42 };

  const focus = { i: -1, to: 0, from: 0, at: 0, y: 0, b: 0 };
  const panel = document.getElementById("skellView");
  function paint() {
    const on = focus.i >= 0 && focus.to === 1;
    document.documentElement.classList.toggle("skell-focus", on);
    if (!panel) return;
    panel.setAttribute("aria-hidden", String(!on));
    panel.querySelector("[data-count]").textContent = on ? `${focus.i + 1} of ${captures.length}` : "";
  }
  function open(i) {
    if (!captures[i] || window.takeScroll?.name !== "skell") return;
    const u = photo.material.uniforms, t = captures[i].texture;
    u.tMap.value = t || blank; u.uTexAspect.value.setScalar(shape(t));
    if (focus.to !== 1) Object.assign(focus, { from: focus.b, to: 1, at: performance.now() });
    focus.i = i; focus.y = window.takeScroll.y;
    cue("open"); paint();
  }
  function close() {
    if (!focus.to) return;
    Object.assign(focus, { from: focus.b, to: 0, at: performance.now() });
    cue("close"); paint();
  }
  const step = (d) => focus.i >= 0 && open((focus.i + d + captures.length) % captures.length);
  panel?.querySelector("[data-prev]").addEventListener("click", () => step(-1));
  panel?.querySelector("[data-next]").addEventListener("click", () => step(1));
  panel?.querySelector("[data-close]").addEventListener("click", close);
  document.getElementById("skellInspect")?.addEventListener("click", () => open(0));
  addEventListener("keydown", (e) => {
    if (focus.to !== 1) return;
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
  });
  function click(x, y) {
    if (focus.to === 1) close();
    else hall.touch(x, y);
  }

  const heard = {};
  const once = (name, on, sound) => { if (on && !heard[name]) cue(sound); heard[name] = on; };
  function update(seg, p, t, dt, pointer) {
    const lead = Math.min(0, p), q = Math.max(0, p);
    hall.updateKv(0.5 + (lead + 1) * 0.5, t, dt, pointer, true);

    // three turns of the wall. each one starts where something touches the water and runs up like the first wave did
    const turns = ACT.map(([a, b]) => (ready ? band(p, a, b) : 0)), now_ = turns.reduce((n, k) => n + (k >= 1), 0), k = turns[now_] || 0;
    const A = pictures[now_ - 1], B = pictures[now_] || A, home = HOME(), centre = now_ ? home.z : -2.6;
    tile.uKind.value.set(now_ ? 1 : 0, 1);
    tile.uTurn.value.set(0, centre, k > 0 ? mix(now_ ? 0.6 : 3, 30, k * (0.6 + 0.4 * k)) : -99);
    tile.tA.value = A?.map || blank; tile.tDepthA.value = A?.deep || blank; tile.tB.value = B?.map || blank; tile.tDepthB.value = B?.deep || blank;
    tile.uInkA.value.set(...(WORLDS[now_ - 1] || WORLDS[0]).ink); tile.uInkB.value.set(...(WORLDS[now_] || WORLDS[2]).ink);
    if (k > 0 && k < 1) sea.uWaves.value[0].set(0, centre, tile.uTurn.value.z, 0.42 * (1 - k * 0.7));
    const names_ = narrow ? { map: names.tall, w: 7.7, y: 5.75 } : { map: names.wide, w: 12, x: -1.5, y: 4.85 };
    tile.tWord.value = names_.map;
    tile.uWordBox.value.set(names_.w, (names_.w * names_.map.userData.h) / names_.map.userData.w, names_.x || 0, names_.y);
    const risen = [ease2(band(p, -0.3, 0.1)) * (1 - ease2(band(p, 0.3, 0.42))), ease2(band(p, 0.46, 0.62)) * (1 - ease2(band(p, 0.7, 0.8))), 0];
    tile.uWordUp.value.set(risen[now_ - 1] || 0, risen[now_] || 0);

    const v = path.at(q);
    view.pos.copy(v.pos); view.look.copy(v.look); view.fov = v.fov;
    if (lead < 0) { const b = ease2(1 + lead); view.pos.lerpVectors(camera.position, v.pos, b); view.look.lerpVectors(V3(0, narrow ? -0.9 : -1, -6), v.look, b); view.fov = mix(camera.fov, v.fov, b); }
    const free = 1 - band(q, 0.84, 0.94);
    aim(camera, view, pointer, 0.5 * free);
    tile.uPar.value.set(-camera.position.x * 0.0085, (camera.position.y + 1.4) * 0.006).multiplyScalar(free);

    // the emblem comes up through the same water the other one went into
    const up = ease2(band(p, -0.34, 0.1)), leave = ease2(band(q, 0.74, 0.92));
    emblem.visible = up > 0 && leave < 1;
    emblem.scale.setScalar(home.s * (1 + leave * 0.5));
    emblem.position.set(home.x, mix(FLOOR_Y - home.s * 0.62, home.y, up) + (calm ? 0 : Math.sin(t * 0.6) * 0.04) + leave * leave * 6.5, home.z + leave * 3.4);
    const turnY = calm ? 0 : Math.sin(t * 0.32) * 0.12;
    emblem.rotation.set(pointer.y * 0.08, -0.35 + (1 - up) * -1.6 + ease2(band(q, 0.34, 0.56)) * Math.PI * 2 + (q - 0.3) * 0.7 + turnY + pointer.x * 0.2, 0);
    skin.uGlass.value = ease(band(q, 0.4, 0.5));
    if (emblem.visible || k > 0) hall.updateEnv(emblem.position, false);
    if (Math.abs(p) < 1) {
      once("in", p > -0.26 && p < 0.3, "drop"); once("glass", q > 0.4 && q < 0.75, "through"); once("last", q > 0.78, "drip");
    }

    focus.b = mix(focus.from, focus.to, ease2(clamp((performance.now() - focus.at) / (calm ? 1 : 700))));
    photo.visible = focus.b > 0.002;
    if (photo.visible) {
      const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), d = 2, size = Math.min((2 * tan * d * (innerHeight < 520 ? 0.66 : 0.76)) / 9, (2 * tan * d * camera.aspect * 0.9) / 16);
      camera.updateMatrixWorld();
      photo.quaternion.copy(camera.quaternion);
      photo.position.set(0, (1 - focus.b) * -tan * d * 1.6, -d).applyMatrix4(camera.matrixWorld);
      photo.scale.setScalar(size * (0.9 + 0.1 * focus.b));
      photo.material.uniforms.uGain.value = 1.02;
      tile.uShade.value = 1 - 0.82 * focus.b; skin.uFade.value = 1 - 0.85 * focus.b;
      if (focus.to === 1 && Math.abs((window.takeScroll?.y || 0) - focus.y) > innerHeight * 0.12) close();
    } else { skin.uFade.value = 1; if (!focus.to) focus.i = -1; }
    Object.assign(post, { k: 0.06 * free, ca: 0.4 * free, bloom: mix(0.16, 0.1, 1 - free), vig: mix(0.85, 0, 1 - free) });
    sea.uDim.value = mix(1, 0.35, band(p, -0.6, -0.1));
  }
  function resize(w, h) {
    narrow = w < 761 && h > w;
    plot();
  }
  return { scene, camera, post, update, resize, setCaptures, click, hover: () => false, get ready() { return ready; } };
}
