import * as THREE from "./vendor/three-r170.js?v=19";
import { asset, band, canvasTexture, clamp, cue, ease, ease2, mix, mono, tall } from "./kit.js?v=19";

// the way in, as parts of the last section of the page. the camera and the inside of the screen read the same marks
export const AT = {
  lift: [0.04, 0.135], face: [0.1, 0.175], words: [0.125, 0.19], field: [0.165, 0.205], type: [0.215, 0.38], send: [0.4, 0.47], open: [0.462, 0.595], cross: 0.6,
  desk: 0.68, command: [0.7, 0.765], fly: [0.785, 0.945],
};
// in screen heights, from the middle of the glass
const MOST = 12, FACE = { y: 0.19, r: 0.148 }, WORDS = { w: 1.25, h: 0.3125, y: -0.13 }, LINE = { y: -0.325, half: 0.235, step: 0.0385 };

// how far each point is from the edge of the emblem, negative inside. with this the hole keeps its shape at any size
function markField() {
  const n = 288, reach = 1.25, c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
  c.width = c.height = n;
  g.translate(n / 2, n / 2); g.scale(n / (reach * 200), n / (reach * 200));
  g.fill(new Path2D(document.getElementById("markPath").getAttribute("d")), "evenodd");
  const ink = g.getImageData(0, 0, n, n).data;
  c.width = c.height = 0;
  // the soft pixels of the border say where between two pixels the edge really is, without them the cut looks made by hand
  const to = (inside) => {
    const grid = new Float64Array(n * n), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let i = 0; i < n * n; i++) { const a = inside ? 1 - ink[i * 4 + 3] / 255 : ink[i * 4 + 3] / 255; grid[i] = a >= 1 ? 1e9 : a <= 0 ? 0 : Math.max(0, a - 0.5) ** 2; }
    for (const [step, line] of [[n, 1], [1, n]]) for (let k = 0; k < n; k++) {
      const at = (i) => k * line + i * step;
      for (let i = 0; i < n; i++) f[i] = grid[at(i)];
      let top = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
      for (let i = 1; i < n; i++) {
        let s;
        do { const j = v[top]; s = (f[i] + i * i - f[j] - j * j) / (2 * (i - j)); } while (s <= z[top] && --top >= 0);
        top++; v[top] = i; z[top] = s; z[top + 1] = Infinity;
      }
      for (let i = 0, j = 0; i < n; i++) { while (z[j + 1] < i) j++; grid[at(i)] = (i - v[j]) ** 2 + f[v[j]]; }
    }
    return grid;
  };
  const out = to(true), in_ = to(false), data = new Uint16Array(n * n), unit = (reach * 2) / n, last = n - 1;
  const far_ = Float32Array.from(out, (d, i) => (Math.sqrt(d) - Math.sqrt(in_[i])) * unit), at = (x, y) => far_[Math.min(last, Math.max(0, y)) * n + Math.min(last, Math.max(0, x))];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let sum = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) sum += at(x + i, y + j) * (3 - Math.abs(i)) * (3 - Math.abs(j));
    data[(last - y) * n + x] = THREE.DataUtils.toHalfFloat(sum / 81);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export function createLock({ aspect, frame, lights, blank, press }) {
  const zone = window.takeProfile?.timezone;
  const say = (options) => { try { return new Intl.DateTimeFormat("en-GB", { timeZone: zone, ...options }).format(new Date()); } catch { return ""; } };
  const time = () => say({ hour: "2-digit", minute: "2-digit" });
  const W = 1600, H = Math.round(W / aspect);
  let shown = "";
  const wall = canvasTexture(W, H, (g) => {
    shown = time();
    g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = "lighter"; g.textBaseline = "alphabetic"; g.textAlign = "center";
    g.fillStyle = "#f00";
    g.font = tall(H * 0.62, 800); g.save(); g.translate(W / 2, H * 0.515); g.scale(1.14, 1); g.fillText(shown, 0, 0); g.restore();
    g.fillStyle = "#0f0"; g.textAlign = "left"; g.font = mono(23, 400);
    g.fillText(`${say({ weekday: "long" })} ${say({ day: "numeric", month: "long" })}`.toLowerCase(), 54, H - 50);
    g.textAlign = "right"; g.fillText("take@room", W - 54, H - 50);
  }, THREE.NoColorSpace);
  setInterval(() => { if (time() !== shown) wall.userData.redraw(); }, 5000);
  const words = canvasTexture(1024, 256, (g, c, name = "", handle = "") => {
    g.fillStyle = "#000"; g.fillRect(0, 0, 1024, 256);
    g.globalCompositeOperation = "lighter"; g.textBaseline = "alphabetic"; g.textAlign = "center";
    g.fillStyle = "#f00"; g.font = tall(118, 800); g.fillText(name, 512, 112);
    g.fillStyle = "#0f0"; g.font = mono(25, 400); g.fillText(handle, 512, 166);
    g.fillStyle = "#00f"; g.textAlign = "left"; g.font = mono(23, 400); g.fillText("password", 0, 232);
  }, THREE.NoColorSpace);
  const portrait = canvasTexture(512, 512, (g, c, picture) => {
    g.fillStyle = "#101113"; g.fillRect(0, 0, 512, 512);
    if (picture) return g.drawImage(picture, 0, 0, 512, 512);
    g.translate(256, 256); g.scale(1.7, 1.7); g.fillStyle = "#e9e6df"; g.fill(new Path2D(document.getElementById("markPath").getAttribute("d")), "evenodd");
  });
  const shape = { value: blank };
  new THREE.TextureLoader().load(asset("triptych/shape.webp"), (t) => { t.colorSpace = THREE.NoColorSpace; shape.value = t; });

  const u = {
    tKey: lights[0], tRim: lights[1], tCar: lights[2], tShape: shape, tWall: { value: wall }, tWords: { value: words }, tFace: { value: portrait }, tMark: { value: markField() }, tPortal: { value: null },
    uLit: { value: new THREE.Vector3() }, uFrame: { value: new THREE.Vector2(...frame) }, uRes: { value: new THREE.Vector2(1, 1) }, uMix: { value: 0 },
    uLift: { value: 0 }, uFace: { value: 0 }, uWords: { value: 0 }, uField: { value: 0 }, uSend: { value: 0 }, uOpen: { value: 0 }, uCaret: { value: 0 }, uDot: { value: new Array(MOST).fill(0) }, uTime: { value: 0 }, uFlash: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: `
      varying vec2 vUv; varying vec3 vRay;
      void main(){ vUv = uv; vRay = position - (inverse(modelMatrix)*vec4(cameraPosition, 1.0)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tKey, tRim, tCar, tShape, tWall, tWords, tFace, tMark, tPortal; uniform vec3 uLit; uniform vec2 uFrame, uRes;
      uniform float uMix, uLift, uFace, uWords, uField, uSend, uOpen, uCaret, uTime, uFlash, uDot[${MOST}]; varying vec2 vUv; varying vec3 vRay;
      const float ASPECT = ${aspect.toFixed(4)}; const vec2 FACE = vec2(0.0, ${FACE.y.toFixed(3)}), WORDS = vec2(${WORDS.w.toFixed(4)}, ${WORDS.h.toFixed(4)}); const float HALF = ${LINE.half.toFixed(4)}, STEP = ${LINE.step.toFixed(4)}, LINE = ${LINE.y.toFixed(4)}, FIRST = ${(-LINE.half + 0.014).toFixed(4)}, TYPED = ${(LINE.y + 0.034).toFixed(4)};
      vec2 slope;
      vec3 photo(vec2 s, float blur){
        vec2 uv = vec2(uFrame.x + clamp(s.x/ASPECT + 0.5, 0.004, 0.996)*uFrame.y, clamp(s.y + 0.5, 0.004, 0.996));
        return (textureLod(tKey, uv, blur).rgb*2.0*uLit.x + textureLod(tRim, uv, blur).rgb*4.0*uLit.y + textureLod(tCar, uv, blur).rgb*6.0*uLit.z)*0.9;
      }
      float field(vec2 q){ vec2 c = clamp(q, -1.2, 1.2); float far_ = length(q); return mix(texture2D(tMark, c/2.5 + 0.5).r, far_ - 0.72, smoothstep(0.9, 1.2, far_)); }
      // the screen before anyone gets in: the hour stands behind the car, the rest floats close to the glass
      vec3 screen(vec2 s){
        vec2 deep = s + slope*0.1, back = s + slope*0.15; vec3 col;
        float soft = smoothstep(0.0, 1.0, uLift), px = fwidth(s.y)*0.75;
        if (soft > 0.001) {
          float r = soft*0.034; col = photo(deep, soft*4.4)*0.16;
          for (int i = 0; i < 10; i++) { float a = float(i)*2.399963, k = sqrt((float(i) + 0.5)/10.0); col += photo(deep + vec2(cos(a), sin(a))*k*r, soft*4.2)*0.084; }
        } else col = photo(deep, max(log2(max(fwidth(deep.y)*920.0, 1.0)), 0.0));
        col *= 1.0 - 0.72*soft;
        vec2 at = vec2(back.x/ASPECT + 0.5, back.y + 0.5 - uLift*uLift*0.95);
        if (uLift < 1.0 && at.y > 0.0) {
          float hour = texture2D(tWall, at).r*(1.0 - texture2D(tShape, vec2(deep.x/ASPECT, deep.y) + 0.5).r)*(1.0 - soft);
          col = mix(col, vec3(1.0, 0.985, 0.955)*(uLit.x*mix(0.42, 1.2, smoothstep(-0.16, 0.34, s.y)) + uLit.y*0.05), hour);
          col += vec3(0.62)*texture2D(tWall, vec2(s.x/ASPECT, s.y + uLift*0.12) + 0.5).g*uLit.x*(1.0 - smoothstep(0.0, 0.5, uLift));
        }
        if (uFace <= 0.0) return col;

        vec2 d = s - FACE; float r = ${FACE.r.toFixed(3)}*mix(0.72, 1.0, uFace), len = length(d), turn = atan(d.x, d.y)/6.28318 + 0.5;
        float gone = 1.0 - smoothstep(0.0, 0.1, uOpen), told = 1.0 - smoothstep(0.35, 0.75, uSend);
        vec3 who = pow(texture2D(tFace, d/(r*2.0) + 0.5).rgb, vec3(mix(2.6, 1.0, uFace)))*uFace*0.92 + vec3(1.0, 0.97, 0.92)*uFlash*1.6;
        col = mix(col, who, smoothstep(px, -px, len - r)*smoothstep(0.0, 0.25, uFace)*gone);
        // the ring draws itself around the picture and is what spins while the password is checked
        float ring = smoothstep(px*1.3, 0.0, abs(len - r - 0.017) - 0.0012)*step(turn, uFace*1.02);
        float metal = 0.22 + 0.95*pow(0.5 + 0.5*sin(turn*12.566 + slope.x*3.0 + 0.9), 3.0), busy = smoothstep(0.02, 0.2, uSend)*(1.0 - smoothstep(0.9, 1.0, uSend));
        col += ring*gone*(metal*0.75 + busy*2.2*pow(0.5 + 0.5*cos((turn - uSend*2.0 - uTime*0.35)*6.28318), 10.0));

        vec2 w = vec2(s.x, s.y - (${WORDS.y.toFixed(4)}))/WORDS + 0.5;
        if (w.y > 0.2 && w.y < 1.0 && w.x > 0.0 && w.x < 1.0) {
          vec3 t = texture2D(tWords, w).rgb; float own = smoothstep(0.0, 0.6, uWords - abs(s.x)*0.9);
          col += (vec3(0.98, 0.97, 0.94)*t.r + vec3(0.5)*t.g)*own*told;
        }
        vec2 f = vec2(s.x, s.y - LINE); float sweep = smoothstep(0.0, 0.42, uSend);
        float line = smoothstep(px, 0.0, abs(f.y) - 0.0008)*smoothstep(px, -px, abs(f.x) - HALF*uField);
        col += line*mix(0.34, 1.5, exp(-pow((f.x + HALF - sweep*2.4*HALF)*16.0, 2.0))*step(0.001, uSend))*told*uField;
        // everything typed folds into one point, and that point is the key
        float fold = smoothstep(0.12, 0.55, uSend), rise = smoothstep(0.5, 1.0, uSend), any_ = 0.0;
        for (int i = 0; i < ${MOST}; i++) {
          float k = uDot[i]; if (k <= 0.0) continue; any_ = max(any_, k);
          vec2 p = vec2(mix(FIRST + float(i)*STEP, 0.0, fold), mix(TYPED, FACE.y, rise*rise));
          col += vec3(1.0, 0.985, 0.95)*smoothstep(px, -px, length(s - p) - 0.0098*k*mix(1.0, 0.8, fold))*(1.0 - step(0.999, uSend))*mix(1.0, 0.5, fold);
        }
        vec2 ask = vec2(s.x - FIRST, s.y - TYPED + 0.0085)/WORDS; ask.y += 0.094;
        if (ask.y > 0.0 && ask.y < 0.18 && ask.x > 0.0 && ask.x < 0.3) col += vec3(0.4)*texture2D(tWords, ask).b*uField*(1.0 - smoothstep(0.0, 0.4, any_))*told;
        float caret = smoothstep(px, 0.0, abs(s.x - FIRST - uCaret*STEP + 0.014) - 0.0012)*smoothstep(px, -px, abs(s.y - TYPED) - 0.02);
        col += vec3(1.0, 0.3, 0.08)*1.5*caret*uField*step(uSend, 0.02)*(0.12 + 0.88*step(0.0, sin(uTime*5.6)));
        return col;
      }
      void main(){
        if (uMix > 0.5) { gl_FragColor = vec4(texture2D(tPortal, gl_FragCoord.xy/uRes).rgb, 1.0); return; }
        slope = vRay.xy/max(-vRay.z, 0.02);
        vec2 s = (vUv - 0.5)*vec2(ASPECT, 1.0); vec3 col;
        if (uOpen <= 0.0) col = screen(s);
        else {
          // the emblem is cut out of the glass, with a thickness, and behind it there is a room and not a picture
          float size = 0.05 + 4.6*pow(uOpen, 2.7), fat = 1.6*pow(smoothstep(0.6, 1.0, uOpen), 2.0); vec2 mid = FACE*(1.0 - smoothstep(0.05, 0.7, uOpen));
          float d = field((s - mid)/size)*size - fat, e = 0.003 + 0.012*size, px = fwidth(s.y);
          vec2 n = normalize(vec2(field((s - mid + vec2(e, 0.0))/size) - field((s - mid - vec2(e, 0.0))/size), field((s - mid + vec2(0.0, e))/size) - field((s - mid - vec2(0.0, e))/size)) + 1e-5);
          // chrome again, the same bands the letters have: which way the cut faces says what it reflects
          float faces = dot(n, normalize(vec2(-0.42, 0.9))), edge = 0.1 + 1.1*pow(0.5 + 0.5*sin(faces*4.2 + 0.7), 3.0), lit = smoothstep(0.0, 0.08, uOpen)*(1.0 - smoothstep(0.8, 1.0, uOpen));
          if (d < 0.0) {
            const float DEEP = 0.24; float t = 1.0, a = 0.0;
            for (int i = 1; i <= 7; i++) { float k = float(i)/7.0; if (field((s + slope*DEEP*k - mid)/size)*size - fat > 0.0) { t = k; break; } a = k; }
            bool wall = a < 0.999;
            if (wall) for (int i = 0; i < 5; i++) { float k = (a + t)*0.5; if (field((s + slope*DEEP*k - mid)/size)*size - fat > 0.0) t = k; else a = k; }
            col = wall ? vec3(0.97, 0.985, 1.0)*edge*mix(1.0, 0.1, sqrt(t)) : texture2D(tPortal, gl_FragCoord.xy/uRes).rgb;
          } else {
            float near_ = exp(-d*9.0);
            col = screen(s + n*near_*0.04*lit)*(1.0 - 0.7*near_*lit) + vec3(1.0, 0.985, 0.95)*exp(-d*26.0)*0.16*lit;
          }
          col += vec3(1.0, 0.99, 0.97)*(0.25 + edge)*lit*smoothstep(px*1.5, 0.0, abs(d) - 0.0014);
        }
        float glass = pow(1.0 - clamp(-normalize(vRay).z, 0.0, 1.0), 4.0);
        gl_FragColor = vec4(col + vec3(0.0035, 0.0038, 0.0042) + vec3(0.05)*glass, 1.0);
      }`,
  });

  // a different password on each visit, with the pauses of someone who knows it by heart. only its length ever exists
  const count = 8 + Math.floor(Math.random() * 4), marks = [];
  for (let i = 0, at = 0; i < count; i++) { at += 0.55 + Math.random() * (i % 4 === 3 ? 1.5 : 0.7); marks.push(at); }
  const total = marks.at(-1) + 0.6, dots = new Array(MOST).fill(0);
  let typed = 0, wait = 0, before = -1;

  function update(q, t, dt, still) {
    const forward = before >= 0 && q > before && q - before < 0.06, passed = (at) => forward && before < at && q >= at;
    const k = ([a, b]) => band(q, a, b), far_ = Math.abs(q - before) > 0.06;
    u.uLift.value = ease(k(AT.lift)); u.uFace.value = ease(k(AT.face)); u.uWords.value = k(AT.words); u.uField.value = ease2(k(AT.field)); u.uTime.value = t;
    u.uSend.value = still ? 0 : k(AT.send); u.uOpen.value = still ? 0 : k(AT.open);
    u.uFlash.value = still ? 0 : band(q, AT.send[1] - 0.006, AT.send[1]) * (1 - band(q, AT.send[1], AT.send[1] + 0.02));

    // the scroll says how much is typed, but no hand types two letters at once
    const reach = k(AT.type) * total, want = marks.filter((at) => at <= reach).length;
    wait -= dt;
    if (far_ || still) typed = want;
    else if (typed !== want && wait <= 0) {
      typed += Math.sign(want - typed);
      wait = q > AT.type[1] || want < typed ? 0.025 : 0.06 + Math.random() * 0.05;
      if (want >= typed && forward) { cue("key"); press(false); }
    }
    dots.forEach((d, i) => {
      dots[i] = far_ || still ? Number(i < typed) : clamp(d + (i < typed ? dt * 9 : -dt * 12));
      u.uDot.value[i] = dots[i] * (1 + 0.5 * Math.sin(Math.PI * dots[i]));
    });
    u.uCaret.value = far_ ? typed : mix(u.uCaret.value, typed, Math.min(1, dt * 22));
    if (passed(AT.send[0])) { cue("key"); press(true); }
    if (passed(AT.send[1])) cue("latch");
    before = q;
  }
  return {
    material, uniforms: u, update,
    leave() { before = -1; update(0, 0, 0, true); before = -1; },
    setUser(name, handle) { words.userData.redraw(name, handle); },
    setPicture(picture) { portrait.userData.redraw(picture); },
  };
}
