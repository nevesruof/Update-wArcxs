import * as THREE from "./vendor/three-r170.js?v=20";
import { V3, asset, band, ease2, loadBytes, mix } from "./kit.js?v=20";

// this file is only asked for between the first of december and the sixth of january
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
  const { g, tip, neck } = cloth(await loadBytes(asset("winter/hat.bin?v=20")));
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
        // velvet is dark where you look straight at it and lights up where it turns away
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

  // no wool ball: this one is cut from the metal of the letters
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.25, 40, 24), letters[0].children[0].material), hang = V3().copy(tip).addScaledVector(V3().copy(tip).sub(neck).normalize(), 0.17);
  body.add(ball);
  scene.add(hat);

  // the letter under the hat loses some light, and what is left of it comes back a little red
  const shade = new THREE.Mesh(letters[0].children[0].geometry, new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }",
    fragmentShader: `
      uniform float uK; varying vec3 vP;
      void main(){
        float down = max(${(SEAT.y - 0.03).toFixed(3)} - vP.y, 0.0), k = uK*exp(-down*7.0)*smoothstep(0.52, 0.2, abs(vP.x - ${SEAT.x}));
        gl_FragColor = vec4(mix(vec3(1.0), vec3(0.2, 0.1, 0.1), k), 1.0);
      }`,
  }));
  letters[0].add(shade);

  const COUNT = calm ? 0 : lite ? 300 : 520, seed = new Float32Array(COUNT * 4), start = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    // most of it falls between the letters and the wall, only a few pass close to the glass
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
        // the lens is focused on the letters: what is closer than them opens up and gets thinner
        float sharp = size*k, blur = abs(1.0/far - 1.0/6.75)*projectionMatrix[1][1]*uHigh*0.055, px = sharp + blur;
        gl_PointSize = clamp(px, 1.4, uHigh*0.05);
        vSoft = blur/max(px, 0.001);
        vec2 at = gl_Position.xy/gl_Position.w;
        // nothing crosses in front of the name or of the words at the bottom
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
  // the mirror draws the same snow in a smaller picture
  const size = new THREE.Vector2();
  snow.onBeforeRender = (r) => { snow.material.uniforms.uHigh.value = r.getRenderTarget()?.height || r.getDrawingBufferSize(size).y; snow.material.uniformsNeedUpdate = true; };
  scene.add(snow);
  hall.guests.push(hat, snow);

  const small = document.getElementById("hat"), T = letters[0], turned = (x, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, 0, z)), lean = turned(0.1, -0.13), facing = turned(0.14, -0.13);
  const seat = { p: V3(), q: new THREE.Quaternion(), s: V3() }, home = { p: V3(), q: new THREE.Quaternion(), s: 0, m: V3() }, at = V3(), WIDE = 2.42, MIDDLE = V3(-0.1, 0.87, 0);
  // half of the height of the picture at one meter, and how much the lens of the page pulls a point that far from the middle
  const half = () => Math.tan((camera.fov * Math.PI) / 360), pull = (lens, wide, u, v) => (1 + lens * (u * u * wide * wide + v * v)) / (1 + lens * (wide * wide + 1) * 0.25);
  // where the little logo of the page is, seen from inside the room
  function corner(lens) {
    const h = canvas.clientHeight, wide = canvas.clientWidth / h, u = (small.offsetLeft + small.offsetWidth / 2) / canvas.clientWidth - 0.5, v = 0.5 - (small.offsetTop + small.offsetHeight / 2) / h, k = pull(lens, wide, u, v), far = 3.2;
    at.set(u * 2 * k, v * 2 * k, 0.5).unproject(camera).sub(camera.position).normalize();
    home.p.copy(camera.position).addScaledVector(at, far / at.dot(camera.getWorldDirection(home.p)));
    home.s = ((small.offsetWidth * k) / h) * 2 * half() * far / WIDE;
    home.q.copy(camera.quaternion).multiply(facing);
    home.p.sub(at.copy(MIDDLE).multiplyScalar(home.s).applyQuaternion(home.q));
  }
  // on the way to the corner the hat leaves the picture and becomes the one of the page, at the same place and size
  function follow(lens) {
    const w = canvas.clientWidth, h = canvas.clientHeight, wide = w / h;
    const middle = home.m.copy(MIDDLE).multiplyScalar(hat.scale.x).applyQuaternion(hat.quaternion).add(hat.position);
    at.copy(middle).project(camera);
    let u = at.x / 2, v = at.y / 2, k = 1;
    for (let i = 0; i < 4; i++) { k = pull(lens, wide, u, v); u = at.x / 2 / k; v = at.y / 2 / k; }
    const far = at.copy(middle).applyMatrix4(camera.matrixWorldInverse).z * -1, size = (WIDE * hat.scale.x * h) / (2 * half() * far * k * small.offsetWidth);
    small.style.transform = `translate(${(u + 0.5) * w - small.offsetLeft - small.offsetWidth / 2}px, ${(0.5 - v) * h - small.offsetTop - small.offsetHeight / 2}px) scale(${size})`;
  }

  const swing = { x: 0, y: 0, vx: 0, vy: 0, yaw: 0, high: 0 };
  let since = calm ? 9 : 0, shown = 0;
  function update(p, t, dt, { risen, lens }) {
    const fly = ease2(band(p, 0.12, 0.36));
    if (risen > 0.985 || p > 0.12) since += dt; else if (risen < 0.5 && !calm) since = 0;
    const drop = band(since, 0.1, 0.62), after = Math.max(0, since - 0.62), squash = drop < 1 ? 0 : Math.exp(-after * 6) * Math.cos(after * 21);
    const on = since > 0.1;
    document.documentElement.classList.toggle("hat-up", fly < 0.1);
    hat.visible = on && fly < 0.3;
    shade.visible = on && fly < 0.1;
    shade.material.uniforms.uK.value = drop * drop * drop * (1 - band(fly, 0, 0.08)) * 0.85;
    if (on && fly < 1) {
      T.updateWorldMatrix(true, false);
      seat.p.set(SEAT.x, SEAT.y + (1 - drop * drop) * 2.4, 0.02).applyMatrix4(T.matrixWorld);
      T.matrixWorld.decompose(at, seat.q, seat.s);
      seat.q.multiply(lean);
      if (fly > 0) corner(lens);
      hat.position.lerpVectors(seat.p, home.p, fly);
      hat.position.y += Math.sin(fly * Math.PI) * 0.22;
      hat.quaternion.slerpQuaternions(seat.q, home.q, fly);
      hat.scale.setScalar(mix(seat.s.x * SEAT.s, home.s, fly));
      if (fly > 0) follow(lens);
      body.scale.set(1 + squash * 0.1, 1 - squash * 0.2, 1 + squash * 0.1);
      // the tail is the only loose part, it arrives a little later than the rest
      swing.vx += (-swing.x * 46 - swing.vx * 5 - (T.rotation.y - swing.yaw) * 260) * dt;
      swing.vy += (-swing.y * 60 - swing.vy * 5.5 - (hat.position.y - swing.high) * 160) * dt;
      swing.yaw = T.rotation.y; swing.high = hat.position.y;
      swing.x += swing.vx * dt; swing.y += swing.vy * dt;
      const reach = shared.uSway.value.set(THREE.MathUtils.clamp(swing.x, -0.35, 0.35), THREE.MathUtils.clamp(swing.y, -0.12, 0.55), Math.abs(swing.x) * 0.3);
      ball.position.copy(hang).add(reach);
    }
    if (fly === 1) small.style.transform = "";
    shown += ((since > 0.3 ? 1 : 0) - shown) * Math.min(1, dt * 0.7);
    snow.visible = !calm && p < 0.42 && shown > 0.01;
    Object.assign(snow.material.uniforms.uTime, { value: t });
    snow.material.uniforms.uShow.value = shown * (1 - ease2(band(p, 0.08, 0.4)));
    snow.material.uniforms.uWind.value = Math.sin(t * 0.13) * 0.35 + 0.15;
  }
  return { update };
}
