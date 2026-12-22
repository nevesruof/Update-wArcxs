import * as THREE from "./vendor/three-r170.js?v=17";
import { SVGLoader } from "./vendor/three-r170.js?v=17";
import { Path, V3, aim, band, bakeEnv, clamp, cue, ease, ease2, lift, lightCard, mix, NOISE, screenMaterial, shape } from "./kit.js?v=17";
import { COLS, R, ROWH } from "./hall.js?v=17";

const NX = 78, NZ = 80, Z0 = 20, DEEP = 9, SCALE = 2;
const FROM = V3(0, 21, 15);
const SPOTS = [
  { pos: V3(9.4, 7.7, -21), ry: -0.72, s: 1.3 },
  { pos: V3(-9.2, 5.6, -33), ry: 0.52, s: 0.8 },
  { pos: V3(0, 6.4, -45), ry: 0, s: 1 },
];
const GLYPH = {
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
};
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = ease(x - i), g = ease(y - j);
  return mix(mix(hash(i, j), hash(i + 1, j), f), mix(hash(i, j + 1), hash(i + 1, j + 1), f), g);
}
const river = (z) => Math.sin(z * 0.16) * 2.4 + Math.sin(z * 0.07 + 1) * 1.6;

function land() {
  const cells = [], at = new Map(), word = "SKELL", left = -Math.floor((word.length * 6 - 1) / 2);
  const inked = new Set();
  [...word].forEach((ch, n) => GLYPH[ch].forEach((row, j) => [...row].forEach((bit, i) => {
    if (bit === "1") for (let d = 0; d < 2; d++) inked.add(`${left + n * 6 + i}|${-7 + j * 2 + d}`);
  })));
  for (let iz = 0; iz < NZ; iz++) for (let ix = 0; ix < NX; ix++) {
    const x = ix - NX / 2 + 0.5, z = Z0 - iz + 0.5;
    const ex = Math.abs(x) / (NX / 2), ez = Math.max((z - 11) / 9, (-z - 44) / 16, 0);
    if (Math.max(ex, ez) + (noise(x * 0.35, z * 0.35) - 0.5) * 0.5 > 0.9) continue;
    const gx = Math.round(x - 0.5), gz = Math.round(z - 0.5), ink = inked.has(`${gx}|${gz}`);
    const far = band(-z, 9, 22), off = Math.abs(x - river(z));
    const hills = (noise(x * 0.09 + 7, z * 0.09) * 9 + noise(x * 0.23, z * 0.23) * 3) * ease(band(off, 3.5, 15)) * far;
    const plain = noise(x * 0.17, z * 0.17) > 0.62 && Math.abs(x) > 17 ? 1 : 0;
    const lava = far > 0.1 && off < 1.6 + noise(z * 0.3, 3) * 1.2 && z > -52;
    // nothing grows between a screen and whoever stands in front of it
    let roof = 99, wash = 0;
    for (const { pos, ry, s } of SPOTS) {
      const dx = x - pos.x, dz = z - pos.z, out = dx * Math.sin(ry) + dz * Math.cos(ry), side = Math.abs(dx * Math.cos(ry) - dz * Math.sin(ry));
      if (out > -1.5 && out < 17 && side < 5.2 * s + 2.4) { roof = 1; if (out > 0) wash = Math.max(wash, Math.exp(-out / (4.2 * s)) * (1 - band(side, 4.4 * s, 5.2 * s + 2.4))); }
    }
    const top = ink ? 3 : lava ? -1 : Math.min(roof + (hash(x, z) > 0.7 ? 1 : 0), Math.round(far > 0 ? hills : plain));
    const cell = { x, z, top, ink, lava, wash, glow: 0, spill: 0, shade: 1 };
    at.set(`${ix}|${iz}`, cell); cell.ix = ix; cell.iz = iz;
    cells.push(cell);
  }
  for (const c of cells) {
    let higher = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const n = at.get(`${c.ix + dx}|${c.iz + dz}`); if (n && n.top > c.top) higher += Math.min(2, n.top - c.top); }
    c.shade = 1 - Math.min(0.7, higher * 0.075);
    if (c.lava) continue;
    for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) { const n = at.get(`${c.ix + dx}|${c.iz + dz}`); if (n?.lava) c.glow = Math.max(c.glow, 1 - Math.hypot(dx, dz) / 5.5); if (n?.ink) c.spill += Math.exp(-Math.hypot(dx, dz) * 0.8) * 0.42; }
  }
  return cells;
}

export function createSkell({ renderer, lite, calm, blank, hall }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  const post = { bloom: 0.34, k: 0.05, ca: 0.6, vig: 1, grain: 0.03, fade: 0 };
  const SUN = V3(0, 0.4, -1).normalize();

  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uSun: { value: SUN }, uDay: { value: 1 } },
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }",
    fragmentShader: `
      uniform vec3 uSun; uniform float uDay; varying vec3 vDir;
      ${NOISE}
      void main(){
        vec3 d = normalize(vDir), right = normalize(cross(uSun, vec3(0.0, 1.0, 0.0))), top = cross(right, uSun);
        float up = max(d.y, 0.0), ahead = dot(d, uSun);
        vec2 q = vec2(dot(d, right), dot(d, top))/max(ahead, 0.05), e = abs(q) - 0.165;
        float edge = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0), front = step(0.05, ahead);
        // a square sun, eclipsed: the light only leaks past its edge and leans to one corner
        float lean = 0.05 + 1.5*pow(smoothstep(-0.3, 0.24, -q.x*0.6 - q.y), 1.6);
        float veil = 0.75 + 0.5*fbm(q*5.0 + 3.0);
        vec3 c = vec3(0.0025, 0.0028, 0.0034) + vec3(0.36, 0.085, 0.018)*exp(-up*19.0)*smoothstep(0.1, 1.0, ahead)*0.4;
        c += (vec3(1.0, 0.3, 0.06)*exp(-max(edge, 0.0)*13.0)*0.2 + vec3(0.6, 0.12, 0.02)*exp(-max(edge, 0.0)*5.0)*0.045)*step(0.0, edge)*lean*veil*front;
        c += vec3(1.0, 0.5, 0.2)*exp(-pow((edge - 0.002)/0.0022, 2.0))*(0.25 + 6.0*lean)*front;
        gl_FragColor = vec4(c*uDay*smoothstep(-0.02, 0.01, d.y), 1.0);
      }`,
  }));
  scene.add(sky);

  const cells = land(), count = cells.length;
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const data = { from: new Float32Array(count * 4), lit: new Float32Array(count * 2), kind: new Float32Array(count * 4) };
  const split = COLS * 3, tiles = [];
  for (let j = 0; j < 14; j++) for (let i = -18; i < 18; i++) tiles.push({ th: ((i + 0.5) / split) * Math.PI * 2, y: (j + 0.5) * (ROWH / 2) - 2.15 });
  const landing = cells.filter((c) => c.ink || (Math.abs(c.x) < 17 && Math.abs(c.z) < 9)).sort((a, b) => b.ink - a.ink || Math.abs(a.x) + Math.abs(a.z) * 1.6 - Math.abs(b.x) - Math.abs(b.z) * 1.6).slice(0, tiles.length);
  const blockMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0 });
  const own = { uK: { value: 0 }, uTime: { value: 0 }, uWord: hall.tile.tWord, uWordBox: hall.tile.uWordBox, uLava: { value: 1 }, uInk: { value: 0 }, uOpen: { value: 0 }, uCrust: { value: new THREE.Vector2(10, 38) } };
  blockMaterial.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, own);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
      attribute vec4 aFrom; attribute vec4 aKind; uniform float uK; uniform vec4 uWordBox;
      varying vec3 vWorld; varying vec3 vFace; varying vec4 vKind; varying float vFly; varying float vUp; varying vec2 vWall;`)
      .replace("#include <beginnormal_vertex>", `
        vec3 end = vec3(instanceMatrix[3]); float tall = instanceMatrix[1][1];
        float delay = aKind.x, wall = step(-900.0, aFrom.w);
        float k = clamp(uK*1.9 - delay*0.9, 0.0, 1.0); k = k*k*(3.0 - 2.0*k);
        vec3 objectNormal = normal; vec3 spot = end + position*vec3(1.0, tall, 1.0);
        if (k < 1.0 && wall > 0.5) {
          float yaw = -aFrom.w*(1.0 - k), lie = 1.5708*(1.0 - smoothstep(0.08, 0.92, k)), grown = smoothstep(0.84, 1.0, k);
          mat3 face = mat3(cos(yaw), 0.0, -sin(yaw), 0.0, 1.0, 0.0, sin(yaw), 0.0, cos(yaw))*mat3(1.0, 0.0, 0.0, 0.0, cos(lie), sin(lie), 0.0, -sin(lie), cos(lie));
          vec3 slab = mix(vec3(0.9, 0.16, 0.935), vec3(1.0, tall, 1.0), grown);
          spot = mix(aFrom.xyz, end + vec3(0.0, tall*0.5, 0.0), k) + vec3(0.0, 0.7, 1.0)*sin(k*3.14159)*(1.4 + 2.2*delay) + face*(position*slab - vec3(0.0, slab.y*0.5, 0.0));
          objectNormal = face*normal;
        } else spot.y -= (1.0 - k)*(9.0 + 8.0*delay);
        vFace = normal; vKind = aKind; vFly = wall*(1.0 - smoothstep(0.25, 0.9, k)); vUp = k;
        vWall = vec2(aFrom.w*10.0 + position.x*${((Math.PI * 2 * R) / (COLS * 3)).toFixed(5)} - uWordBox.z, aKind.y - position.z*${(ROWH / 2).toFixed(4)} - uWordBox.w)/uWordBox.xy + 0.5;
        objectNormal.y *= tall;`)
      .replace("#include <begin_vertex>", "vec3 transformed = (spot - end)/vec3(1.0, tall, 1.0); vWorld = k < 1.0 ? end + position*vec3(1.0, tall, 1.0) : spot;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
      uniform float uTime, uLava, uInk, uOpen; uniform vec2 uCrust; uniform sampler2D uWord; varying vec3 vWorld; varying vec3 vFace; varying vec4 vKind; varying float vFly; varying float vUp; varying vec2 vWall;
      ${NOISE}`)
      .replace("#include <color_fragment>", `
        vec3 an = abs(vFace);
        vec2 q = an.y > 0.5 ? vWorld.xz : an.x > 0.5 ? vWorld.zy : vWorld.xy;
        vec3 block = floor(vWorld - vFace*0.5);
        float each = hash21(block.xz + block.y*17.0);
        vec2 pixel = floor(q*8.0);
        float grain = mix(hash21(pixel*0.37 + each*31.0), 0.5, smoothstep(12.0, 34.0, distance(vWorld, cameraPosition)));
        vec2 e = abs(fract(q) - 0.5);
        float seam = smoothstep(0.5, 0.455, max(e.x, e.y));
        float lava = step(0.5, vKind.w)*step(0.5, vFace.y);
        float topped = step(0.5, vFace.y);
        vec3 base = mix(vec3(0.05,0.045,0.043), vec3(0.075,0.068,0.064), topped)*(0.55 + 0.55*grain)*(0.75 + 0.5*each);
        base *= mix(0.45, 1.0, seam)*mix(1.0, vKind.z, topped);
        diffuseColor.rgb = base;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness - 0.35*step(0.8, grain)*topped;")
      .replace("#include <emissivemap_fragment>", `
        float flow = fbm(floor(vWorld.xz*4.0)*0.12 + vec2(uTime*0.05, uTime*0.16));
        vec3 molten = mix(vec3(0.5,0.05,0.004), vec3(2.6,0.85,0.16), smoothstep(0.32, 0.72, flow));
        float cool = smoothstep(uCrust.x, uCrust.y, distance(vWorld, cameraPosition));
        molten = mix(molten*vec3(0.16, 0.1, 0.06), molten, max(cool, uInk));
        totalEmissiveRadiance = molten*lava*uLava;
        float low = exp(-max(vWorld.y + 1.0, 0.0)*0.42);
        totalEmissiveRadiance += vec3(1.0,0.26,0.045)*vKind.y2*low*(1.0 - lava)*(0.4 + 0.6*(1.0 - topped))*(0.5 + 0.6*grain)*0.22*uLava;
        vec2 inside = step(vec2(0.0), vWall)*step(vWall, vec2(1.0));
        float word = vFly > 0.0 ? texture2D(uWord, clamp(vWall, 0.0, 1.0)).r*inside.x*inside.y : 0.0;
        totalEmissiveRadiance *= 1.0 - vFly;
        totalEmissiveRadiance += vec3(1.02,1.04,1.05)*mix(vGlow.y, word, vFly)*uInk*topped*(0.8 + 0.2*grain)*mix(seam, 1.0, vFly);
        totalEmissiveRadiance += base*vec3(1.0,1.02,1.04)*vGlow.z*uInk*smoothstep(0.6, 1.0, vUp)*(1.0 - vFly)*3.4;
        totalEmissiveRadiance += base*vec3(0.8,0.92,1.1)*vGlow.w*uOpen*3.2;
        diffuseColor.rgb *= 1.0 - 0.8*vFly;`);
    sh.vertexShader = sh.vertexShader.replace("attribute vec4 aKind;", "attribute vec4 aKind; attribute vec4 aGlow;").replace("varying vec4 vKind;", "varying vec4 vKind; varying vec4 vGlow;").replace("vKind = aKind;", "vKind = aKind; vGlow = aGlow;");
    sh.fragmentShader = sh.fragmentShader.replace("varying vec4 vKind;", "varying vec4 vKind; varying vec4 vGlow;").replace("vKind.y2", "vGlow.x");
  };
  const blocks = new THREE.InstancedMesh(geometry, blockMaterial, count);
  const m4 = new THREE.Matrix4(), glow = new Float32Array(count * 4);
  cells.forEach((c, i) => {
    const h = c.top + DEEP - (hash(c.x, c.z) * 5 | 0);
    m4.makeScale(1, h, 1).setPosition(c.x, c.top - h / 2, c.z);
    blocks.setMatrixAt(i, m4);
    data.from.set([0, 0, 0, -999], i * 4);
    data.kind.set([band(Math.hypot(c.x * 0.6, c.z), 4, 60) * 0.85 + hash(c.x, c.z) * 0.15, 0, c.shade, c.lava ? 1 : 0], i * 4);
    glow.set([c.glow, c.ink ? 1 : 0, c.ink ? 0 : Math.min(c.spill, 1), c.wash], i * 4);
    c.i = i;
  });
  geometry.setAttribute("aFrom", new THREE.InstancedBufferAttribute(data.from, 4));
  geometry.setAttribute("aKind", new THREE.InstancedBufferAttribute(data.kind, 4));
  geometry.setAttribute("aGlow", new THREE.InstancedBufferAttribute(glow, 4));
  // the lit tiles of TAKE are the ones that land as the lit blocks of SKELL, so the light travels and nothing is swapped
  function match() {
    const image = own.uWord.value.image, box = own.uWordBox.value, c = document.createElement("canvas"), w = (c.width = 256), h = (c.height = Math.round(256 * image.height / image.width));
    const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(image, 0, 0, w, h);
    const px = x.getImageData(0, 0, w, h).data;
    for (const t of tiles) {
      const u = (t.th * R - box.z) / box.x + 0.5, v = (t.y - box.w) / box.y + 0.5;
      t.lit = u > 0 && u < 1 && v > 0 && v < 1 && px[(Math.floor((1 - v) * h) * w + Math.floor(u * w)) * 4] > 60;
    }
    const across = (a, b) => a.x - b.x || a.z - b.z, along = (a, b) => a.th - b.th || b.y - a.y;
    const lit = tiles.filter((t) => t.lit).sort(along), ink = landing.filter((l) => l.ink).sort(across), rest = landing.filter((l) => !l.ink).sort(across), used = new Set();
    const pairs = ink.map((l, i) => { const t = lit[Math.floor(i * lit.length / ink.length)]; used.add(t); return [l, t]; });
    const others = tiles.filter((t) => !used.has(t)).sort(along);
    rest.forEach((l, i) => pairs.push([l, others[Math.floor(i * others.length / rest.length)]]));
    for (const [l, t] of pairs) {
      data.from.set([Math.sin(t.th) * R * SCALE + FROM.x, t.y * SCALE + FROM.y, -Math.cos(t.th) * R * SCALE + FROM.z, t.th], l.i * 4);
      data.kind[l.i * 4] = clamp((Math.abs(t.th) * R * 0.45 + t.y + 2.15) / 9) * 0.86 + hash(t.th * 91, t.y) * 0.14;
      data.kind[l.i * 4 + 1] = t.y;
    }
    geometry.attributes.aFrom.needsUpdate = geometry.attributes.aKind.needsUpdate = true;
  }
  blocks.castShadow = blocks.receiveShadow = true;
  blocks.frustumCulled = false;
  scene.add(blocks);

  const sun = new THREE.DirectionalLight(0xff7630, 6);
  sun.position.copy(SUN).multiplyScalar(80).add(V3(0, 0, -15));
  sun.target.position.set(0, 0, -15);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(lite ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 26, bottom: -26, near: 10, far: 170 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.06;
  sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true;
  const fill = new THREE.HemisphereLight(0x5d6b86, 0x120805, 0.9);
  const back = new THREE.DirectionalLight(0x9fb4d8, 0.55);
  back.position.set(12, 30, 40);
  scene.add(sun, sun.target, fill, back);

  const env = new THREE.Scene();
  lightCard(env, 60, 1.6, [0, 1, -30], 2.6, [1, 0.36, 0.1]);
  [[0, 6.2, 13, 0.7], [0, -6.2, 13, 1.4], [-6.2, 0, 0.7, 13], [6.2, 0, 0.7, 13]].forEach(([x, y, w, h]) => lightCard(env, w, h, [x, 9 + y, -28], 16, [1, 0.46, 0.16]));
  lightCard(env, 40, 0.8, [0, 26, 6], 2.4, [0.75, 0.85, 1]);
  lightCard(env, 1.2, 30, [24, 4, 10], 1.8, [0.75, 0.85, 1]);
  lightCard(env, 3, 26, [-15, 6, 22], 3.6, [0.86, 0.93, 1]);
  lightCard(env, 22, 1.4, [6, 20, 18], 5, [0.86, 0.93, 1]);
  lightCard(env, 60, 60, [0, -20, 0], 0.05, [1, 0.3, 0.08]);
  const envMap = bakeEnv(renderer, env);

  const emblem = new THREE.Group();
  const outline = document.getElementById("skellPath");
  if (outline) {
    const paths = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${outline.getAttribute("d")}"/></svg>`).paths;
    const shapes = SVGLoader.createShapes(paths[0]);
    const g = new THREE.ExtrudeGeometry(shapes, { depth: 10, bevelEnabled: true, bevelThickness: 13, bevelSize: 9, bevelOffset: -7, bevelSegments: 10, curveSegments: 10 });
    g.center(); g.computeBoundingBox();
    const s = 11 / (g.boundingBox.max.y - g.boundingBox.min.y);
    g.scale(s, -s, s);
    const index = g.index;
    if (index) for (let i = 0; i < index.count; i += 3) { const a = index.getX(i); index.setX(i, index.getX(i + 2)); index.setX(i + 2, a); }
    else { const p = g.attributes.position; for (let i = 0; i < p.count; i += 3) for (let k = 0; k < 3; k++) { const a = p.array[i * 3 + k]; p.array[i * 3 + k] = p.array[(i + 2) * 3 + k]; p.array[(i + 2) * 3 + k] = a; } }
    g.computeVertexNormals();
    const body = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.12, envMap, envMapIntensity: 1.5 }));
    emblem.add(body);
  }
  emblem.position.set(0, 17.4, -52);
  scene.add(emblem);

  const W = 10.4, H = 5.85;
  const plate = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.35, metalness: 0.6, envMap, envMapIntensity: 0.7 });
  // every capture is a wall of tiles like the one that says TAKE, it turns over piece by piece when you get close
  const leaves = (() => {
    const nx = 16, ny = 9, w = W / nx, h = H / ny, pos = [], uv = [], nor = [], cell = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const cx = (i + 0.5) * w - W / 2, cy = (j + 0.5) * h - H / 2;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        const x = cx + a * w / 2, y = cy + b * h / 2;
        pos.push(x, y, 0); uv.push(x / W + 0.5, y / H + 0.5); nor.push(0, 0, 1); cell.push(cx, cy, hash(i + 3, j + 5));
      }
    }
    const g = new THREE.BufferGeometry();
    [["position", pos, 3], ["uv", uv, 2], ["normal", nor, 3], ["aCell", cell, 3]].forEach(([name, list, n]) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, n)));
    return g;
  })();
  function leafMaterial() {
    const m = screenMaterial({ rim: 0.05, blank });
    m.side = THREE.DoubleSide; m.uniforms.uOpen = { value: 0 };
    m.vertexShader = m.vertexShader.replace("void main(){", "attribute vec3 aCell; uniform float uOpen; varying float vOpen;\n      void main(){")
      .replace("vec3 q = position, n = normal;", `vec3 q = position - vec3(aCell.xy, 0.0), n = normal;
        float o = clamp(uOpen*2.1 - (aCell.x/${W.toFixed(1)} + 0.5)*0.55 - (aCell.y/${H.toFixed(2)} + 0.5)*0.4 - aCell.z*0.15, 0.0, 1.0); o = o*o*(3.0 - 2.0*o); vOpen = o;
        float turn = (1.0 - o)*3.14159, c = cos(turn), z = sin(turn);
        q.xy *= mix(0.93, 1.0, smoothstep(0.7, 1.0, o));
        q = vec3(q.x, q.y*c - q.z*z, q.y*z + q.z*c) + vec3(aCell.xy, z*0.75); n = vec3(0.0, -z, c);`);
    m.fragmentShader = m.fragmentShader.replace("void main(){", "varying float vOpen;\n      void main(){").replace("gl_FragColor = vec4(", "if (!gl_FrontFacing) { gl_FragColor = vec4(vec3(0.012, 0.0125, 0.014)*(0.6 + 2.0*fres), 1.0); return; }\n        gl_FragColor = vec4(");
    return m;
  }
  const captures = [];
  function setCaptures(list) {
    captures.splice(0).forEach((c) => { c.group.removeFromParent(); c.face.material.dispose(); });
    const last = list.length - 1;
    list.forEach((item, i) => {
      const spot = SPOTS[i === last ? 2 : i % 2];
      const group = new THREE.Group();
      const face = new THREE.Mesh(leaves, leafMaterial());
      const u = face.material.uniforms;
      u.tMap.value = item.texture || blank; u.uTexAspect.value.setScalar(shape(item.texture)); u.uLift.value.setScalar(item.texture ? lift(item.texture) : 1);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.26), plate);
      frame.position.z = -0.15; frame.castShadow = true;
      group.add(face, frame);
      group.position.copy(spot.pos).add(V3(0, 0, i > 2 && i !== last ? -4 * i : 0));
      group.rotation.y = spot.ry; group.scale.setScalar(spot.s);
      face.userData.index = i;
      scene.add(group);
      captures.push({ group, face, at: i === last ? 0.6 : 0.28 + (i % 2) * 0.17 });
    });
    sun.shadow.needsUpdate = true;
    paint();
  }

  const door = SPOTS[2];
  const reach = () => Math.min(H / (2 * Math.tan(THREE.MathUtils.degToRad(21))), W / (2 * Math.tan(THREE.MathUtils.degToRad(21)) * camera.aspect));
  let path = null, narrow = false;
  function plot() {
    const d = reach() * 0.985, n = narrow;
    path = new Path([
      { p: 0, pos: V3(0, n ? 46 : 23.5, n ? 8 : 21.5), look: V3(0, 0, n ? -0.4 : 0.2), fov: 42, roll: n ? Math.PI / 2 : 0 },
      { p: 0.13, pos: V3(0, n ? 43 : 22, n ? 8 : 20.5), look: V3(0, 0, n ? -0.4 : -0.6), fov: 42, roll: n ? Math.PI / 2 : 0 },
      { p: 0.27, pos: V3(n ? 0 : -1.5, n ? 34 : 17.5, n ? 14 : 18), look: V3(0, 0, n ? -5 : -2.2), fov: 42, roll: n ? Math.PI / 5 : 0 },
      { p: 0.45, pos: V3(n ? -1 : -3.6, 5.4, n ? 6 : -3), look: V3(n ? 6.5 : 4.4, n ? 9.5 : 9, -24), fov: 42, curve: true },
      { p: 0.6, pos: V3(3.4, 5, n ? -8 : -15), look: V3(n ? -6 : -8.6, n ? 9 : 8, -36), fov: 42, curve: true },
      { p: 0.78, pos: V3(0, 4.4, n ? -10 : -21), look: V3(0, n ? 12 : 11, -48), fov: 42, curve: true },
      { p: 0.9, pos: V3(0, 6, -45 + d * 2), look: V3(0, 6.8, -45), fov: 42 },
      { p: 1, pos: V3(0, door.pos.y, -45 + d), look: V3(0, door.pos.y, -46), fov: 42 },
    ]);
  }
  const view = { pos: V3(), look: V3(), fov: 42, roll: 0 };

  const focus = { i: -1, b: 0, from: 0, to: 0, at: 0, y: 0, pos: V3(), look: V3(), pos0: V3(), look0: V3(), moved: 0 };
  const panel = document.getElementById("skellView");
  function paint() {
    const on = focus.i >= 0 && focus.to === 1;
    document.documentElement.classList.toggle("skell-focus", on);
    if (!panel) return;
    panel.setAttribute("aria-hidden", String(!on));
    panel.querySelector("[data-count]").textContent = on ? `${focus.i + 1} of ${captures.length}` : "";
  }
  function open(i) {
    const c = captures[i];
    if (!c || !window.takeScroll || window.takeScroll.name !== "skell") return;
    const now = performance.now() / 1000;
    const tan = Math.tan(THREE.MathUtils.degToRad(21)), d = c.group.scale.x * Math.max(H / (2 * tan * 0.78), W / (2 * tan * camera.aspect * 0.86));
    const n = V3(0, 0, 1).applyQuaternion(c.group.quaternion);
    if (focus.b < 0.02) { focus.pos0.copy(c.group.position).addScaledVector(n, d); focus.look0.copy(c.group.position); }
    else { focus.pos0.copy(focus.pos); focus.look0.copy(focus.look); }
    focus.target = { pos: c.group.position.clone().addScaledVector(n, d), look: c.group.position.clone() };
    focus.moved = now;
    if (focus.to !== 1) Object.assign(focus, { from: focus.b, to: 1, at: now });
    focus.i = i; focus.y = window.takeScroll.y;
    cue("open");
    paint();
  }
  function close() {
    if (focus.to === 0) return;
    Object.assign(focus, { from: focus.b, to: 0, at: performance.now() / 1000 });
    cue("close");
    paint();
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
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(x, y) {
    const p = window.takeScroll?.p || 0;
    if (p < 0.3 || p > 0.88) return -1;
    ray.setFromCamera(ndc.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera);
    const hit = ray.intersectObjects(captures.map((c) => c.face), false)[0];
    return hit ? hit.object.userData.index : -1;
  }
  function click(x, y) {
    const i = pick(x, y);
    if (focus.to === 1 && (i < 0 || i === focus.i)) close();
    else if (i >= 0) open(i);
  }

  let fell = false;
  function update(seg, p, t, dt, pointer) {
    const lead = Math.min(0, p), q = Math.max(0, p);
    const fall = clamp((lead + 0.72) / 0.72 * 0.7 + band(q, 0, 0.1) * 0.3);
    own.uK.value = lead < -0.72 ? 0 : fall;
    if (fall > 0.06 && fall < 0.5 && !fell) { fell = true; cue("fall"); } else if (fall <= 0.02) fell = false;
    own.uTime.value = calm ? 0 : t;
    own.uLava.value = ease(band(own.uK.value, 0.55, 1));
    sky.material.uniforms.uDay.value = ease(band(own.uK.value, 0.2, 0.8));
    const day = sky.material.uniforms.uDay.value, above = 1 - ease(band(q, 0.24, 0.4));
    own.uInk.value = above; own.uOpen.value = ease(band(q, 0.34, 0.5));
    sun.intensity = 6 * day; fill.intensity = mix(0.9, 2.2, above) * day; back.intensity = mix(1.1, 2.4, above) * mix(0.35, 1, day);
    sun.shadow.intensity = band(own.uK.value, 0.85, 1);

    const v = path.at(q);
    view.pos.copy(v.pos); view.look.copy(v.look); view.fov = v.fov; view.roll = v.roll;
    if (lead < 0) {
      const h = hall.viewAt(0.56 + (lead + 1) * 0.44), k = ease2(band(lead, -0.72, 0));
      view.pos.lerpVectors(V3(h.pos.x, h.pos.y, h.pos.z).multiplyScalar(SCALE).add(FROM), v.pos, k);
      const far = V3(h.look.x, h.look.y, h.look.z).multiplyScalar(SCALE).add(FROM);
      view.look.lerpVectors(far, v.look, k);
      view.fov = mix(h.fov, v.fov, k); view.roll = v.roll * k;
    }
    const now = performance.now() / 1000;
    focus.b = mix(focus.from, focus.to, ease2(clamp((now - focus.at) / (calm ? 0.01 : 1.1))));
    if (focus.b > 0.0005 && focus.target) {
      const m = ease2(clamp((now - focus.moved) / 0.9));
      focus.pos.lerpVectors(focus.pos0, focus.target.pos, m); focus.look.lerpVectors(focus.look0, focus.target.look, m);
      view.pos.lerp(focus.pos, focus.b); view.look.lerp(focus.look, focus.b); view.fov = mix(view.fov, 42, focus.b);
      if (focus.to === 1 && Math.abs((window.takeScroll?.y || 0) - focus.y) > innerHeight * 0.12) close();
    } else if (focus.to === 0) focus.i = -1;
    const side = ease(band(q, 0.26, 0.4)) * (1 - ease(band(q, 0.76, 0.92))) * (1 - focus.b);
    aim(camera, view, pointer, 0.7 * (1 - band(q, 0.8, 0.95)) * (1 - focus.b * 0.7) * band(lead, -0.6, 0), narrow ? 0 : side * 0.15, narrow ? side * 0.16 : 0);

    const near = band(q, 0.3, 0.42);
    captures.forEach((c, i) => {
      const u = c.face.material.uniforms;
      u.uGain.value = near * mix(1, i === focus.i ? 1.05 : 0.35, focus.b) * 1.02;
      u.uOpen.value = Math.max(band(q, c.at, c.at + 0.16), i === focus.i ? focus.b : 0);
      c.group.visible = q > 0.02;
    });
    emblem.visible = q > 0.3;
    emblem.rotation.y = calm ? -0.25 : -0.25 + Math.sin(t * 0.3) * 0.22 + pointer.x * 0.2;
    emblem.position.y = 17.4 + (1 - ease(band(q, 0.4, 0.62))) * 3 + (calm ? 0 : Math.sin(t * 0.6) * 0.12);
    post.k = mix(0.05, 0, band(q, 0.75, 0.95)) * (1 - focus.b);
    post.ca = 0.6 * (1 - band(q, 0.8, 0.95)); post.vig = 1 - band(q, 0.88, 1); post.bloom = mix(0.34, 0.12, band(q, 0.85, 1));
  }
  function resize(w, h) {
    narrow = w / h < 0.9;
    match();
    own.uCrust.value.set(narrow ? 22 : 10, narrow ? 58 : 38);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    plot();
  }
  return { scene, camera, post, update, resize, setCaptures, click, hover: (x, y) => pick(x, y) >= 0, ready: true };
}
