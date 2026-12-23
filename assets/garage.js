import * as THREE from "./vendor/three-r170.js?v=28";
import { Path, V3, aim, band, bakeEnv, clamp, crossing, cue, decay, ease, ease2, follow, hump, lightCard, mirrorFloor, mix, note, NOISE, tune, view as frame, weld } from "./kit.js?v=28";
import { LENS, loadPorsche, PROFILE } from "./porsche.js?v=28";

const H = 3.6, PERIOD = 3.2, SIDE = 5.4;
const TALL = 10.8, HOLD = [0.66 * 8.2, 0.765 * 8.2 + TALL - 8.2];
const FIRST = 9, GAP = 5.6, FRAMES = 6, EXIT = 44, DOOR = [6.7, 6.3];
// el punto del recorrido donde se enciende cada arco, del fondo hacia aca
const ARCH = Array.from({ length: FRAMES }, (_, i) => 0.82 + 0.065 * (0.5 - Math.sin(Math.asin(1 - (2 * (0.5 + i * 0.18)) / 1.9) / 3)));

const LIGHTS = `
  uniform float uRun, uCross, uLong, uSide; uniform vec2 uStrip; uniform vec3 uRim;
  float tube(float d, float w, float b){ return smoothstep(w + b, max(w - b, 0.0), abs(d))*w/(w + b*0.75); }
  float ceiling_(vec2 q, float b){
    float len = smoothstep(2.7 + b, 2.7 - b, abs(q.x));
    float z = mod(q.y + uRun, ${PERIOD.toFixed(2)}) - ${(PERIOD / 2).toFixed(2)};
    float far = smoothstep(26.0, 9.0, abs(q.y));
    return uCross*tube(z, 0.055, b)*len*far + uLong*tube(abs(q.x) - 1.25, 0.16, b)*smoothstep(4.2 + b, 4.2 - b, abs(q.y)) + uStrip.y*tube(q.y - uStrip.x, 0.07, b)*len;
  }
  float wall_(vec2 q, float b){
    float z = mod(q.y + uRun, ${(PERIOD * 2).toFixed(2)}) - ${PERIOD.toFixed(2)};
    return uSide*tube(q.x - 1.75, 0.05, b)*smoothstep(2.1 + b, 2.1 - b, abs(z))*smoothstep(26.0, 9.0, abs(q.y));
  }
  float roomAt(vec3 p, vec3 r, float rough){
    float up = min((${H.toFixed(2)} - p.y)/max(r.y, 0.02), 40.0), out_ = min((sign(r.x)*${SIDE.toFixed(2)} - p.x)/(abs(r.x) < 0.02 ? 0.02*sign(r.x) : r.x), 40.0);
    vec2 c = (p + r*up).xz, w = (p + r*out_).yz;
    float bc = 0.01 + rough*up*0.55 + min(length(fwidth(c)), 1.5)*0.55, bw = 0.01 + rough*out_*0.55 + min(length(fwidth(w)), 1.5)*0.55;
    float sum = r.y > 0.02 ? ceiling_(c, bc) : 0.0;
    if (abs(r.x) > 0.02) {
      sum += wall_(w, bw);
      if (r.x < 0.0) sum += uRim.z*smoothstep(uRim.x - 0.5, uRim.x + 0.4, w.y)*smoothstep(uRim.y + 0.4, uRim.y - 0.5, w.y)*smoothstep(-0.4, 0.5, w.x)*smoothstep(4.2, 2.6, w.x);
    }
    return sum;
  }`;
const INJECT = `
  {
    vec3 rn = inverseTransformDirection(normal, viewMatrix), rv = normalize(cameraPosition - vRoom);
    vec3 rr = reflect(-rv, rn);
    float nv = clamp(dot(rn, rv), 0.0, 1.0), edge = pow(1.0 - min(nv + fwidth(nv)*0.6, 1.0), 5.0);
    vec3 warm = vec3(1.0, 0.975, 0.94);
    float rough = material.roughness;
    vec3 f0 = material.specularColor;
    vec3 lit = roomAt(vRoom, rr, rough)*(f0 + (1.0 - f0)*edge*(1.0 - rough))*9.0;
    #ifdef USE_CLEARCOAT
      vec3 cn = inverseTransformDirection(clearcoatNormal, viewMatrix);
      float cv = clamp(dot(cn, rv), 0.0, 1.0), ce = pow(1.0 - min(cv + fwidth(cv)*0.6, 1.0), 5.0);
      lit += roomAt(vRoom, reflect(-rv, cn), 0.004)*(0.045 + 0.955*ce)*11.0;
    #endif
    float over = uCross*0.5 + uLong*0.9 + uStrip.y*0.7*exp(-pow((vRoom.z - uStrip.x)/0.8, 2.0));
    lit += diffuseColor.rgb*over*pow(max(rn.y*0.5 + 0.5, 0.0), 2.0)*0.3*(1.0 - metalnessFactor*0.6);
    lit += uFill*(min(diffuseColor.rgb*1.5 + 0.014, vec3(0.26))*(0.25 + 0.75*nv)*(0.45 + 0.55*max(rn.y*0.6 + 0.5, 0.0)) + vec3(0.72, 0.84, 1.0)*pow(1.0 - nv, 3.0)*0.15);
    if (uHit > 0.001) {
      float soft = 0.05 + rough*0.5, side = dot(rr, normalize(vec3(-0.72, 0.52, 0.46))), pass_ = dot(rr, normalize(vec3(-0.5, 0.35, 0.8))) + 1.3 - uAge*2.6;
      float box_ = smoothstep(0.62 - soft, 0.8 + soft, side), beam = exp(-pow(pass_/(0.07 + rough*0.22), 2.0));
      lit += uHit*(f0*(box_*1.5 + beam*3.4) + (1.0 - f0)*edge*box_*1.2 + diffuseColor.rgb*(0.035 + 0.1*max(dot(rn, normalize(vec3(-0.72, 0.52, 0.46))), 0.0)) + vec3(1.0, 0.95, 0.88)*(pow(1.0 - nv, 3.2)*0.36 + box_*0.012 + beam*0.02));
    }
    outgoingLight += lit*warm/max(diffuseColor.a, 0.35) + vec3(1.0, 0.16, 0.025)*uHot;
  }`;

const PARTS = {
  wheel0: [10, 13, 17, 20], wheel1: [25, 28, 32, 35], wheel2: [40, 43, 47, 50], wheel3: [55, 58, 62, 65],
  brake0: [164, 180, 183], brake1: [168, 187, 190], brake2: [176, 194, 197], brake3: [172, 201, 204],
  shell: [96, 153, 87, 90, 117, 120, 123, 126, 129], glass: [81, 84, 327, 330],
  right: [208, 211, 214, 217, 220, 223, 226, 229, 232, 235], left: [239, 242, 245, 248, 251, 254, 257, 260, 263, 266],
  front: [72, 78, 102, 105, 132, 147, 150], rear: [69, 75, 99, 108, 111, 114, 144],
  seat: [160, 342, 345, 348], steer: [277, 280, 284, 287], under: [93, 135, 141],
};
const APART = {
  glass: [0, 1.72, 0.1, 0], wing: [0, 1.5, -0.95, 0.02], shell: [0, 1.16, 0, 0.08],
  right: [1.25, 0.5, 0.05, 0.16], left: [-1.25, 0.5, 0.05, 0.16], front: [0, 0.55, 1.0, 0.2], rear: [0, 0.62, -1.0, 0.22],
  wheel0: [1.05, 0, 0.3, 0.26], wheel1: [1.05, 0, -0.3, 0.29], wheel2: [-1.05, 0, -0.3, 0.32], wheel3: [-1.05, 0, 0.3, 0.35],
  brake0: [0.55, 0, 0.16, 0.34], brake1: [0.55, 0, -0.16, 0.36], brake2: [-0.55, 0, -0.16, 0.38], brake3: [-0.55, 0, 0.16, 0.4],
  steer: [0, 0.42, 0.42, 0.42], seat: [0, 0.46, -0.1, 0.44], under: [0, -0.42, -0.15, 0.3],
};
const NAMES = {
  body: ["chassis", "pop", 0.891, [0, 0.16, 0]], shell: ["body", "pop", 1.189, [0, 0.24, 0]], under: ["underbody", "buzz", 1, [0, -0.1, 0]],
  wheel0: ["front wheel", "wheel", 1.122, [0.34, 0, 0.1]], wheel1: ["rear wheel", "wheel", 1, [0.34, 0, -0.1]], wheel2: ["rear wheel", "wheel", 1, [-0.34, 0, -0.1]], wheel3: ["front wheel", "wheel", 1.122, [-0.34, 0, 0.1]],
  brake0: ["brake disc", "disc", 1.122, [0.2, 0, 0]], brake1: ["brake disc", "disc", 1, [0.2, 0, 0]], brake2: ["brake disc", "disc", 1, [-0.2, 0, 0]], brake3: ["brake disc", "disc", 1.122, [-0.2, 0, 0]],
  right: ["door", "door", 1, [0.26, 0, 0]], left: ["door", "door", 0.891, [-0.26, 0, 0]], wing: ["rear wing", "wing", 1, [0, 0.2, -0.16]], steer: ["steering wheel", "sway", 1.1, [0, 0.16, 0.16]], seat: ["seat", "sway", 0.94, [0, 0.2, 0]],
  glass: ["windows", "pane", 1, [0, 0.22, 0]], front: ["headlights", "front", 1, [0, 0.04, 0.26]], rear: ["tail lights", "rear", 1, [0, 0.04, -0.26]],
};
const ORDER = Object.keys(APART).sort((a, b) => APART[a][3] - APART[b][3]);
const HINGE = { left: [-0.78, 0, 0.62], right: [0.78, 0, 0.62], steer: [0.29, 0.68, 0.26], wing: [0, 1.1, -2], seat: [0.3, 0.4, -0.1] };

export function createGarage({ renderer, lite, calm, prepare, markGeometry }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(PROFILE.fov, 1, 0.05, 120);
  const post = { bloom: 0.34, k: 0.04, ca: 0.5, vig: 1, grain: 0.03, fade: 0 };
  const light = { uRun: { value: 0 }, uCross: { value: 0 }, uLong: { value: 0 }, uSide: { value: 0 }, uStrip: { value: new THREE.Vector2(-4, 0) }, uRim: { value: V3(-5, -4, 0) }, uFill: { value: 0 } };

  const env = new THREE.Scene();
  lightCard(env, 7, 2.4, [0, 7, 0], 1.6, [0.9, 0.95, 1]);
  lightCard(env, 0.5, 9, [9, 2, -6], 1.5, [0.8, 0.88, 1]);
  lightCard(env, 0.5, 9, [-9, 2, 6], 1.5, [1, 0.95, 0.9]);
  lightCard(env, 26, 26, [0, -5, 0], 0.03, [1, 1, 1], [0, 0, 0.001]);
  scene.environment = bakeEnv(renderer, env);
  scene.environmentIntensity = 0;

  const lamp = { uLamp: { value: 0 }, uBrake: { value: 0 }, uSpeed: { value: 0 }, uGo: { value: 0 } };
  const floor = mirrorFloor({
    w: 46, d: 90, scale: lite ? 0.35 : 0.6, strength: 0.9, uniforms: { ...light, ...lamp },
    ground: `
      uniform float uRun, uCross, uLong, uLamp, uBrake, uSpeed, uGo;
      vec4 ground(vec3 p){
        vec2 q = p.xz + vec2(0.0, uRun);
        float grit = mix(vnoise(q*44.0)*0.6 + vnoise(q*130.0)*0.4, 0.5 + 0.25*vnoise(q*vec2(60.0, 0.6)), uSpeed);
        float pool = smoothstep(0.45, 0.68, fbm(q*vec2(0.5, 0.36) + 9.0))*(1.0 - uSpeed);
        mirrorK = mix(0.38 + 0.32*grit, 1.0, pool);
        vec3 c = vec3(0.004, 0.0042, 0.0048)*(0.4 + grit)*(1.0 + 3.0*(uCross + uLong));
        float dash = smoothstep(0.075, 0.06, abs(abs(p.x) - 2.55))*smoothstep(1.35, 1.3, abs(mod(q.y, ${(PERIOD * 2).toFixed(2)}) - ${PERIOD.toFixed(2)}));
        c += vec3(0.3)*dash*(0.55 + 0.45*grit)*min(uCross + uLong*0.7, 1.0)*exp(-abs(p.z)*0.07);
        for (int i = 0; i < 2; i++) {
          vec2 d = p.xz - vec2(i == 0 ? ${LENS.x} : ${-LENS.x}, ${LENS.z});
          if (d.y > 0.0) { float s = d.x/(d.y + 0.35); c += vec3(0.95, 0.97, 1.0)*uLamp*0.32*exp(-s*s*5.0)*exp(-d.y*0.24)*smoothstep(0.0, 3.2, d.y)*(0.35 + 0.9*grit); }
        }
        float back = uGo - 2.35 - p.z;
        if (back > 0.0) c += vec3(1.0, 0.03, 0.01)*uBrake*0.14*smoothstep(0.0, 0.9, back)*exp(-back*0.8)*exp(-p.x*p.x*0.6)*(0.3 + grit);
        return vec4(c, mix(1.4, 0.16, pool));
      }`,
  });
  scene.userData.floor = floor;
  scene.add(floor);

  const glow = (k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k * 0.975, k * 0.94) });
  const tubes = [], REPEAT = 16;
  const cross = new THREE.InstancedMesh(new THREE.BoxGeometry(5.4, 0.03, 0.11), glow(0), REPEAT);
  const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.1, 4.2), glow(0), REPEAT);
  const long = [-1.25, 1.25].map((x) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 8.4), glow(0)); m.position.set(x, H, 0); scene.add(m); return m; });
  const strip = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.03, 0.14), glow(0));
  strip.position.y = H;
  cross.frustumCulled = dashes.frustumCulled = false;
  scene.add(cross, dashes, strip);
  tubes.push(cross, dashes, ...long, strip);
  const heat = (mesh, k) => { mesh.material.color.setRGB(k, k * 0.975, k * 0.94); mesh.visible = k > 0.004; };
  const m4 = new THREE.Matrix4(), wrap = (v, n) => ((v % n) + n) % n;
  function place() {
    const run = light.uRun.value;
    for (let i = 0; i < REPEAT; i++) {
      const z = PERIOD * (i - REPEAT / 2) + PERIOD / 2 - wrap(run, PERIOD);
      cross.setMatrixAt(i, m4.makeTranslation(0, H, z));
      const w = PERIOD * 2 * (Math.floor(i / 2) - REPEAT / 4) + PERIOD - wrap(run, PERIOD * 2);
      dashes.setMatrixAt(i, m4.makeTranslation(i % 2 ? SIDE : -SIDE, 1.75, w));
    }
    cross.instanceMatrix.needsUpdate = dashes.instanceMatrix.needsUpdate = true;
  }

  const beams = [-LENS.x, LENS.x].map((x) => {
    const g = new THREE.CylinderGeometry(0.09, 1.9, 9, 40, 1, true);
    g.rotateX(-Math.PI / 2); g.translate(0, 0, 4.5);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: lamp, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending,
      vertexShader: "varying vec3 vN, vV; varying float vL; void main(){ vL = position.z/9.0; vec4 w = modelMatrix*vec4(position, 1.0); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix*viewMatrix*w; }",
      fragmentShader: "uniform float uLamp; varying vec3 vN, vV; varying float vL; void main(){ float k = pow(abs(dot(normalize(vN), normalize(vV))), 2.4); gl_FragColor = vec4(vec3(0.9, 0.95, 1.0)*k*uLamp*0.055*pow(max(1.0 - vL, 0.0), 2.6), 1.0); }",
    }));
    m.position.set(x, LENS.y, LENS.z); m.rotation.x = 0.045;
    scene.add(m);
    return m;
  });

  const way = { uExit: { value: 0 }, uUp: { value: 0 }, uBrake: lamp.uBrake, uGo: lamp.uGo };
  const outside = new THREE.Group();
  scene.add(outside);
  {
    const shape = new THREE.Shape([[-14, -0.5], [14, -0.5], [14, 13], [-14, 13]].map(([x, y]) => new THREE.Vector2(x, y)));
    shape.holes.push(new THREE.Path([[-4.1, -0.4], [-4.1, 6.4], [4.1, 6.4], [4.1, -0.4]].map(([x, y]) => new THREE.Vector2(x, y))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 1.5, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
    const frames = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      uniforms: way,
      vertexShader: "varying vec3 vP, vN; varying float vI; void main(){ vec4 w = modelMatrix*instanceMatrix*vec4(position, 1.0); vP = w.xyz; vN = normal; vI = float(gl_InstanceID); gl_Position = projectionMatrix*viewMatrix*w; }",
      fragmentShader: `
        uniform float uExit, uUp, uBrake, uGo; varying vec3 vP, vN; varying float vI;
        ${NOISE}
        void main(){
          vec3 n = normalize(vN), a = abs(n);
          vec2 q = a.z > 0.5 ? vP.xy : a.x > 0.5 ? vP.zy : vP.xz;
          vec2 slab = abs(fract(q/vec2(2.05, 1.6) + vec2(0.0, 0.0)) - 0.5)*vec2(2.05, 1.6);
          float joint = smoothstep(0.02, 0.006, min(1.025 - slab.x, 0.8 - slab.y));
          vec2 tie = (abs(fract(q/vec2(1.025, 0.8)) - 0.5))*vec2(1.025, 0.8);
          float hole = smoothstep(0.03, 0.022, length(tie));
          float tone = (0.62 + 0.42*fbm(q*0.7 + vI*7.0) + 0.14*(vnoise(q*vec2(1.2, 26.0)) - 0.5))*(1.0 - 0.55*joint)*(1.0 - 0.6*hole);
          vec3 to = vec3(0.0, 2.6, ${EXIT.toFixed(1)}) - vP; float d = length(to);
          float day = max(dot(n, to/d), 0.0)*11.0/(1.0 + d*0.34 + d*d*0.012) + 0.05*max(-n.y, 0.0)/(1.0 + 0.05*d);
          float on = smoothstep(0.0, 1.0, uUp*1.9 - (${(FRAMES - 1).toFixed(1)} - vI)*0.18);
          float lift = exp(-max(vP.y, 0.0)*0.62)*step(0.5, a.z)*(0.55 + 0.45*smoothstep(9.5, 4.0, abs(vP.x)))*0.085 + max(-n.y, 0.0)*0.03;
          vec3 back = vec3(0.0, 0.9, uGo - 2.3) - vP; float r = length(back);
          float red = max(dot(n, back/r), 0.0)*smoothstep(-0.6, 1.4, back.z)/(0.8 + r*r*0.22);
          vec3 c = tone*(vec3(1.0, 0.93, 0.84)*(day*uExit + lift*on) + vec3(1.0, 0.035, 0.012)*red*uBrake*1.3);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }), FRAMES);
    const m = new THREE.Matrix4();
    for (let i = 0; i < FRAMES; i++) frames.setMatrixAt(i, m.makeTranslation(0, 0, FIRST + i * GAP));
    frames.frustumCulled = false;
    outside.add(frames);
  }
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1, DOOR[1]), new THREE.MeshBasicMaterial({ color: 0 }));
  door.rotation.y = Math.PI; door.position.set(0, DOOR[1] / 2, EXIT);
  outside.add(door);
  const sculpture = new THREE.Group();
  if (markGeometry) {
    const studio = new THREE.Scene();
    lightCard(studio, 9, 16, [0, 2, 14], 5, [1, 0.94, 0.86]); lightCard(studio, 1.2, 18, [-13, 3, -4], 5, [1, 0.94, 0.86]); lightCard(studio, 16, 1, [2, 13, -5], 3, [1, 0.96, 0.92]); lightCard(studio, 14, 4, [0, -10, -8], 1.6, [1, 0.05, 0.02]);
    const body = new THREE.Mesh(markGeometry, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08, envMap: bakeEnv(renderer, studio), envMapIntensity: 0 }));
    markGeometry.computeBoundingBox();
    const b = markGeometry.boundingBox, k = 4.6 / (b.max.y - b.min.y);
    body.scale.setScalar(k); body.rotation.y = Math.PI;
    sculpture.add(body); sculpture.userData.body = body;
    const wire_ = new THREE.MeshBasicMaterial({ color: 0x050505 });
    [[-0.32, 1.7], [0.95, 1.55]].forEach(([x, y]) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 9, 6), wire_); c.position.set(x, y + 4.5, 0); sculpture.add(c); });
    sculpture.position.set(0, 4.35, EXIT - 4.4);
    outside.add(sculpture);
  }

  const wake = { uFrom: { value: -2.7 }, uTo: { value: -2.7 }, uThin: { value: 1 }, uWave: { value: 0 }, uHeat: { value: 0 }, uEdge: { value: 0 }, uTime: { value: 0 } };
  const trail = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1, 1, 40, 1, 260), new THREE.ShaderMaterial({
    uniforms: wake,
    vertexShader: `
      uniform float uFrom, uTo, uThin, uWave, uTime; varying float vAt, vX, vUp;
      void main(){
        float v = pow(position.z + 0.5, 2.0), z = mix(uFrom, uTo, v), x = position.x;
        float wave = sin(z*5.0 - uTime*9.0 + x*3.0)*0.5 + sin(z*11.0 + uTime*13.0 - x*9.0)*0.3 + sin(x*21.0 + uTime*17.0)*0.35;
        vAt = v; vX = x; vUp = normal.y;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(x, position.y*uThin + wave*uWave*exp(-abs(x)*0.7), z, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
    fragmentShader: `
      uniform float uHeat, uEdge; varying float vAt, vX, vUp;
      void main(){
        float x = abs(vX), sheet = 0.035 + 0.3*exp(-pow((x - 0.7)/0.075, 2.0));
        for (int i = 0; i < 9; i++) { float f = float(i), at = -0.8 + 1.6*fract(sin(f*37.7)*91.3); sheet += (0.35 + 0.65*fract(f*0.618))*0.6*exp(-pow((vX - at)/0.0045, 2.0)); }
        sheet = (sheet + 0.25*smoothstep(0.822, 0.83, x))*smoothstep(0.0, 0.05, vAt);
        vec3 c = mix(vec3(1.0, 0.05, 0.014), vec3(1.0, 0.16, 0.05), clamp(sheet - 0.4, 0.0, 1.0));
        gl_FragColor = vec4(c*uHeat*(abs(vUp) > 0.5 ? sheet*mix(0.9, 0.5, vAt) : 1.5*uEdge), 1.0);
      }`,
  }));
  trail.frustumCulled = false; trail.visible = false;
  scene.add(trail);

  const car = new THREE.Group();
  const groups = {}, lamps = { front: new Set(), rear: new Set() };
  let ready = false, barY = 0.92;
  const patched = new Set(), rest = { uHit: { value: 0 }, uHot: { value: 0 }, uAge: { value: 0 } };
  function inject(sh) {
    Object.assign(sh.uniforms, light, this.userData.own || rest);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRoom;").replace("#include <fog_vertex>", "#include <fog_vertex>\nvRoom = (modelMatrix*vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vRoom; uniform float uFill, uHit, uHot, uAge;\n${LIGHTS}`).replace("#include <opaque_fragment>", `${INJECT}\n#include <opaque_fragment>`);
  }
  function wire(m) { if (!patched.has(m)) { patched.add(m); m.onBeforeCompile = inject; m.envMapIntensity = 0.8; } return m; }
  function cutWing(shell) {
    const g = shell.geometry, index = g.index, p = g.attributes.position, v = V3(), wing = [], rest = [];
    const high = new Uint8Array(p.count);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(shell.matrix); high[i] = v.y > 0.985 && v.z < -1.86 ? 1 : 0; }
    for (let i = 0; i < index.count; i += 3) { const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2); (high[a] && high[b] && high[c] ? wing : rest).push(a, b, c); }
    const part = (list) => { const n = new THREE.BufferGeometry(); Object.entries(g.attributes).forEach(([k, a]) => n.setAttribute(k, a)); n.setIndex(list); n.boundingSphere = g.boundingSphere; n.boundingBox = g.boundingBox; return n; };
    const cut = new THREE.Mesh(part(wing), shell.material);
    cut.position.copy(shell.position); cut.quaternion.copy(shell.quaternion); cut.scale.copy(shell.scale);
    shell.geometry = part(rest);
    return cut;
  }
  function build(source) {
    const where = new Map();
    for (const [part, ids] of Object.entries(PARTS)) ids.forEach((id) => where.set(`Object_${id}`, part));
    const add = (part, mesh) => { if (!groups[part]) { groups[part] = new THREE.Group(); car.add(groups[part]); } groups[part].add(mesh); };
    const twins = new Map();
    for (const mesh of source.children) {
      const part = where.get(mesh.name) || "body", twin = new THREE.Mesh(mesh.geometry, mesh.material);
      twin.name = mesh.name;
      twin.position.copy(mesh.position); twin.quaternion.copy(mesh.quaternion); twin.scale.copy(mesh.scale); twin.updateMatrix();
      const key = `${part === "front" || part === "rear" ? part : ""}${mesh.material.uuid}`;
      if (!twins.has(key)) twins.set(key, wire(mesh.material.clone()));
      twin.material = twins.get(key);
      if (part === "front" || part === "rear") lamps[part].add(twin.material);
      if (mesh.name === "Object_144") barY = new THREE.Box3().setFromObject(twin).getCenter(V3()).y;
      if (mesh.name === "Object_96") add("wing", cutWing(twin));
      add(part, twin);
    }
    lamps.front.forEach((m) => { m.emissive?.setRGB(0.92, 0.96, 1); m.emissiveMap = null; m.userData.power = /Glass/.test(m.name) ? 0.35 : 7; });
    lamps.rear.forEach((m) => { m.emissive?.setRGB(1, 0.006, 0.002); m.emissiveMap = null; });
    for (let i = 0; i < 4; i++) {
      const g = groups[`wheel${i}`], c = new THREE.Box3().setFromObject(g).getCenter(V3());
      const hub = new THREE.Group(), blur = [];
      [...g.children].forEach((m) => { m.position.sub(c); if (/BLUR/.test(m.material.name)) blur.push(m); hub.add(m); });
      hub.position.copy(c); g.add(hub); g.userData = { hub, blur };
    }
  }
  loadPorsche().then(async (source) => {
    build(source);
    await Promise.all(Object.values(groups).map((g) => weld(g.userData.hub || g)));
    car.traverse((o) => { if (o.isMesh) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
    await prepare(car, camera, scene);
    scene.add(car);
    for (const g of Object.values(groups)) {
      Object.assign(g.userData, { own: { uHit: { value: 0 }, uHot: { value: 0 }, uAge: { value: 0 }, uFill: { value: 0 } }, twins: new Map() });
      g.traverse((o) => { if (o.isMesh) o.userData.plain = o.material; });
    }
    ready = true;
  }).catch((error) => console.warn("garage", error));

  let path = null, narrow = false;
  function plot() {
    const n = narrow, keys = [];
    const key = (p, pos, look, fov, extra = {}) => {
      const P = V3(...pos), L = V3(...look);
      if (n && !extra.fixed) { P.sub(L).multiplyScalar(extra.far || 1.45).add(L); fov += 8; }
      keys.push({ p, pos: P, look: L, fov, curve: true, ...extra });
    };
    const far = n ? 1.75 : 1;
    keys.push({ p: 0, pos: V3(PROFILE.pos[0] * far, PROFILE.pos[1], PROFILE.pos[2]), look: V3(...PROFILE.look), fov: PROFILE.fov });
    key(0.15, [6.7, 0.78, 1.5], [0, 0.66, 0.35], 32);
    key(0.255, [1.15, 0.6, 6.7], [0.05, 0.62, 0.4], 34);
    key(0.32, [-0.35, 0.66, 5.9], [0, 0.62, 0.6], 35);
    key(0.39, [-1.75, 0.82, 3.5], [-0.72, 0.6, 1.75], 33, { far: 1.25 });
    key(0.47, [-2.75, 0.98, 0.9], [-0.75, 0.72, -0.9], 40, { far: 1.25 });
    key(0.53, [-3.3, 0.72, -2.3], [-0.6, 0.62, -1.1], 40, { far: 1.3 });
    key(0.6, [-5.6, 2.1, -4.6], [0, 1.05, 0], 40, { far: 1.6 });
    key(0.7, [-6.9, 2.3, 1.6], [0, 1.42, 0], 39, { far: 1.7 });
    key(0.77, [-5.2, 2.2, 5.0], [0, 1.4, 0], 39, { far: 1.7 });
    key(0.855, [-4.6, 1.5, -5.4], [0.5, 1.35, 3], 38, { far: 1.25 });
    key(0.905, [-0.8, 1.7, -7.6], [0, 2.1, 6], 35, { far: 1.12 });
    key(0.945, [0, 1.42, -6.6], [0, 1.9, 6], 35, { far: 1.05 });
    key(0.98, [0, barY + 0.004, -3.25], [0, barY, 6], 30, { curve: false, fixed: true });
    key(1, [0, barY + 0.002, -3.1], [0, barY, 6], 30, { curve: false, fixed: true });
    path = new Path(keys);
  }

  // el material se comparte entre piezas, por eso la que toco usa una copia mientras esta encendida
  function dress(g, on) {
    const { own, twins } = g.userData;
    if (g.userData.on === on) return;
    g.userData.on = on;
    g.traverse((o) => {
      const plain = o.userData.plain;
      if (!plain) return;
      if (on && !twins.has(plain)) { const twin = plain.clone(); twin.userData = { power: plain.userData.power, own: { ...own, uHot: /_Disc$/.test(plain.name) ? own.uHot : rest.uHot } }; twin.onBeforeCompile = inject; twins.set(plain, twin); }
      o.material = on ? twins.get(plain) : plain;
    });
  }
  const touched = { name: "", clock: 0, met: false }, orbit = { a: 0, v: 0 };
  const spring = (t, speed, fade) => (t < 0 ? 0 : Math.sin(t * speed) * Math.exp(-t * fade)), ajar = (t) => 0.62 * (1 - Math.exp(-t * 5)) * Math.exp(-Math.max(0, t - 1.4) * 1.6) + 0.1 * spring(t, 9, 3);
  const swing = { left: (t) => [0, -ajar(t), 0], right: (t) => [0, ajar(t), 0], steer: (t) => [0, 0, 1.1 * spring(t, 4.4, 1.1)], wing: (t) => [0.2 * spring(t, 13, 2.6), 0, 0], seat: (t) => [0, 0.6 * spring(t, 4, 1.4), 0] };
  const label = document.getElementById("partName"), hinge = V3(), push = V3();
  function name(part) {
    if (!label || label.dataset.part === part) return;
    label.dataset.part = part;
    const words = part ? NAMES[part][0].split(" ") : [];
    label.setAttribute("aria-label", words.join(" "));
    label.innerHTML = words.map((word) => `<span>${[...word].map((ch) => `<i>${ch}</i>`).join("")}</span>`).join("");
    label.querySelectorAll("i").forEach((el, i) => el.style.setProperty("--i", i));
  }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function find(x, y) {
    if (apart < 0.92 || !ready) return null;
    for (const [dx, dy] of [[0, 0], [0, -14], [12, 8], [-12, 8]]) {
      ray.setFromCamera(ndc.set(((x + dx) / frame.w) * 2 - 1, 1 - ((y + dy) / frame.h) * 2), camera);
      let g = ray.intersectObject(car, true).find((hit) => !/BLUR/.test(hit.object.material.name))?.object;
      while (g && g.parent !== car) g = g.parent;
      if (g) return Object.keys(groups).find((k) => groups[k] === g);
    }
    return null;
  }
  function click(x, y) {
    const part = find(x, y);
    if (!part) return;
    const [title, sound, rate] = NAMES[part];
    Object.assign(touched, { name: part, met: true });
    dress(groups[part], true);
    groups[part].userData.at = touched.clock;
    name(part);
    cue(sound, { rate, pan: (x / frame.w - 0.5) * 0.9 });
    note(`${title} touched`);
  }
  let seen = 0, over = null;
  function hover(x, y) {
    if (performance.now() - seen > 90) { seen = performance.now(); over = find(x, y); }
    return Boolean(over);
  }
  function answer(t, dt) {
    const open = apart > 0.92, near = clamp((apart - 0.92) * 12.5);
    touched.clock = t;
    document.documentElement.classList.toggle("apart", open);
    if (!open && touched.name) { touched.name = ""; name(""); }
    if (open && !touched.met) { touched.met = true; groups.wheel3.userData.at = t + 0.5; dress(groups.wheel3, true); }
    for (const [part, g] of Object.entries(groups)) {
      const { own, at: since } = g.userData, age = t - since, mine = part === touched.name;
      if (!g.userData.on) continue;
      const level = mine ? 0.75 + 0.6 * Math.exp(-age * 2.4) : touched.name ? 0 : 0.7 * hump(age, 0, 0.2, 0.3, 1.1);
      own.uHit.value += (level - own.uHit.value) * Math.min(1, dt * (mine ? 22 : 5));
      own.uAge.value = Math.min(3, Math.max(0, age));
      own.uFill.value = light.uFill.value * (mine || !touched.name ? 1 : 0.42);
      own.uHot.value = /^brake/.test(part) ? 2.6 * Math.exp(-age * 1.1) * Math.min(1, age * 9) : 0;
      const kick = g.userData.kick = mine ? (1 - Math.exp(-age * 9) + 0.35 * spring(age, 15, 5)) * near : (g.userData.kick || 0) * Math.pow(0.02, dt);
      g.position.add(push.set(...NAMES[part][3]).multiplyScalar(kick * (calm ? 0.4 : 1)));
      g.rotation.set(0, 0, 0);
      if (!calm && age >= 0 && age < 8) {
        if (part === "under") g.position.y += 0.012 * spring(age, 90, 1.8);
        if (swing[part]) {
          g.rotation.set(...swing[part](age).map((v) => v * near));
          g.position.add(hinge.set(...HINGE[part])).sub(hinge.applyEuler(g.rotation));
        }
        if (g.userData.hub) g.userData.hub.rotation.x += 17 * Math.exp(-age * 0.9) * dt;
      }
      const lit = part === "front" ? 7 * (hump(age, 0, 0.03, 0.12, 0.2) + hump(age, 0.3, 0.33, 0.9, 2.4)) : part === "rear" ? 2.4 * hump(age, 0, 0.05, 1.2, 2.6) : -1;
      if (lit >= 0) g.userData.twins.forEach((m) => { m.emissiveIntensity = lit * near * (m.userData.power ?? 7) / 7; });
      if (!mine && own.uHit.value < 0.004 && (age > 2.4 || !near) && Math.abs(kick) < 0.002) { dress(g, false); g.rotation.set(0, 0, 0); }
    }
    if (touched.name) light.uFill.value *= 0.42;
  }
  function leave() {
    touched.name = ""; name("");
    orbit.a = orbit.v = apart = 0;
    for (const g of Object.values(groups)) {
      if (!g.userData.on) continue;
      g.userData.own.uHit.value = g.userData.own.uHot.value = g.userData.kick = 0;
      g.rotation.set(0, 0, 0);
      dress(g, false);
    }
    document.documentElement.classList.remove("apart");
  }
  function spin(dx) { if (apart > 0.92) { orbit.a -= dx * 3; orbit.v = clamp(dx * -1.2, -0.07, 0.07); } }

  let speed = 0, apart = 0, awake = 0, lit = false, passed = 0, gone_ = 0;
  const step = crossing();
  const at = V3();
  function update(seg, p, t, dt, pointer) {
    if (!path) return;
    const u = Math.max(0, p) * TALL, q = u < HOLD[0] ? u / 8.2 : u < HOLD[1] ? 0.66 + ((u - HOLD[0]) / (HOLD[1] - HOLD[0])) * 0.105 : (u - TALL + 8.2) / 8.2;
    const free = hump(q, 0.65, 0.668, 0.76, 0.775), v = path.at(q);
    orbit.a += orbit.v * dt * 60; orbit.v *= decay(0.93, dt);
    if (!free) orbit.a = orbit.v = 0; else if (free < 1) orbit.a = Math.atan2(Math.sin(orbit.a), Math.cos(orbit.a));
    if (orbit.a) { const a = orbit.a * ease(free), x = v.pos.x, z = v.pos.z; v.pos.x = x * Math.cos(a) + z * Math.sin(a); v.pos.z = z * Math.cos(a) - x * Math.sin(a); }
    aim(camera, v, pointer, 0.16 * (1 - band(q, 0.9, 0.96)));

    const cruise = hump(q, 0.3, 0.4, 0.5, 0.565);
    speed += ((calm ? 0 : cruise * 15) - speed) * Math.min(1, dt * 3.2);
    light.uRun.value = (light.uRun.value + speed * dt) % (PERIOD * 2 * 64);
    lamp.uSpeed.value = Math.min(1, speed / 9);

    const sweep = band(q, 0, 0.2);
    awake = ready ? Math.min(1, awake + dt / 1.2) : 0;
    const lead = (p < 0 ? ease(1 + p) : 1) * ease(awake);
    const scan = mix(-3.7, 4.4, ease(sweep));
    light.uStrip.value.set(scan, lead * (1 - ease(band(q, 0.2, 0.26))) * 1.05);
    light.uRim.value.set(-4.6, scan + 0.3, 0.55 * ease(awake) * ease(band(q, 0, 0.05)) * (1 - ease(band(q, 0.2, 0.262))));
    if (q > 0.8) light.uRim.value.set(-5, 5, 0.3 * ease(band(q, 0.81, 0.86)));
    const on = band(q, 0.262, 0.274), flick = calm || on >= 1 || on <= 0 ? on : Math.sin(t * 70) > 0 ? 1 : 0.15;
    lamp.uLamp.value = flick * (1 - ease(band(q, 0.55, 0.6)));
    const count = band(q, 0.3, 0.36);
    light.uCross.value = ease(count) * (1 - ease(band(q, 0.56, 0.62)));
    light.uSide.value = ease(band(q, 0.33, 0.39)) * (1 - ease(band(q, 0.54, 0.6))) * 0.9;
    light.uLong.value = ease(band(q, 0.55, 0.62)) * (1 - ease(band(q, 0.795, 0.86))) * 0.8;
    light.uFill.value = 1 * hump(q, 0.57, 0.64, 0.76, 0.82);
    scene.environmentIntensity = 0.1 * lead + 0.55 * light.uCross.value + 0.5 * light.uLong.value;
    const open_ = ease(band(q, 0.815, 0.88)), gone = ease(band(q, 0.952, 0.974));
    scene.environmentIntensity += 0.42 * open_ * (1 - gone);
    lamp.uBrake.value = Math.max(0.35 * hump(q, 0.33, 0.38, 0.56, 0.6), ease(band(q, 0.8, 0.87)));
    lamps.front.forEach((m) => { m.emissiveIntensity = lamp.uLamp.value * m.userData.power; });
    lamps.rear.forEach((m) => { m.emissiveIntensity = lamp.uBrake.value * 1.9; });

    const go = 74 * Math.pow(band(q, 0.9, 0.968), 2.1), tail = go - 2.28;
    lamp.uGo.value = go;
    way.uExit.value = open_ * (1 - gone); way.uUp.value = ease(band(q, 0.82, 0.885)) * (1 - gone);
    outside.visible = q > 0.805 && gone < 1;
    door.scale.x = Math.max(0.001, DOOR[0] * open_ * (1 - gone)); door.material.color.setRGB(2.1, 1.96, 1.76).multiplyScalar(band(q, 0.815, 0.82));
    if (sculpture.userData.body) sculpture.userData.body.material.envMapIntensity = 0.75 * way.uExit.value;
    sculpture.rotation.y = calm ? 0.12 : Math.sin(t * 0.25) * 0.22;
    car.visible = tail < EXIT;
    trail.visible = go > 0.05; trail.position.y = barY;
    wake.uTo.value = Math.max(-2.29, Math.min(tail, EXIT)); wake.uTime.value = calm ? 0 : t;
    wake.uFrom.value = mix(-2.3, -2.88, ease(band(q, 0.95, 0.975))); wake.uThin.value = mix(0.03, 0.005, ease(band(q, 0.95, 0.98))); wake.uWave.value = calm ? 0 : 0.03 * hump(q, 0.94, 0.96, 0.972, 0.99);
    wake.uHeat.value = 1.9 * band(go, 0, 1.5); wake.uEdge.value = band(q, 0.955, 0.972);
    post.bloom = mix(0.34, 0.24, open_ * (1 - gone));
    beams.forEach((b) => { b.visible = lamp.uLamp.value > 0.01; });
    heat(strip, light.uStrip.value.y * 5); strip.position.z = light.uStrip.value.x;
    heat(cross, light.uCross.value * 4.5); heat(dashes, light.uSide.value * 4.5); long.forEach((m) => heat(m, light.uLong.value * 3.2));
    if (cross.visible || dashes.visible) place();

    const before = apart;
    apart = hump(q, 0.565, 0.665, 0.765, 0.835);
    const jump = Math.abs(apart - before) > 0.25;
    const spread = calm ? ease(apart) : apart;
    car.position.y = 0.5 * ease(band(apart, 0, 0.6)); car.position.z = go;
    car.rotation.x = -0.014 * hump(q, 0.9, 0.915, 0.94, 0.96);
    for (const [name, [x, y, z, late]] of Object.entries(APART)) {
      const g = groups[name];
      if (!g) continue;
      const k = ease2(band(spread, late, late + 0.52)), was = g.userData.away || 0, i = ORDER.indexOf(name);
      if (!jump && (was === 0 || was === 1) !== (k === 0 || k === 1)) cue(was === 0 || was === 1 ? "loose" : "lands", { rate: tune(Math.floor(i / 2) - (k > was ? 3 : 5)), pan: x * 0.5, gain: 0.8 });
      g.userData.away = k;
      g.position.set(x * k, y * k, z * k);
    }
    for (let i = 0; i < 4; i++) {
      const g = groups[`wheel${i}`];
      if (!g) continue;
      g.userData.hub.rotation.x = go ? go / 0.35 : (g.userData.hub.rotation.x + (speed * dt) / 0.35) % (Math.PI * 2);
      g.userData.blur.forEach((m) => { m.visible = speed > 6 || go > 4; });
    }
    groups.body?.position.set(0, 0, 0);
    if (ready) answer(t, dt);

    step.move((p < 0 ? p : q) + 1);
    if (flick > 0.5 !== lit) { lit = flick > 0.5; if (on > 0 && on < 1) cue("flick"); }
    if (step.up(1.268)) cue("beam");
    for (let i = 0; i < FRAMES; i++) if (step.up(1 + ARCH[i])) cue("arch", { rate: tune(i) });
    const row = Math.floor(light.uRun.value / PERIOD);
    if (row !== passed && speed > 3) cue("pass", { rate: 0.8 + 0.2 * Math.min(1, speed / 15), gain: Math.min(1, speed / 12) * light.uCross.value });
    passed = row;
    if (go !== gone_ && go < EXIT + 30) follow("motor", Math.abs(go - gone_) / Math.max(dt, 0.008) / 60, 0.7 + 1.5 * band(go, 0, EXIT));
    gone_ = go;
  }
  function doorAt() {
    camera.updateMatrixWorld();
    return at.set(0, barY, -2.2).project(camera).y * 0.5 + 0.5;
  }
  function resize(w, h, dpr) {
    narrow = w / h < 0.9;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    floor.userData.resize(w, h, dpr);
    plot();
  }
  return { scene, camera, post, update, resize, doorAt, spin, click, leave, hover, get ready() { return ready; } };
}
