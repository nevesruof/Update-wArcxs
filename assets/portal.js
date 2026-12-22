import * as THREE from "./vendor/three-r170.js?v=20";
import { V3, band, canvasTexture, clamp, cue, ease, mirrorFloor, mix, mono, NOISE, tall } from "./kit.js?v=20";
import { createProps } from "./props.js?v=20";

export const K = 12;
export const GLASS = { w: 0.88, h: 0.45 };
const FLOOR = -2.4, BACK = -34;

// where things stand once i am in: one list, one object and the light above them. everything else is empty on purpose.
// list: distance, width and place inside the picture (from the left, from the top), row and header heights, all in parts of the picture
const PLACE = {
  wide: { fov: 34, shift: [0, 0.02], eye: 1.62, list: { d: 7, x: 0.058, w: 0.35, y: 0.215, head: 0.066, row: 0.077 }, thing: { x: 0.69, d: 10.4, s: 1.04, y: 1.62 }, bar: 0.052, lamp: 0.148 },
  tall: { fov: 46, shift: [0, 0.25], eye: 1.7, list: { d: 7, x: 0.051, w: 0.898, y: 0.497, head: 0.046, row: 0.0555 }, thing: { x: 0.5, d: 10.4, s: 0.98, y: 1.5 }, bar: 0.046, lamp: 0.094 },
};
const REST = -3;

export function createLinks({ renderer, lite, calm, markGeometry, prepare }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.3, 600), rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  let narrow = innerWidth / innerHeight < 0.9, rows = [], hover = -1, chosen = -1, size = [1280, 720], song = "";

  // the car on the lock screen drove off and left its studio on: the same lamp at the same height, and a floor to put things on
  const studio = { uPower: { value: 0 }, uAt: { value: 3.4 } };
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(190, 60), new THREE.ShaderMaterial({
    uniforms: studio, depthWrite: false,
    vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }",
    fragmentShader: `
      uniform float uPower, uAt; varying vec3 vW;
      ${NOISE}
      void main(){
        float d = abs(vW.y - uAt), wide = exp(-pow(vW.x/46.0, 4.0)), line = smoothstep(0.11, 0.06, d);
        vec3 col = vec3(1.0, 0.985, 0.955)*(line*2.3 + exp(-d*1.6)*0.11 + exp(-d*0.19)*0.02)*wide*uPower;
        gl_FragColor = vec4(col + (hash21(gl_FragCoord.xy) - 0.5)*0.002, 1.0);
      }`,
  }));
  wall.position.set(0, 12, BACK); wall.renderOrder = -5;
  const floor = mirrorFloor({
    w: 190, d: 70, y: FLOOR, scale: lite ? 0.4 : 0.6, strength: 0.62,
    // it gives back what stands on it, and only a trace of the lamp
    ground: "vec4 ground(vec3 p){ float d = distance(p, cameraPosition); mirrorK = mix(0.14, 1.0, smoothstep(6.2, 8.4, d))*mix(1.0, 0.3, smoothstep(11.0, 26.0, d)); return vec4(vec3(0.0016, 0.0017, 0.0019), 1.35); }",
  });
  floor.position.z = -34; floor.userData.eye = camera;
  scene.add(wall, floor);
  const props = createProps({ renderer, markGeometry, prepare, camera, scene });

  const glassLayer = new THREE.Mesh(new THREE.PlaneGeometry(GLASS.w * K, GLASS.h * K), new THREE.ShaderMaterial({
    uniforms: { uOn: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uOn; varying vec2 vUv;
      void main(){
        vec2 cell = vUv*vec2(360.0, 184.0);
        float px = 1.0/max(fwidth(cell.x), 1e-5);
        float vis = smoothstep(2.5, 7.0, px)*(1.0 - smoothstep(60.0, 160.0, px))*uOn;
        vec2 f = fract(cell);
        float sx = f.x*3.0;
        vec3 m = vec3(smoothstep(0.05, 0.2, sx)*smoothstep(0.95, 0.8, sx), smoothstep(1.05, 1.2, sx)*smoothstep(1.95, 1.8, sx), smoothstep(2.05, 2.2, sx)*smoothstep(2.95, 2.8, sx));
        m *= smoothstep(0.02, 0.12, f.y)*smoothstep(0.98, 0.88, f.y);
        gl_FragColor = vec4(mix(vec3(1.0), m*3.4 + 0.02, vis), 1.0);
      }`,
    transparent: true, depthWrite: false, depthTest: false,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendEquation: THREE.AddEquation,
  }));
  glassLayer.position.z = 0.001; glassLayer.renderOrder = 10; glassLayer.visible = !calm;
  scene.add(glassLayer);

  // the window and the bar are drawn once each and only again when what they say changes. red is ink, green is quiet ink, blue takes the colour of the row
  const list = { uOpen: { value: 0 }, uAccent: { value: Array.from({ length: 8 }, () => V3(0.6, 0.62, 0.66)) }, uBar: { value: -1 }, uBarOn: { value: 0 }, uPart: { value: new THREE.Vector3(0.1, 7, 1) }, uPx: { value: new THREE.Vector2(1, 1) } };
  const sheet = (w, h, draw) => canvasTexture(w, h, (g, c, ...args) => { g.fillStyle = "#000"; g.fillRect(0, 0, w, h); g.globalCompositeOperation = "lighter"; g.textBaseline = "alphabetic"; draw(g, c, ...args); }, THREE.NoColorSpace);
  let listMap = null, barMap = null, barSpots = [];
  const window_ = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { tMap: { value: null }, ...list }, transparent: true, depthWrite: false, depthTest: false,
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }",
    fragmentShader: `
      uniform sampler2D tMap; uniform float uOpen, uBar, uBarOn; uniform vec3 uAccent[8], uPart; uniform vec2 uPx; varying vec2 vUv;
      void main(){
        float down = 1.0 - vUv.y, at = (down - uPart.x)/(1.0 - uPart.x)*uPart.y; int row = int(clamp(at, 0.0, uPart.y - 1.0));
        float born = smoothstep(0.0, 0.22, uOpen*1.5 - 0.12 - max(at, 0.0)*0.09), mine = step(0.0, at);
        vec3 m = texture2D(tMap, vec2(vUv.x, vUv.y + (1.0 - born)*0.02)).rgb*born; float a = max(max(m.r, m.g), m.b);
        vec3 ink = (vec3(0.95, 0.94, 0.915)*m.r + vec3(0.4, 0.41, 0.43)*m.g + uAccent[row]*m.b)/max(a, 0.001);
        vec2 e = min(vUv, 1.0 - vUv)/uPx, w = fwidth(vUv)/uPx;
        // one white bar for the whole list: it travels, the names just let it pass
        float inside = mine*uBarOn*smoothstep(0.5, 0.5 - fwidth(at)*1.4, abs(at - uBar - 0.5));
        vec3 panel = vec3(0.0105, 0.011, 0.012); float solid = 0.8*smoothstep(0.0, 0.3, uOpen);
        float hair = mine*(1.0 - smoothstep(0.7, 1.7, abs(fract(at + 0.5) - 0.5)/fwidth(at)))*step(0.02, fract(at + 0.02) + step(at, 0.5))*0.1*born;
        float edge = 1.0 - smoothstep(0.6, 1.6, min(e.x/w.x, e.y/w.y)); edge *= 0.2*smoothstep(0.0, 0.3, uOpen);
        vec3 col = mix(panel, vec3(0.62, 0.62, 0.6), max(hair, edge)*0.9);
        col = mix(mix(col, ink, a), mix(vec3(0.9, 0.89, 0.865), vec3(0.01), smoothstep(0.0, 0.5, a)*mix(1.0, 0.96, step(m.r, 0.1))), inside);
        gl_FragColor = vec4(col, max(max(solid, a), max(edge, inside)));
      }`,
  }));
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { tMap: { value: null }, uOpen: list.uOpen }, transparent: true, depthWrite: false, depthTest: false,
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }",
    fragmentShader: `
      uniform sampler2D tMap; uniform float uOpen; varying vec2 vUv;
      void main(){ vec3 m = texture2D(tMap, vUv).rgb; float line = 1.0 - smoothstep(0.6, 1.6, (1.0 - vUv.y)/fwidth(vUv.y)), k = smoothstep(0.35, 0.8, uOpen);
        gl_FragColor = vec4((vec3(0.92, 0.91, 0.885)*m.r + vec3(0.42, 0.43, 0.45)*m.g + vec3(0.6)*line*0.16)*k, max(max(m.r, m.g), 0.55)*k); }`,
  }));
  window_.renderOrder = 4; bar.renderOrder = 5;
  // they belong to the glass and not to the room, so the floor does not get to see them
  window_.layers.set(1); bar.layers.set(1); camera.layers.enable(1);
  scene.add(window_, bar);

  const cut = (g, text, most) => { let t = text; while (t.length > 1 && g.measureText(t === text ? t : `${t}…`).width > most) t = t.slice(0, -1).trimEnd(); return t === text ? t : `${t}…`; };
  const drawList = (g, c) => {
    const P = PLACE[narrow ? "tall" : "wide"].list, W = c.width, H = c.height, u = H / (P.head + P.row * rows.length), head = P.head * u, row = P.row * u, m = narrow ? row * 0.36 : row * 0.42;
    g.font = mono(row * (narrow ? 0.235 : 0.215)); g.fillStyle = "#0f0"; g.fillText("links", m, head * 0.63); g.textAlign = "right"; g.fillText(String(rows.length), W - m, head * 0.63); g.textAlign = "left";
    rows.forEach((r, i) => {
      const y = head + i * row;
      g.fillStyle = "#f00"; g.font = tall(row * 0.66, 700); g.fillText(r.label, m, y + row * 0.725);
      const from = m + g.measureText(r.label).width + row * 0.5, most = W - m - from;
      g.textAlign = "right";
      if (r.detail) { g.font = mono(row * 0.2); g.fillStyle = "#00f"; g.fillText(cut(g, r.detail, most), W - m, y + row * (r.handle ? 0.745 : 0.57)); }
      if (r.handle) { g.font = mono(row * 0.225); g.fillStyle = "#0f0"; g.fillText(cut(g, r.handle, most), W - m, y + row * (r.detail ? 0.41 : 0.575)); }
      g.textAlign = "left";
    });
  };
  const profile = window.takeProfile || {}, hour = () => { try { return new Intl.DateTimeFormat("en-GB", { timeZone: profile.timezone, hour: "2-digit", minute: "2-digit" }).format(new Date()); } catch { return ""; } };
  const drawBar = (g, c) => {
    const W = c.width, H = c.height, m = H * 0.62; barSpots = [];
    g.save(); g.translate(m + H * 0.2, H * 0.5); g.scale(H * 0.0026, H * 0.0026); g.fillStyle = "#f00"; g.fill(new Path2D(document.getElementById("markPath").getAttribute("d")), "evenodd"); g.restore();
    g.font = mono(H * 0.29); let x = m + H * 0.95;
    const word = (text, ink, spot) => { g.fillStyle = ink; g.fillText(text, x, H * 0.6); const w = g.measureText(text).width; if (spot !== undefined) barSpots[spot] = [x - H * 0.25, w + H * 0.5]; x += w + H * 0.75; };
    word("now", "#f00", 0); word("uses", "#f00", 1);
    if (!narrow && song) { x = W * 0.5 - g.measureText(song).width / 2; word(song, "#0f0", 2); }
    g.textAlign = "right"; g.fillStyle = "#f00"; g.fillText(hour(), W - m, H * 0.6);
    const place = (profile.place || "").toLowerCase(); g.fillStyle = "#0f0"; g.fillText(place, W - m - g.measureText("00:00  ").width, H * 0.6); g.textAlign = "left";
  };
  setInterval(() => barMap?.userData.redraw(), 20000);

  const at = V3(), fin = { pos: V3(0, 0, REST), look: V3(0, 0, REST - 10), fov: 40, shift: [0, 0] };
  // from a place in the picture, seen from the last stop, to a point in the room
  function spot(x, y, d) { const t = Math.tan(THREE.MathUtils.degToRad(fin.fov / 2)); return at.set((x * 2 - 1) * t * d * camera.aspect, fin.pos.y + (1 - (y + fin.shift[1]) * 2) * t * d, fin.pos.z - d); }
  function layout() {
    const P = PLACE[narrow ? "tall" : "wide"], t = 2 * Math.tan(THREE.MathUtils.degToRad(P.fov / 2)), n = Math.max(1, rows.length);
    fin.fov = P.fov; fin.shift = P.shift; fin.pos.set(0, FLOOR + P.eye, REST); fin.look.set(0, FLOOR + P.eye, REST - 10);
    const L = P.list, tallness = L.head + L.row * n, w = L.w * t * L.d * camera.aspect, h = tallness * t * L.d;
    window_.scale.set(w, h, 1); window_.position.copy(spot(L.x + L.w / 2, L.y + tallness / 2, L.d));
    list.uPart.value.set(L.head / tallness, n, 1); list.uPx.value.set(1, 1);
    bar.scale.set(t * L.d * camera.aspect, P.bar * t * L.d, 1); bar.position.copy(spot(0.5, 1 - P.bar / 2, L.d));
    const px = narrow ? 3 : 1.75, lw = Math.round(clamp(L.w * size[0] * px, 700, 1500)), lh = Math.round((lw * h) / w), bw = Math.round(clamp(size[0] * (narrow ? 3 : 1.5), 1000, 2600)), bh = Math.round(bw * P.bar / camera.aspect);
    if (!listMap || listMap.userData.w !== lw || listMap.userData.h !== lh) { listMap?.dispose(); listMap = sheet(lw, lh, drawList); window_.material.uniforms.tMap.value = listMap; }
    if (!barMap || barMap.userData.w !== bw || barMap.userData.h !== bh) { barMap?.dispose(); barMap = sheet(bw, bh, drawBar); bar.material.uniforms.tMap.value = barMap; }
    props.stand.position.copy(spot(P.thing.x, 0.5, P.thing.d)); props.stand.position.y = FLOOR + P.thing.y; props.stand.scale.setScalar(P.thing.s);
    // the lamp hangs a little higher than on the lock screen, nothing touches it here
    studio.uAt.value = spot(0.5, P.lamp, REST - BACK).y;
  }

  const drag = { x: 0, y: 0, vx: 0, vy: 0 };
  let bright = 0, cutAt = -9, slide = 0, last = 0;
  function pose({ open, space, here, pick, t, dt, pointer }) {
    list.uOpen.value = open;
    const want = rows.length ? (hover >= 0 && here > 0.98 ? hover : pick) : -1;
    if (want !== chosen) {
      // the studio goes dark for a blink and when it comes back there is something else in it
      const from = chosen; chosen = want; cutAt = calm ? -9 : t; if (from < 0) slide = Math.max(0, want);
      if (from >= 0 && want >= 0 && here > 0.98) cue("light", { pan: 0.3 });
    }
    const since = t - cutAt, dark = calm ? 1 : since < 0.11 ? 1 - since / 0.11 : since < 0.16 ? 0 : since < 0.2 ? 0.7 : since < 0.235 ? 0.25 : Math.min(1, 0.4 + (since - 0.235) * 3);
    if (calm || since >= 0.11 || last !== chosen) { if (calm || since >= 0.11) { last = chosen; props.show(chosen >= 0 ? rows[chosen].label : ""); } }
    slide = calm ? Math.max(0, chosen) : slide + (Math.max(0, chosen) - slide) * Math.min(1, dt * 13);
    list.uBar.value = slide; list.uBarOn.value = chosen >= 0 ? ease(band(open, 0.75, 1)) : 0;
    bright = ease(clamp(space));
    studio.uPower.value = bright * mix(0.42, 1, dark);
    scene.environmentIntensity = 1.15 * bright * dark;
    drag.vx *= 0.94; drag.vy *= 0.94; drag.x = (drag.x + drag.vx * dt * 3) * 0.985; drag.y = (drag.y + drag.vy * dt * 3) * 0.95;
    const sway = calm ? 0 : Math.sin(t * 0.5) * 0.16;
    props.stand.rotation.set(-0.04 + drag.y + (calm ? 0 : Math.sin(t * 0.7) * 0.02), (narrow ? -0.2 : -0.34) + sway + drag.x + pointer.x * 0.25, 0);
    props.stand.position.y = FLOOR + PLACE[narrow ? "tall" : "wide"].thing.y + (calm ? 0 : Math.sin(t * 0.9) * 0.035);
    props.turn(calm ? 0 : t * 3.49);
    glassLayer.visible = !calm && here < 0.2;
  }

  function setRows(next) {
    const same = rows.length === next.length;
    rows = next.map((r) => ({ ...r }));
    rows.forEach((r, i) => list.uAccent.value[i]?.set(...(r.accent || [0.6, 0.62, 0.66])));
    if (same && listMap) listMap.userData.redraw(); else layout();
  }
  const corner = V3();
  function box(mesh, x, y, w, h) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [a, b] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { corner.set(a - 0.5, 0.5 - b, 0).applyMatrix4(mesh.matrixWorld).project(camera); const px = (corner.x * 0.5 + 0.5) * size[0], py = (0.5 - corner.y * 0.5) * size[1]; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  // the links of the page are laid over what is drawn here: every row, then now, uses and the song
  function rects() {
    window_.updateWorldMatrix(true, false); bar.updateWorldMatrix(true, false);
    const head = list.uPart.value.x, h = (1 - head) / Math.max(1, rows.length);
    return [...rows.map((_, i) => box(window_, 0, head + i * h, 1, h)), ...[0, 1, 2].map((i) => (barSpots[i] ? box(bar, barSpots[i][0] / barMap.userData.w, 0, barSpots[i][1] / barMap.userData.w, 1) : null))];
  }
  function resize(w, h, pr) {
    size = [w, h]; narrow = w / h < 0.9;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    rt.setSize(Math.round(w * pr * (lite ? 0.6 : 1)), Math.round(h * pr * (lite ? 0.6 : 1)));
    floor.userData.resize(w, h, pr);
    layout();
  }
  return {
    scene, camera, rt, pose, setRows, rects, resize, props, final: fin,
    setHover(i) { hover = i; },
    setSong(first, last_, title) { props.setSong(first, last_); if (title !== song) { song = title; barMap?.userData.redraw(); } },
    spin(dx, dy) { drag.vx = dx * 6; drag.vy = dy * 3; drag.x += dx * 6; drag.y += dy * 3; },
    get count() { return rows.length; },
  };
}
