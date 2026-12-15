import * as THREE from "https://esm.sh/three@0.170.0";
import { Reflector } from "https://esm.sh/three@0.170.0/examples/jsm/objects/Reflector.js";

/* =====================================================================
   The space inside the monitor.
   Its frame is the monitor glass: z = 0 is the glass, the viewer is on
   +z, the space is on -z, one screen unit = K metres in here. Seen from
   the room it is drawn through the glass (a portal), so the terminal on
   the screen and this space are the same thing at two distances.
   ===================================================================== */

export const K = 12;
export const GLASS = { w: 0.88, h: 0.4, cw: 1024, ch: 470 };
const FLOOR = -(GLASS.h * K) / 2;
const MONO = '"Geist Mono", ui-monospace, SFMono-Regular, monospace';
const BRAND = '"Michroma", "Geist", system-ui, sans-serif';
export const CMD = "cd ./links";
const TERM = { x: 44, header: 62, first: 112, step: 44, font: `500 30px ${MONO}` };
const promptBase = (n) => TERM.first + n * TERM.step + 10;

/* the monitor's own canvas: the room draws it, the space copies it line by line */
export function drawTerminal(g, c, links, hover = -1, typed = "") {
  g.fillStyle = "#07090b";
  g.fillRect(0, 0, c.width, c.height);
  g.font = TERM.font;
  g.textBaseline = "alphabetic";
  g.fillStyle = "#7d868e";
  g.fillText("take@room:~$ ls ./links", TERM.x, TERM.header);
  links.forEach((l, i) => {
    const y = TERM.first + i * TERM.step;
    if (i === hover) { g.fillStyle = "#f1f3f4"; g.fillRect(36, y - 30, 600, 40); g.fillStyle = "#050505"; } else g.fillStyle = "#e8ecee";
    g.fillText(`  ${l.label.padEnd(14, " ")} ↗`, TERM.x, y);
  });
  g.fillStyle = "#ff5a1f";
  g.fillText(`take@room:~$ ${typed}${typed.length < CMD.length ? "_" : ""}`, TERM.x, promptBase(links.length));
}
export function terminalLine(links, yPx) {
  const i = Math.round((yPx - (TERM.first - 10)) / TERM.step);
  return i >= 0 && i < links.length ? i : -1;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const sm = (t) => t * t * (3 - 2 * t);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

/* ------------------------------------------------------------------ materials */
const rowVert = /* glsl */ `
  uniform float uCurve, uR;
  varying vec2 vUv; varying vec3 vWorld;
  void main(){
    vUv = uv;
    vec4 w = modelMatrix*vec4(position, 1.0);
    // bend the row around the visitor, like a curved screen
    float x = w.x;
    w.z += uCurve*(uR - sqrt(max(uR*uR - x*x, 0.0)));
    vWorld = w.xyz;
    gl_Position = projectionMatrix*viewMatrix*w;
  }`;
const rowFrag = /* glsl */ `
  uniform sampler2D tMap; uniform float uOpacity, uBar, uFloor, uMirror; uniform vec3 uAccent;
  varying vec2 vUv; varying vec3 vWorld;
  void main(){
    vec3 m = texture2D(tMap, vUv).rgb;
    float a = max(max(m.r, m.g), m.b);
    vec3 text = (vec3(1.12)*m.r + vec3(0.42,0.44,0.47)*m.g + uAccent*m.b)/max(a, 0.001);
    float inBar = step(vUv.x, uBar)*step(0.045, vUv.y)*step(vUv.y, 0.985);
    vec3 col = mix(text, mix(vec3(1.05), vec3(0.012), a), inBar);
    float alpha = mix(a, 1.0, inBar);
    if (uMirror > 0.5) { float below = uFloor - vWorld.y; alpha *= 0.3*exp(-below*0.9); col *= 0.8; if (below < 0.0) discard; }
    gl_FragColor = vec4(col, alpha*uOpacity);
  }`;

function rowMaterial(tex, R) {
  return new THREE.ShaderMaterial({
    uniforms: { tMap: { value: tex }, uOpacity: { value: 0 }, uBar: { value: 0 }, uAccent: { value: new THREE.Color(0.6, 0.62, 0.66) }, uCurve: { value: 0 }, uR: { value: R }, uFloor: { value: FLOOR }, uMirror: { value: 0 } },
    vertexShader: rowVert, fragmentShader: rowFrag, transparent: true, depthWrite: false,
  });
}

const FloorShader = {
  name: "LinksFloor",
  uniforms: { color: { value: new THREE.Color(1, 1, 1) }, tDiffuse: { value: null }, textureMatrix: { value: null }, uCam: { value: new THREE.Vector3() }, uPool: { value: new THREE.Vector2(0, -56) }, uReflect: { value: 1 } },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWorld;
    void main(){ vUv = textureMatrix*vec4(position, 1.0); vWorld = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec3 uCam; uniform vec2 uPool; uniform float uReflect; varying vec4 vUv; varying vec3 vWorld;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec3 V = normalize(uCam - vWorld);
      float fres = 0.05 + 0.95*pow(1.0 - max(V.y, 0.0), 5.0);
      vec2 j = (vec2(h(floor(vWorld.xz*9.0)), h(floor(vWorld.xz*9.0) + 7.1)) - 0.5)*0.006;
      vec3 r = vec3(0.0);
      r += texture2DProj(tDiffuse, vUv + vec4(j*vUv.w, 0.0, 0.0)).rgb*0.36;
      r += texture2DProj(tDiffuse, vUv + vec4((j + vec2(0.006, 0.0))*vUv.w, 0.0, 0.0)).rgb*0.16;
      r += texture2DProj(tDiffuse, vUv + vec4((j - vec2(0.006, 0.0))*vUv.w, 0.0, 0.0)).rgb*0.16;
      r += texture2DProj(tDiffuse, vUv + vec4((j + vec2(0.0, 0.009))*vUv.w, 0.0, 0.0)).rgb*0.16;
      r += texture2DProj(tDiffuse, vUv + vec4((j - vec2(0.0, 0.009))*vUv.w, 0.0, 0.0)).rgb*0.16;
      float d = length(vWorld.xz - uCam.xz);
      // a soft pool of light on the black glass in front of the list
      float pool = exp(-dot(vWorld.xz - uPool, vWorld.xz - uPool)/90.0);
      vec3 col = vec3(0.0035) + vec3(0.016, 0.017, 0.019)*pool + r*(0.22 + 0.5*fres)*uReflect;
      col *= exp(-d*0.03);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

/* the far wall: a curved field of dark LED panels, the same language as the first room */
const wallFrag = /* glsl */ `
  uniform float uTime, uGlow, uHoverY, uHover, uCalm; varying vec2 vUv; varying vec3 vWorld;
  float h(vec2 p){ return fract(sin(dot(p, vec2(41.31, 289.17)))*15731.743); }
  void main(){
    vec2 g = vec2(vUv.x*64.0, vUv.y*22.0);
    vec2 c = floor(g/2.0)*2.0;
    float split = step(0.45, h(c));
    vec2 cell = mix(c, floor(g), split);
    vec2 size = mix(vec2(2.0), vec2(1.0), split);
    vec2 f = (g - cell)/size;
    float seam = smoothstep(0.0, 0.04, f.x)*smoothstep(1.0, 0.96, f.x)*smoothstep(0.0, 0.05, f.y)*smoothstep(1.0, 0.95, f.y);
    float r = h(cell + 3.7);
    float level = 0.0025 + 0.012*pow(r, 6.0);
    float lit = step(0.982, r)*(0.5 + 0.5*sin(uTime*(0.4 + r) + r*40.0))*(1.0 - uCalm*0.5);
    level += lit*0.05;
    float pulse = exp(-pow(fract(uTime*0.035 + h(vec2(cell.y, 1.0))*0.3) - vUv.x, 2.0)*900.0)*0.025*(1.0 - uCalm);
    level += pulse;
    level += uHover*0.05*exp(-pow((vWorld.y - uHoverY)/1.6, 2.0))*exp(-pow((vUv.x - 0.5)/0.12, 2.0));
    // the wall sinks into darkness at its foot, so no horizon line ever runs through the text
    level *= smoothstep(0.04, 0.3, vUv.y)*mix(1.0, 0.45, vUv.y);
    vec3 col = vec3(0.86, 0.9, 0.96)*level*seam;
    gl_FragColor = vec4(col*uGlow, 1.0);
  }`;

/* ------------------------------------------------------------------ the space */
export function createLinks({ lite, calm, renderer }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.3, 600);
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const ZL = -60;
  let R = 17;
  let rows = [];
  let typed = "";
  let narrow = false;
  let hover = -1;
  const groups = []; // one per line: header, links…, prompt
  let finalCam = { pos: new THREE.Vector3(0, 2.6, -7), look: new THREE.Vector3(0, 2.3, ZL), fov: 36 };

  // the terminal's black, behind the flat lines: it is the screen until the space opens
  const termBg = new THREE.Mesh(new THREE.PlaneGeometry(GLASS.w * K, GLASS.h * K), new THREE.MeshBasicMaterial({ color: new THREE.Color("#07090b").multiplyScalar(1.3), transparent: true, depthWrite: false }));
  termBg.position.z = -0.03;
  termBg.renderOrder = -1;
  scene.add(termBg);

  // floor: black glass, starting at the lower edge of the screen
  let floor;
  if (!lite) {
    floor = new Reflector(new THREE.PlaneGeometry(220, 220), { textureWidth: 512, textureHeight: 512, clipBias: 0.002, shader: FloorShader });
  } else {
    floor = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshBasicMaterial({ color: 0x050506 }));
  }
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, FLOOR, -100);
  scene.add(floor);

  // the far wall
  const wallMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGlow: { value: 1 }, uHoverY: { value: 0 }, uHover: { value: 0 }, uCalm: { value: calm ? 1 : 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vWorld; void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: wallFrag, side: THREE.DoubleSide,
  });
  const WR = 46, WH = 34;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(WR, WR, WH, 180, 1, true, Math.PI - 1.25, 2.5), wallMat);
  wall.position.set(0, FLOOR + WH / 2, ZL + 4);
  scene.add(wall);

  // pixels in the air: what is left of the glass after passing through it
  const N = lite ? 380 : 900;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const near = Math.random() < 0.35;
    pos[i * 3] = (Math.random() - 0.5) * (near ? 12 : 30);
    pos[i * 3 + 1] = FLOOR + 0.1 + Math.random() * (near ? 5.5 : 12);
    pos[i * 3 + 2] = near ? -0.4 - Math.random() * 10 : -4 - Math.random() * 58;
    seed[i] = Math.random();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  dustGeo.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
  const dustMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAmount: { value: 0 }, uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float seed; uniform float uTime, uPx; varying float vSeed;
      void main(){ vSeed = seed; vec4 mv = modelViewMatrix*vec4(position + vec3(0.0, sin(uTime*0.2 + seed*30.0)*0.06, 0.0), 1.0);
        gl_PointSize = clamp((0.035 + seed*0.05)*uPx/max(-mv.z, 0.01), 1.0, 24.0); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uAmount; varying float vSeed;
      void main(){ vec2 q = abs(gl_PointCoord - 0.5); if (max(q.x, q.y) > 0.42) discard;
        float tw = 0.55 + 0.45*sin(uTime*(0.6 + vSeed*1.4) + vSeed*60.0);
        vec3 c = mix(vec3(0.85, 0.9, 1.0), vec3(1.0, 0.42, 0.16), step(0.93, vSeed));
        gl_FragColor = vec4(c*(0.25 + vSeed*0.7)*tw*uAmount, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  // the glass itself, as the first layer of the space: stripes of red, green and blue that only resolve up close
  const glassLayer = new THREE.Mesh(new THREE.PlaneGeometry(GLASS.w * K, GLASS.h * K), new THREE.ShaderMaterial({
    uniforms: { uOn: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uOn; varying vec2 vUv;
      void main(){
        vec2 cell = vUv*vec2(360.0, 164.0);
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
  glassLayer.position.z = 0.001;
  glassLayer.renderOrder = 10;
  glassLayer.visible = !calm;
  scene.add(glassLayer);
  // and the faint glow of its backlight, which shows even where the screen is black
  const glowMat = glassLayer.material.clone();
  glowMat.fragmentShader = glowMat.fragmentShader.replace("gl_FragColor = vec4(mix(vec3(1.0), m*3.4 + 0.02, vis), 1.0);", "gl_FragColor = vec4(m*0.026*vis, 1.0);");
  glowMat.blending = THREE.AdditiveBlending;
  const glassGlow = new THREE.Mesh(glassLayer.geometry, glowMat);
  glassGlow.position.z = 0.0015;
  glassGlow.renderOrder = 11;
  scene.add(glassGlow);

  // the cursor at the end of the last line
  const cursor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.36, 0.12).multiplyScalar(2.2), transparent: true, depthWrite: false }));
  scene.add(cursor);

  /* ---------------- lines */
  // a flat copy of a terminal line (exactly what the monitor shows) and the full row it becomes
  const SLICE = { h: 44, base: 32 };
  function sliceTexture(draw) {
    const c = canvas(GLASS.cw, SLICE.h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.userData.draw = (...a) => { const g = c.getContext("2d"); g.clearRect(0, 0, c.width, c.height); g.font = TERM.font; g.textBaseline = "alphabetic"; draw(g, ...a); t.needsUpdate = true; };
    return t;
  }
  function maskTexture(w, h) {
    const c = canvas(w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    return { c, t };
  }
  const flatH = (SLICE.h / GLASS.ch) * GLASS.h * K;
  const flatW = GLASS.w * K;
  const flatY = (baseline) => (0.5 - (baseline - SLICE.base + SLICE.h / 2) / GLASS.ch) * GLASS.h * K;

  function makeLine(kind, index) {
    const group = new THREE.Group();
    const slice = sliceTexture((g) => {
      if (kind === "header") { g.fillStyle = "#7d868e"; g.fillText("take@room:~$ ls ./links", TERM.x, SLICE.base); }
      else if (kind === "prompt") { g.fillStyle = "#ff5a1f"; g.fillText(`take@room:~$ ${typed}${typed.length < CMD.length ? "_" : ""}`, TERM.x, SLICE.base); }
      else { g.fillStyle = "#e8ecee"; g.fillText(`  ${rows[index].label.padEnd(14, " ")} ↗`, TERM.x, SLICE.base); }
    });
    const flat = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: slice, transparent: true, depthWrite: false, color: new THREE.Color(1.3, 1.3, 1.3) }));
    const full = maskTexture(16, 16);
    const fullMat = rowMaterial(full.t, R);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 48, 1), fullMat);
    const mirrorMat = rowMaterial(full.t, R);
    mirrorMat.uniforms.uMirror.value = 1;
    const mirror = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 48, 1), mirrorMat);
    group.add(flat, mesh);
    scene.add(group, mirror);
    const line = { kind, index, group, flat, slice, mesh, mirror, full, bar: 0, flatPos: new THREE.Vector3(), finalPos: new THREE.Vector3(), size: new THREE.Vector2(1, 1), textEnd: 0 };
    return line;
  }

  // full rows are drawn as masks: red = primary, green = secondary, blue = live accent
  const ROW = { d: { W: 2400, H: 200, h: 1, small: 0.5 }, n: { W: 1400, H: 270, h: 1.3, small: 0.42 } };
  const rowSpec = () => (narrow ? ROW.n : ROW.d);
  const rowWidth = () => rowSpec().h * (rowSpec().W / rowSpec().H);
  function drawFull(line) {
    const { c, t } = line.full;
    const g = c.getContext("2d");
    const kind = line.kind;
    const spec = rowSpec();
    const W = spec.W;
    const Hh = kind === "row" ? spec.H : Math.round((W * spec.small) / rowWidth());
    if (c.width !== W || c.height !== Hh) { c.width = W; c.height = Hh; }
    g.clearRect(0, 0, W, Hh);
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, Hh);
    g.textBaseline = "alphabetic";
    const R0 = "#ff0000", G0 = "#00ff00", B0 = "#0000ff";
    if (kind === "header") {
      g.font = `400 ${narrow ? 38 : 34}px ${MONO}`;
      g.fillStyle = G0;
      g.fillText("take@room:~/links$ ls", 0, Hh * 0.62);
      const n = `${rows.length} entries`;
      g.textAlign = "right"; g.fillText(n, W, Hh * 0.62); g.textAlign = "left";
      line.textEnd = 0;
    } else if (kind === "prompt") {
      g.font = `400 ${narrow ? 38 : 34}px ${MONO}`;
      g.fillStyle = B0;
      const s = "take@room:~/links$ ";
      g.fillText(s, 0, Hh * 0.62);
      line.textEnd = g.measureText(s).width / W;
      line.mesh.material.uniforms.uAccent.value.setRGB(1.6, 0.58, 0.2);
      line.mirror.material.uniforms.uAccent.value.setRGB(1.6, 0.58, 0.2);
    } else {
      const r = rows[line.index];
      const num = String(line.index + 1).padStart(2, "0");
      if (!narrow) {
        g.fillStyle = G0; g.fillRect(0, Hh - 2, W, 2);
        g.font = `400 34px ${MONO}`; g.fillStyle = G0; g.fillText(num, 6, 122);
        g.font = `400 92px ${BRAND}`; g.fillStyle = R0;
        if ("letterSpacing" in g) g.letterSpacing = "4px";
        g.fillText(r.label.toUpperCase(), 150, 138);
        if ("letterSpacing" in g) g.letterSpacing = "0px";
        g.textAlign = "right";
        g.font = `500 46px ${MONO}`; g.fillStyle = G0;
        if (r.handle) g.fillText(r.handle, W - 150, r.detail ? 96 : 124);
        if (r.detail) { g.font = `400 38px ${MONO}`; g.fillStyle = B0; g.fillText(fit(g, r.detail, 1000), W - 150, 152); }
        g.font = `400 64px ${MONO}`; g.fillStyle = R0; g.fillText("↗", W - 12, 134);
        g.textAlign = "left";
      } else {
        g.fillStyle = G0; g.fillRect(0, Hh - 3, W, 3);
        g.font = `400 34px ${MONO}`; g.fillStyle = G0; g.fillText(num, 4, 62);
        g.font = `400 84px ${BRAND}`; g.fillStyle = R0;
        if ("letterSpacing" in g) g.letterSpacing = "3px";
        g.fillText(fit(g, r.label.toUpperCase(), W - 150), 0, 160);
        if ("letterSpacing" in g) g.letterSpacing = "0px";
        g.font = `500 36px ${MONO}`; g.fillStyle = G0;
        if (r.handle) g.fillText(fit(g, r.handle, W - 150), 0, 228);
        if (r.detail) { const hw = r.handle ? g.measureText(r.handle + "  ").width : 0; g.font = `400 32px ${MONO}`; g.fillStyle = B0; g.fillText(fit(g, (r.handle ? "· " : "") + r.detail, W - 150 - hw), hw, 228); }
        g.textAlign = "right"; g.font = `400 66px ${MONO}`; g.fillStyle = R0; g.fillText("↗", W - 6, 156); g.textAlign = "left";
      }
      const ac = r.accent || [0.62, 0.65, 0.7];
      line.mesh.material.uniforms.uAccent.value.setRGB(...ac);
      line.mirror.material.uniforms.uAccent.value.setRGB(...ac);
    }
    t.needsUpdate = true;
    line.aspect = W / Hh;
  }
  function fit(g, text, max) {
    if (g.measureText(text).width <= max) return text;
    let s = text;
    while (s.length > 1 && g.measureText(s + "…").width > max) s = s.slice(0, -1);
    return s + "…";
  }

  let lines = [];
  function build() {
    lines.forEach((l) => { scene.remove(l.group, l.mirror); l.slice.dispose(); l.full.t.dispose(); });
    lines = [makeLine("header", -1), ...rows.map((_, i) => makeLine("row", i)), makeLine("prompt", -1)];
    lines.forEach((l) => { l.slice.userData.draw(); drawFull(l); });
    layout(narrow, camera.aspect);
  }

  /* ---------------- final arrangement */
  function layout(isNarrow, aspect) {
    const changed = isNarrow !== narrow;
    narrow = isNarrow;
    if (changed) lines.forEach(drawFull);
    const spec = rowSpec();
    const heights = lines.map((l) => (l.kind === "row" ? spec.h : spec.small));
    const gap = narrow ? 0.34 : 0.3;
    const total = heights.reduce((a, b) => a + b, 0) + gap * 2;
    const rowW = rowWidth();
    const fov = narrow ? 56 : 36;
    const t = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const Df = Math.max(total / (2 * t * (narrow ? 0.68 : 0.74)), rowW / (2 * t * aspect * (narrow ? 0.88 : 0.64)));
    R = Df;
    const yTop = FLOOR + (narrow ? 1.2 : 0.95) + total;
    let y = yTop;
    lines.forEach((l, i) => {
      const hgt = heights[i];
      if (i === 1 || i === lines.length - 1) y -= gap;
      y -= hgt;
      const w = hgt * (l.aspect || 12);
      l.size.set(w, hgt);
      l.finalPos.set(0, y + hgt / 2, ZL);
      const base = l.kind === "header" ? TERM.header : l.kind === "prompt" ? promptBase(rows.length) : TERM.first + l.index * TERM.step;
      l.flatPos.set(0, flatY(base), -0.02);
      l.mesh.material.uniforms.uR.value = l.mirror.material.uniforms.uR.value = R;
    });
    const mid = (yTop + y) / 2;
    finalCam = { pos: new THREE.Vector3(0, mid + (narrow ? 0.5 : 0.7), ZL + Df), look: new THREE.Vector3(0, mid - 0.15, ZL), fov };
    wallMat.uniforms.uHoverY.value = mid;
    if (floor.material.uniforms && floor.material.uniforms.uPool) floor.material.uniforms.uPool.value.set(0, ZL + 4);
  }

  /* ---------------- per frame
     reveal: 0 the lines lie flat on the glass, 1 they stand in the space
     space:  0 the terminal's black hides the space, 1 it is open
     here:   0 seen from the room, 1 the visitor is inside */
  const tmp = new THREE.Vector3();
  function pose({ reveal, space, here, t, dt, pointer = { x: 0, y: 0 } }) {
    termBg.material.opacity = 1 - sm(clamp01(space));
    termBg.visible = termBg.material.opacity > 0.002;
    const n = lines.length;
    lines.forEach((l, i) => {
      const k = ease(clamp01((reveal * (1 + n * 0.06) - i * 0.06)));
      // flat: group scaled so the full row has the height of a terminal line
      const gFlat = flatH / l.size.y;
      const s = THREE.MathUtils.lerp(gFlat, 1, k);
      tmp.lerpVectors(l.flatPos, l.finalPos, k);
      // lines fall back in an arc, and stand at different depths until the visitor reaches them
      tmp.z -= Math.sin(k * Math.PI) * 6;
      tmp.y += Math.sin(k * Math.PI) * 0.6 * (i / n - 0.5);
      tmp.z += (i - (n - 1) / 2) * 2.6 * k * (1 - sm(clamp01(here * 1.1)));
      l.group.position.copy(tmp);
      l.group.scale.setScalar(s);
      l.flat.scale.set(flatW / gFlat, flatH / gFlat, 1);
      l.mesh.scale.set(l.size.x, l.size.y, 1);
      const fo = 1 - sm(clamp01((k - 0.03) / 0.12));
      l.flat.material.opacity = fo;
      l.flat.visible = fo > 0.002;
      const fu = sm(clamp01((k - 0.1) / 0.22));
      const u = l.mesh.material.uniforms;
      u.uOpacity.value = fu;
      u.uCurve.value = sm(k) * (calm ? 0 : 1);
      // hover: the selection bar of the terminal, at the size of the room
      const want = here > 0.98 && l.kind === "row" && l.index === hover ? 1 : 0;
      l.bar += (want - l.bar) * Math.min(1, dt * (want ? 9 : 12));
      if (calm) l.bar = want;
      u.uBar.value = l.bar < 0.002 ? 0 : l.bar * 1.002;
      // mirror on the black floor
      const m = l.mirror;
      m.position.set(l.group.position.x, 2 * FLOOR - l.group.position.y, l.group.position.z);
      m.scale.set(l.size.x * s, -l.size.y * s, 1);
      m.visible = lite && fu > 0.01;
      const mu = m.material.uniforms;
      mu.uOpacity.value = fu; mu.uBar.value = u.uBar.value; mu.uCurve.value = u.uCurve.value;
    });
    // the cursor blinks at the end of the prompt
    const pl = lines[lines.length - 1];
    if (pl) {
      const k = ease(clamp01(reveal * (1 + n * 0.06) - (n - 1) * 0.06));
      const s = pl.group.scale.x;
      const ch = pl.size.y * 0.5 * s;
      cursor.scale.set(ch * 0.55, ch, 1);
      const cx = pl.group.position.x - (pl.size.x * s) / 2 + pl.textEnd * pl.size.x * s + ch * 0.3;
      const bend = pl.mesh.material.uniforms.uCurve.value * (R - Math.sqrt(Math.max(R * R - cx * cx, 0)));
      cursor.position.set(cx, pl.group.position.y + ch * 0.04, pl.group.position.z + 0.01 + bend);
      const blink = calm ? 1 : (Math.sin(t * 6.2) > -0.2 ? 1 : 0);
      cursor.material.opacity = sm(clamp01((k - 0.4) / 0.4)) * blink;
      cursor.visible = cursor.material.opacity > 0;
    }
    glassLayer.visible = glassGlow.visible = !calm && here < 0.2;
    wallMat.uniforms.uTime.value = t;
    wallMat.uniforms.uGlow.value = sm(clamp01(space));
    wallMat.uniforms.uHover.value += ((hover >= 0 && here > 0.98 ? 1 : 0) - wallMat.uniforms.uHover.value) * Math.min(1, dt * 4);
    if (hover >= 0) { const hl = lines[hover + 1]; if (hl) wallMat.uniforms.uHoverY.value = hl.group.position.y; }
    dustMat.uniforms.uTime.value = t;
    dustMat.uniforms.uAmount.value = sm(clamp01(space)) * (0.22 + 0.78 * Math.sin(Math.PI * clamp01(here)));
    if (floor.material.uniforms && floor.material.uniforms.uCam) floor.material.uniforms.uCam.value.copy(camera.position);
  }

  function setRows(next) {
    const same = rows.length === next.length && rows.every((r, i) => r.label === next[i].label);
    rows = next.map((r) => ({ ...r }));
    if (!same || !lines.length) build();
    else lines.forEach((l) => { if (l.kind === "row") drawFull(l); });
  }
  function setTyped(s) {
    if (s === typed) return;
    typed = s;
    const pl = lines[lines.length - 1];
    if (pl) pl.slice.userData.draw();
  }
  function setHover(i) { hover = i; }
  // screen rectangles of the rows, for the real links laid over them
  const corner = new THREE.Vector3();
  function rects(w, h) {
    return lines.filter((l) => l.kind === "row").map((l) => {
      l.mesh.updateWorldMatrix(true, false);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [sx, sy] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0, 0.5], [0, -0.5]]) {
        corner.set(sx, sy, 0).applyMatrix4(l.mesh.matrixWorld);
        const xx = corner.x;
        corner.z += l.mesh.material.uniforms.uCurve.value * (R - Math.sqrt(Math.max(R * R - xx * xx, 0)));
        corner.project(camera);
        const px = (corner.x * 0.5 + 0.5) * w, py = (-corner.y * 0.5 + 0.5) * h;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    });
  }
  function resize(w, h, pr) {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    rt.setSize(Math.round(w * pr * (lite ? 0.6 : 1)), Math.round(h * pr * (lite ? 0.6 : 1)));
    dustMat.uniforms.uPx.value = h * pr * 0.9;
    if (floor.getRenderTarget) floor.getRenderTarget().setSize(Math.round(w * pr * 0.5), Math.round(h * pr * 0.5));
    layout(w / h < 0.9, w / h);
  }
  return { scene, camera, rt, pose, setRows, setTyped, setHover, rects, resize, get final() { return finalCam; }, get count() { return rows.length; } };
}
