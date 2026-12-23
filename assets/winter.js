import * as THREE from "./vendor/three-r170.js?v=27";
import { V3, asset, band, ease2, loadBytes, mix } from "./kit.js?v=27";

const AROUND = 72, RINGS = 44, SEAT = { x: 0.118, y: 0.615, s: 0.262 };
const LIGHT = `
  uniform samplerCube tEnv;
  vec3 lamp(vec3 n){ return textureLod(tEnv, vec3(-n.x, n.yz), 5.0).rgb*0.85 + vec3(1.0, 0.985, 0.96)*(0.3*max(dot(n, normalize(vec3(-0.45, 0.75, 0.6))), 0.0) + 0.07 + 0.05*n.y); }`;

function cloth(bytes) {
  const raw = new Int16Array(bytes), count = raw.length / 4, pos = new Float32Array(count * 3), look = new Float32Array(count * 2), index = [];
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = raw[i * 4 + k] / 16383.5;
    look[i * 2] = raw[i * 4 + 3] / 32767; look[i * 2 + 1] = Math.min(1, Math.floor(i / AROUND) / RINGS);
  }
  for (let j = 0; j < RINGS; j++) for (let i = 0; i < AROUND; i++) {
    const a = j * AROUND + i, b = j * AROUND + ((i + 1) % AROUND);
    index.push(a, b, b + AROUND, a, b + AROUND, a + AROUND);
  }
  for (let i = 0; i < AROUND; i++) index.push(RINGS * AROUND + i, RINGS * AROUND + ((i + 1) % AROUND), count - 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aLook", new THREE.BufferAttribute(look, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return { g, tip: V3().fromArray(pos, (count - 1) * 3), neck: V3().fromArray(pos, (RINGS - 3) * AROUND * 3) };
}

export async function createWinter({ renderer, hall, lite, calm }) {
  const FUR = lite ? 9 : 14, { scene, camera, letters } = hall, canvas = renderer.domElement;
  const { g, tip, neck } = cloth(await loadBytes(asset("winter/hat.bin?v=27")));
  const shared = { tEnv: { value: hall.envMap }, uSway: { value: V3() } };

  const hat = new THREE.Group(), body = new THREE.Group();
  hat.add(body);
  body.add(new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: shared, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec2 aLook; uniform vec3 uSway; varying vec3 vN, vW; varying float vOpen;
      void main(){
        vec3 p = position + uSway*pow(smoothstep(0.5, 1.0, aLook.y), 1.6); vec4 w = modelMatrix*vec4(p, 1.0);
        vN = mat3(modelMatrix)*normal; vW = w.xyz; vOpen = aLook.x; gl_Position = projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `
      ${LIGHT}
      varying vec3 vN, vW; varying float vOpen;
      void main(){
        vec3 n = normalize(vN), v = normalize(cameraPosition - vW); if (dot(n, v) < 0.0) n = -n;
        float open = smoothstep(0.02, 0.85, vOpen), rim = pow(1.0 - max(dot(n, v), 0.0), 2.6);
        vec3 c = vec3(0.62, 0.008, 0.022)*lamp(n)*mix(0.22, 1.4, open) + vec3(0.9, 0.16, 0.15)*lamp(normalize(n + reflect(-v, n)))*rim*0.85*open;
        gl_FragColor = vec4(c, 1.0);
      }`,
  })));

  const ring = new THREE.TorusGeometry(1.05, 0.12, lite ? 9 : 14, lite ? 48 : 72);
  ring.rotateX(Math.PI / 2); ring.scale(1, 1.2, 1); ring.translate(0, 0.08, 0);
  const fur = new THREE.InstancedMesh(ring, new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: `
      varying vec3 vN; varying vec2 vUv; varying float vUp;
      void main(){
        vUp = float(gl_InstanceID)/${(FUR - 1).toFixed(1)}; vUv = uv; vN = mat3(modelMatrix)*normal;
        vec3 comb = vec3(sin(uv.x*41.0), -0.8 + 0.5*sin(uv.x*67.0 + uv.y*9.0), cos(uv.x*53.0))*0.035;
        gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position + normal*vUp*0.1 + comb*vUp*vUp, 1.0);
      }`,
    fragmentShader: `
      ${LIGHT}
      varying vec3 vN; varying vec2 vUv; varying float vUp;
      float roll(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
      void main(){
        vec2 at = vUv*vec2(230.0, 34.0), cell = floor(at), q = fract(at) - 0.5; float strand = 0.35 + 0.65*roll(cell);
        if (vUp > 0.0 && (vUp > strand || length(q) > 0.62*(1.0 - vUp/strand*0.8))) discard;
        vec3 n = normalize(vN);
        gl_FragColor = vec4(vec3(0.92, 0.9, 0.87)*(lamp(n)*3.0 + 0.34)*(0.4 + 0.75*vUp)*(0.8 + 0.3*roll(cell + 7.0)), 1.0);
      }`,
  }), FUR);
  for (let i = 0, one = new THREE.Matrix4(); i < FUR; i++) fur.setMatrixAt(i, one);
  fur.frustumCulled = false;
  body.add(fur);

  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.25, 40, 24), letters[0].children[0].material), hang = V3().copy(tip).addScaledVector(V3().copy(tip).sub(neck).normalize(), 0.17);
  body.add(ball);
  scene.add(hat);

  const shade = new THREE.Mesh(letters[0].children[0].geometry, new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }",
    fragmentShader: `
      uniform float uK; varying vec3 vP;
      void main(){
        float down = max(${(SEAT.y - 0.03).toFixed(3)} - vP.y, 0.0), k = uK*exp(-down*6.0)*smoothstep(0.52, 0.2, abs(vP.x - ${SEAT.x}));
        gl_FragColor = vec4(pow(vec3(0.005, 0.0044, 0.004), vec3(k)), 1.0);
      }`,
  }));
  shade.visible = false;
  letters[0].add(shade);

  const COUNT = calm ? 0 : lite ? 300 : 520, seed = new Float32Array(COUNT * 4), start = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    const near = i % 9 === 0;
    start.set([(Math.random() - 0.5) * (near ? 7 : 15), Math.random(), near ? 0.4 + Math.random() * 2.6 : -8.6 + Math.random() * 7.4], i * 3);
  }
  const flakes = new THREE.BufferGeometry();
  flakes.setAttribute("position", new THREE.BufferAttribute(start, 3));
  flakes.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
  const snow = new THREE.Points(flakes, new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uShow: { value: 0 }, uHigh: { value: 1 }, uWind: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 aSeed; uniform float uTime, uHigh, uWind; varying float vA, vSoft; varying vec3 vC;
      const float LOW = -2.15, TALL = 6.6;
      void main(){
        float size = mix(0.011, 0.03, aSeed.x*aSeed.x), fall = mix(0.16, 0.42, aSeed.x) + aSeed.y*0.08;
        float h = mod(position.y*TALL - uTime*fall, TALL);
        vec3 p = vec3(position.x, LOW + h, position.z);
        float sway = uTime*(0.35 + aSeed.z*0.5) + aSeed.w*6.283;
        p.x += sin(sway)*0.16 + sin(sway*0.43 + 1.7)*0.3 + uWind*(TALL - h)*0.25; p.z += cos(sway*0.8)*0.14;
        vec4 e = viewMatrix*vec4(p, 1.0); gl_Position = projectionMatrix*e;
        float far = max(-e.z, 0.05), k = projectionMatrix[1][1]*uHigh/far;
        float sharp = size*k, blur = abs(1.0/far - 1.0/6.75)*projectionMatrix[1][1]*uHigh*0.055, px = sharp + blur;
        gl_PointSize = clamp(px, 1.4, uHigh*0.05);
        vSoft = blur/max(px, 0.001);
        vec2 at = gl_Position.xy/gl_Position.w;
        float front = smoothstep(-2.3, -1.6, p.z), name = smoothstep(0.95, 0.6, abs(at.x))*smoothstep(-0.75, -0.45, at.y)*smoothstep(0.95, 0.7, at.y);
        vA = min(1.0, sharp*sharp/(px*px)*1.6 + 0.1)*min(1.0, px/1.4)*smoothstep(0.0, 0.25, h)*smoothstep(TALL, TALL - 0.8, h)*(1.0 - 0.94*front*name)*mix(0.3, 1.0, smoothstep(-0.8, -0.35, at.y))*smoothstep(0.4, 1.4, far);
        float glow = exp(-pow(max(h - 0.9, 0.0)/3.0, 2.0))*exp(-pow(p.x/7.0, 2.0))*smoothstep(3.0, -7.0, p.z);
        vC = mix(vec3(0.62, 0.7, 0.8)*0.4, vec3(1.0, 0.95, 0.88)*1.15, glow)*(0.7 + 0.5*aSeed.y);
      }`,
    fragmentShader: `
      uniform float uShow; varying float vA, vSoft; varying vec3 vC;
      void main(){ float r = length(gl_PointCoord - 0.5)*2.0; gl_FragColor = vec4(vC, vA*uShow*1.25*smoothstep(1.0, mix(0.15, 0.72, vSoft), r)); }`,
  }));
  snow.frustumCulled = false;
  const size = new THREE.Vector2();
  snow.onBeforeRender = (r) => { snow.material.uniforms.uHigh.value = r.getRenderTarget()?.height || r.getDrawingBufferSize(size).y; snow.material.uniformsNeedUpdate = true; };
  scene.add(snow);
  hall.guests.push(hat, snow);

  const SHOT = lite ? 192 : 256, POSES = 14, ROOM = 1.5, LAYER = 29;
  const light = new THREE.WebGLRenderTarget(SHOT, SHOT, { type: THREE.HalfFloatType, samples: 4 }), film = new THREE.WebGLRenderTarget(SHOT, SHOT * POSES), pixels = new Uint8Array(SHOT * SHOT * POSES * 4);
  film.scissorTest = true;
  const develop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { tHat: { value: light.texture }, uDark: { value: 1 } }, depthTest: false, depthWrite: false,
    vertexShader: "varying vec2 vUv; void main(){ vUv = vec2(uv.x, 1.0 - uv.y); gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `
      uniform sampler2D tHat; uniform float uDark; varying vec2 vUv;
      #include <tonemapping_pars_fragment>
      void main(){ vec4 c = texture2D(tHat, vUv); gl_FragColor = sRGBTransferOETF(vec4(ACESFilmicToneMapping(c.rgb/max(c.a, 0.001)*uDark), c.a)); }`,
  }));
  develop.frustumCulled = false;
  const eye = new THREE.PerspectiveCamera(), clear = new THREE.Color();
  for (const it of [hat, develop]) it.traverse((o) => o.layers.enable(LAYER));

  const small = document.getElementById("hat"), [photo, final] = small.children, T = letters[0], turned = (x, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, 0, z)), lean = turned(0.1, -0.13), facing = turned(0.225, -0.13), WIDE = 2.55, MIDDLE = V3(-0.08, 0.59, 0);
  const pen = photo.getContext("2d"), scale = V3(), at = V3(), box = { x: 0, y: 0, w: 1 };
  photo.width = photo.height = SHOT;

  function sit(stand, up) {
    stand.updateMatrixWorld();
    stand.matrixWorld.decompose(hat.position, hat.quaternion, scale);
    hat.position.set(SEAT.x, SEAT.y + up, 0.02).applyMatrix4(stand.matrixWorld);
    hat.quaternion.multiply(lean);
    hat.scale.setScalar(scale.x * SEAT.s);
  }
  function seen(lens) {
    const w = canvas.clientWidth, h = canvas.clientHeight, wide = w / h;
    at.copy(MIDDLE).multiplyScalar(hat.scale.x).applyQuaternion(hat.quaternion).add(hat.position).applyMatrix4(camera.matrixWorldInverse);
    const size = (WIDE * hat.scale.x * h) / (2 * Math.tan((camera.fov * Math.PI) / 360) * -at.z);
    at.applyMatrix4(camera.projectionMatrix);
    let u = at.x / 2, v = at.y / 2, k = 1;
    for (let i = 0; i < 4; i++) { k = (1 + lens * (u * u * wide * wide + v * v)) / (1 + lens * (wide * wide + 1) * 0.25); u = at.x / 2 / k; v = at.y / 2 / k; }
    return { x: (u + 0.5) * w, y: (0.5 - v) * h, w: size / k, flat: { x: (at.x / 2 + 0.5) * w, y: (0.5 - at.y / 2) * h, w: size }, dark: THREE.MathUtils.smoothstep(1.25 - Math.hypot(u * wide * 0.9, v) * 1.35, 0, 1.05) };
  }

  // el gorro 3d queda debajo del encabezado y no puede volar sobre el logo, asi que le tomo fotos mientras se endereza y lo que viaja son esas
  const sheet = new ImageData(new Uint8ClampedArray(pixels.buffer), SHOT), first = new THREE.Quaternion(), last = new THREE.Quaternion(), ray = V3();
  let ready = false, drawn = -1;
  function shoot(stand, lens) {
    const target = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(), visible = hat.visible;
    renderer.getClearColor(clear);
    renderer.setClearColor(0, 0);
    hat.visible = true;
    body.scale.setScalar(1);
    sit(stand, RISE);
    const { dark } = seen(lens);
    const middle = V3().copy(at.copy(MIDDLE).multiplyScalar(hat.scale.x).applyQuaternion(hat.quaternion).add(hat.position));
    first.copy(hat.quaternion);
    ray.copy(middle).applyMatrix4(camera.matrixWorldInverse).normalize();
    last.copy(camera.quaternion).multiply(new THREE.Quaternion().setFromUnitVectors(V3(0, 0, -1), ray)).multiply(facing);
    eye.copy(camera);
    eye.layers.set(LAYER);
    for (let i = 0; i < POSES; i++) {
      hat.quaternion.slerpQuaternions(first, last, i / (POSES - 1));
      hat.position.copy(middle).sub(at.copy(MIDDLE).multiplyScalar(hat.scale.x).applyQuaternion(hat.quaternion));
      const { flat } = seen(lens), side = flat.w * ROOM;
      eye.setViewOffset(canvas.clientWidth, canvas.clientHeight, flat.x - side / 2, flat.y - side / 2, side, side);
      hat.updateMatrixWorld(true);
      develop.material.uniforms.uDark.value = mix(dark, 1.2, i / (POSES - 1));
      renderer.setRenderTarget(light); renderer.clear(); renderer.render(scene, eye);
      film.viewport.set(0, i * SHOT, SHOT, SHOT); film.scissor.copy(film.viewport);
      renderer.setRenderTarget(film); renderer.clear(); renderer.render(develop, eye);
    }
    renderer.setRenderTarget(target);
    renderer.setClearColor(clear, alpha);
    hat.visible = visible;
    const done = () => { ready = true; drawn = -1; };
    renderer.readRenderTargetPixelsAsync(film, 0, 0, SHOT, SHOT * POSES, pixels).then(done, done);
  }
  function pose(i) {
    if (i === drawn) return;
    pen.putImageData(sheet, 0, -i * SHOT);
    drawn = i;
  }

  const RISE = 0.44, LEAVE = 0.36, MEET = 0.06, FLIGHT = 1.25;
  const flight = { at: 0, speed: 0, up: null, far: 0, shot: false, away: false };
  function fly(p, dt, stand, lens) {
    const up = flight.up ? p > Math.min(0.2, flight.far - 0.04) : p > Math.max(0.14, Math.min(0.2, flight.far + 0.04)), turn = flight.up !== null && up !== flight.up;
    if (flight.up === null) flight.at = up ? 1 : 0;
    if (flight.away) Object.assign(flight, { at: 1, speed: 0, away: false });
    flight.far = turn ? p : Math[up ? "max" : "min"](flight.far, p);
    flight.up = up;
    if (calm) return void (flight.at = up ? 1 : 0);
    if (flight.at % 1 === 0 && (turn || (!flight.shot && since > 3))) { shoot(stand, lens); flight.shot = true; }
    flight.speed += ((up ? 1 : -1) - flight.speed) * Math.min(1, dt * 9);
    let next = THREE.MathUtils.clamp(flight.at + (flight.speed * dt) / FLIGHT, 0, 1);
    if (!ready) next = up ? Math.min(next, Math.max(flight.at, LEAVE - MEET)) : Math.max(next, Math.min(flight.at, 0.97));
    if (next % 1 === 0) flight.speed = 0;
    flight.at = next;
  }
  function travel(k, stand, lens) {
    const home = { x: small.offsetLeft + small.offsetWidth / 2, y: small.offsetTop + small.offsetHeight / 2, w: small.offsetWidth };
    pose(Math.round(ease2(band(k, LEAVE, 0.8)) * (POSES - 1)));
    if (k <= LEAVE) Object.assign(box, seen(lens));
    else {
      sit(stand, 0); const from = seen(lens); sit(stand, RISE); const a = seen(lens), push = (1 - LEAVE) / (3 * LEAVE);
      const s = band(k, LEAVE, 1), q = s + s * s - s * s * s, r = 1 - q, c = [r * r * r, 3 * r * r * q, 3 * r * q * q, q * q * q];
      const x = [a.x, a.x + (a.x - from.x) * push, home.x + 2, home.x], y = [a.y, a.y + (a.y - from.y) * push, home.y - home.w * 0.6, home.y];
      box.x = c.reduce((sum, n, i) => sum + n * x[i], 0);
      box.y = c.reduce((sum, n, i) => sum + n * y[i], 0);
      box.w = a.w * Math.pow(home.w / a.w, ease2(band(q, 0, 0.94)));
    }
    small.style.transform = `translate(${box.x - home.x}px, ${box.y - home.y}px) scale(${box.w / home.w})`;
  }

  const swing = { x: 0, y: 0, vx: 0, vy: 0, yaw: 0, high: 0 };
  let since = calm ? 9 : 0, shown = 0;
  function update(p, t, dt, { risen, stand, lens }) {
    if (risen > 0.985 || p > 0.12) since += dt; else if (risen < 0.5 && !calm) since = 0;
    fly(p, dt, stand, lens);
    const k = flight.at, drop = band(since, 0.1, 0.62), after = Math.max(0, since - 0.62), squash = drop < 1 ? 0 : Math.exp(-after * 6) * Math.cos(after * 21);
    const on = since > 0.1, climb = band(k, 0, LEAVE);
    hat.visible = on && k < LEAVE;
    shade.visible = hat.visible && climb < 0.6 && T.visible;
    shade.material.uniforms.uK.value = drop * drop * drop * (1 - band(climb, 0, 0.5));
    photo.style.opacity = calm ? 0 : band(k, LEAVE - MEET, LEAVE - 0.02) * (1 - band(k, 0.88, 0.96));
    final.style.opacity = calm ? k : band(k, 0.72, 0.88);
    if (hat.visible) {
      sit(stand, RISE * climb * climb * (2 - climb) + (1 - drop * drop) * 2.4);
      body.scale.set(1 + squash * 0.1, 1 - squash * 0.2, 1 + squash * 0.1);
      swing.vx += (-swing.x * 46 - swing.vx * 5 - (stand.rotation.y - swing.yaw) * 260) * dt;
      swing.vy += (-swing.y * 60 - swing.vy * 5.5 - (hat.position.y - swing.high) * 160) * dt;
      swing.yaw = stand.rotation.y; swing.high = hat.position.y;
      swing.x += swing.vx * dt; swing.y += swing.vy * dt;
      const reach = shared.uSway.value.set(THREE.MathUtils.clamp(swing.x, -0.35, 0.35), THREE.MathUtils.clamp(swing.y, -0.12, 0.55), Math.abs(swing.x) * 0.3);
      ball.position.copy(hang).add(reach);
    }
    if (k > LEAVE - MEET && k < 1 && !calm) travel(k, stand, lens);
    else small.style.transform = "";
    shown += ((since > 0.3 ? 1 : 0) - shown) * Math.min(1, dt * 0.7);
    snow.visible = !calm && p < 0.42 && shown > 0.01;
    Object.assign(snow.material.uniforms.uTime, { value: t });
    snow.material.uniforms.uShow.value = shown * (1 - ease2(band(p, 0.08, 0.4)));
    snow.material.uniforms.uWind.value = Math.sin(t * 0.13) * 0.35 + 0.15;
  }
  return { update, leave: () => { flight.away = true; }, parts: [hat, shade, snow, develop] };
}
