import * as THREE from "./vendor/three-r170.js?v=20";
import { asset, loadBytes } from "./kit.js?v=20";
import { FLOOR_Y, FRAME, R, ROWH, SPLIT, TW } from "./hall.js?v=20";

// four blocks where the wall has one tile, any bigger and the emblem stops being readable
export const BLOCK = { w: TW / 2, h: ROWH / 4 };
const ROWS = Math.round(FRAME.h / BLOCK.h), MOST = 104;
export const MIDDLE = FLOOR_Y + FRAME.h / 2;

// the emblem of skell comes as half a relief, places, heights, normals and triangles in a row, and its other half is the mirror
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
  g.userData.top = top;
  return g;
}
let emblem = null, print = null;
export const loadEmblem = () => (emblem ||= loadBytes(asset(document.querySelector('meta[name="take-skell"]')?.content || "skell.bin")).then(relief));
// what a wall feels when that emblem is pressed into it: which way each point leans and how far it comes out
const pressEmblem = (renderer) => (print ||= loadEmblem().then((g) => {
  const target = new THREE.WebGLRenderTarget(128, 128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: true });
  const material = new THREE.ShaderMaterial({ vertexShader: `varying vec4 vOut; void main(){ vOut = vec4(normal.xy, position.z/${g.userData.top.toFixed(5)}, 1.0); gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }`, fragmentShader: "varying vec4 vOut; void main(){ gl_FragColor = vOut; }" });
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-0.6, 0.6, 0.6, -0.6, 0.1, 4), prev = renderer.getRenderTarget(), was = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  scene.add(new THREE.Mesh(g, material)); camera.position.z = 2;
  renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);
  renderer.setRenderTarget(prev); renderer.setClearColor(was, alpha); material.dispose();
  return target.texture;
}));

const HEIGHT = `
  uniform sampler2D tPrint; uniform vec3 uBox; uniform float uRise;
  float roll(vec2 c){ uvec2 q = uvec2(ivec2(floor(c)) + 512); uint h = q.x*1597334677u ^ q.y*3812015801u; h = (h ^ (h >> 15))*2246822519u; h ^= h >> 13; return float(h & 65535u)/65535.0; }
  // x and y lean, z height, w whether this block belongs to the emblem
  vec4 pressed(vec2 cell){
    vec2 q = ((floor(cell) + 0.5)*vec2(${BLOCK.w.toFixed(5)}, ${BLOCK.h.toFixed(5)}) - uBox.xy)/(uBox.z*1.2) + 0.5;
    if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return vec4(0.0);
    vec4 t = textureLod(tPrint, q, 2.0); float on = step(0.46, t.a);
    return vec4(t.xyz/max(t.a, 0.01)*on, on);
  }
  float out_(vec4 p, vec2 cell){ return mix(roll(cell)*0.1, 0.22 + p.z*1.15, p.w*uRise); }`;

// the last wall of skell and the first thing in the games are this same mesh. at rest it is a wall with the emblem pressed into it,
// and in flight every block turns over and lands as a piece of a screen
export function createBlocks({ renderer, hall, blank, lite }) {
  const none = new THREE.Matrix4(), own = {
    uK: { value: 0 }, uTo: { value: none }, uTurn: { value: 0 }, uMid: { value: 0 }, uGrid: { value: new THREE.Vector3(1, ROWS, 1) }, uBack: { value: 0 },
    tPrint: { value: blank }, uBox: { value: new THREE.Vector3(0, 0, 8) }, uRise: { value: 1 }, uFront: { value: 99 }, tEnv: { value: hall.envMap }, uSun: { value: new THREE.Vector3(SUN.x, SUN.y, SUN.z) },
    tMap: { value: blank }, uTex: { value: 1.78 }, uLift: { value: 1 }, uGain: { value: 1 }, uAspect: { value: 1.78 }, uSize: { value: new THREE.Vector3(1, 1, 0.3) }, uBend: { value: 0 }, uR: { value: 7 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: own,
    vertexShader: `
      attribute vec2 aCell; uniform float uK, uTurn, uMid, uBend, uR, uFront, uBack; uniform mat4 uTo; uniform vec3 uGrid, uSize;
      varying vec2 vCell, vScreen, vLean; varying vec3 vFace, vN, vW; varying float vK, vShade, vOut, vOn, vRoll;
      const float PI = 3.14159265;
      ${HEIGHT}
      void main(){
        float s = uGrid.z, cols = uGrid.x, rows = uGrid.y, th = aCell.x*${((Math.PI * 2) / (SPLIT * 2)).toFixed(6)}, r = ${R.toFixed(1)}*s;
        vec2 cell = vec2(${BLOCK.w.toFixed(5)}, ${BLOCK.h.toFixed(5)})*s, to = uSize.xy/vec2(cols, rows), rnd = vec2(roll(aCell), roll(aCell.yx + 77.0));
        vec4 print = pressed(aCell); vOn = print.w*uRise; vLean = print.xy; vRoll = rnd.y;
        float far_ = length(aCell/vec2(cols, rows)*vec2(1.5, 1.0));
        float k = clamp((uK*1.62 - far_*0.52 - rnd.x*0.1)/0.5, 0.0, 1.0), e = k*k*(3.0 - 2.0*k), air = sin(PI*k);
        // a ring runs out from where the emblem went in, and each block turns up as it goes by
        float ring = uFront - length(aCell*vec2(${BLOCK.w.toFixed(5)}, ${BLOCK.h.toFixed(5)})) - rnd.x*0.35, born = smoothstep(0.0, 1.0, ring);
        vK = k; vOut = out_(print, aCell)*smoothstep(0.5, 3.6, ring) + 0.5*exp(-pow((ring - 0.9)/0.8, 2.0))*(1.0 - k);
        vec3 from = vec3(sin(th)*r, uMid + aCell.y*cell.y, uBack - cos(th)*r), n0 = vec3(-sin(th), 0.0, cos(th));
        from += n0*vOut*s*(1.0 - smoothstep(0.0, 0.4, k));
        float x = aCell.x*to.x, bend = max(uBend, 0.0001), rr = uR/bend, a = x/rr;
        vec3 there = (uTo*vec4(sin(a)*rr, aCell.y*to.y, cos(a)*rr - rr, 1.0)).xyz;
        float yaw = mix(-th, a + uTurn, e), flip = PI*smoothstep(0.12, 0.86, k) - (1.0 - born)*PI*0.5;
        float deep = mix(mix((1.5 + vOut)*s, cell.x*0.9, smoothstep(0.0, 0.1, k)), uSize.z, smoothstep(0.86, 1.0, k));
        vec3 v = position*vec3(mix(cell, to, e)*mix(0.965, 0.92, smoothstep(0.0, 0.1, k)*(1.0 - smoothstep(0.92, 1.0, k)))*mix(1.0, 1.0/0.965, smoothstep(0.92, 1.0, k)), deep)*born;
        float turn = air*(rnd.y - 0.5)*1.3, c = cos(flip), q = sin(flip);
        v.xy = mat2(cos(turn), sin(turn), -sin(turn), cos(turn))*v.xy; v.z -= deep*0.5*(1.0 - step(0.0001, k));
        v = vec3(v.x, v.y*c - v.z*q, v.y*q + v.z*c); v.z -= deep*0.5*step(0.0001, k);
        vec3 face = vec3(normal.x, normal.y*c - normal.z*q, normal.y*q + normal.z*c);
        v = vec3(v.x*cos(yaw) + v.z*sin(yaw), v.y, v.z*cos(yaw) - v.x*sin(yaw));
        vN = vec3(face.x*cos(yaw) + face.z*sin(yaw), face.y, face.z*cos(yaw) - face.x*sin(yaw));
        // they open like a tunnel, i go through the middle of it
        vec2 away = normalize(aCell + (rnd - 0.5)*3.0 + 0.001)*air*(0.34 + rnd.y*0.8);
        vec3 w = mix(from, there, e);
        w.x += away.x*1.3; w.y = max(w.y + away.y*mix(0.35, 1.0, step(0.0, away.y)), mix(-9.0, 0.09, smoothstep(0.02, 0.2, k)*(1.0 - smoothstep(0.8, 0.98, k))));
        w += v;
        vCell = aCell + position.xy; vScreen = vec2(aCell.x + position.x, aCell.y - position.y)/vec2(cols, rows) + 0.5;
        vFace = normal; vShade = mix(1.0, 0.3 + 0.7*abs(face.z), min(air*3.0, 1.0)); vW = w;
        gl_Position = projectionMatrix*viewMatrix*vec4(w, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D tMap; uniform samplerCube tEnv; uniform float uAspect, uTex, uLift, uGain; uniform vec3 uSun;
      varying vec2 vCell, vScreen, vLean; varying vec3 vFace, vN, vW; varying float vK, vShade, vOut, vOn, vRoll;
      ${HEIGHT}
      vec2 cover(vec2 uv, float t){ vec2 s = uAspect > t ? vec2(1.0, t/uAspect) : vec2(uAspect/t, 1.0); return (uv - 0.5)*s + 0.5; }
      // the light comes in low from one side, so what sticks out throws a shadow over its neighbours
      float reached(vec2 at, float h, vec3 l){
        vec2 step_ = l.xy/max(length(l.xy), 0.001); float climb = l.z/max(length(l.xy), 0.001), lit = 1.0;
        for (int i = 1; i <= ${lite ? 6 : 9}; i++) {
          float d = float(i)*${lite ? 0.25 : 0.17}; vec2 c = (at + step_*d)/vec2(${BLOCK.w.toFixed(5)}, ${BLOCK.h.toFixed(5)});
          lit = min(lit, 1.0 - smoothstep(0.0, 0.05, out_(pressed(c), c) - h - climb*d - 0.02));
        }
        return lit;
      }
      void main(){
        vec2 q = cover(vScreen, uTex); vec3 col, v = normalize(cameraPosition - vW), n = normalize(vN);
        if (vFace.z < -0.5) col = pow(texture2D(tMap, q).rgb, vec3(uLift))*uGain;
        else {
          bool front = vFace.z > 0.5; vec2 at = vCell*vec2(${BLOCK.w.toFixed(5)}, ${BLOCK.h.toFixed(5)});
          // every face leans the way the real emblem leans there: polished metal, seen through a grid
          vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), n) + 1e-4), lean = front ? normalize(n + (side*vLean.x + vec3(0.0, vLean.y, 0.0))*vOn*1.15 + (vRoll - 0.5)*vec3(0.05, 0.08, 0.0)) : n;
          vec3 look = reflect(-v, lean)*vec3(-1.0, 1.0, 1.0), seen = min(textureCube(tEnv, look, front ? 0.0 : 2.5).rgb, vec3(6.0)), haze = textureCube(tEnv, look, 5.0).rgb;
          vec3 to = uSun - vec3(at, vOut), l = normalize(to); float fall = 30.0/(6.0 + dot(to, to)), hit = front ? (vK < 0.2 ? mix(reached(at, vOut, l), 0.7, vK*5.0) : 0.7) : 0.4;
          float flat_ = front ? max(l.z*0.75 + dot(vLean*vOn, l.xy)*0.9, 0.0) : max(dot(vec3(vFace.xy, 0.0), l), 0.0);
          vec2 e = min(fract(vCell + 0.5), 1.0 - fract(vCell + 0.5)); float bevel = front ? smoothstep(0.0, 0.1, min(e.x, e.y)) : 1.0;
          vec3 stone = vec3(0.03, 0.032, 0.037)*(0.55 + 0.9*vRoll);
          col = stone*(0.12 + 4.2*flat_*hit*fall) + haze*0.012;
          // polished where the emblem is: sharp reflections, and enough of the soft ones for its shape to read whole
          vec3 metal = seen*(0.34 + 0.5*hit) + haze*0.16 + vec3(0.075, 0.08, 0.088) + vec3(1.0, 0.985, 0.96)*pow(max(flat_, 0.0), 2.0)*hit*fall*0.55;
          col = mix(col, metal, vOn);
          col *= 1.0 + 1.6*min(vK*6.0, 1.0)*(1.0 - vOn);
          col *= mix(0.45, 1.0, bevel)*(front ? 1.0 : 0.6);
          col = mix(col, textureLod(tMap, q, 4.0).rgb*uGain*0.34, front ? 0.0 : smoothstep(0.35, 0.7, vK));
        }
        gl_FragColor = vec4(col*vShade, 1.0);
      }`,
  });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, MOST * ROWS);
  mesh.frustumCulled = false; mesh.visible = false;
  function lay(cols, scale) {
    const cell = new Float32Array(cols * ROWS * 2);
    for (let j = 0, i = 0; j < ROWS; j++) for (let c = 0; c < cols; c++, i++) cell.set([c + 0.5 - cols / 2, j + 0.5 - ROWS / 2], i * 2);
    mesh.geometry.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 2));
    mesh.count = cols * ROWS;
    own.uGrid.value.set(cols, ROWS, scale);
  }
  // it wears the picture of whatever screen it is about to become
  const wear = (u) => ["tMap", "uTex", "uLift", "uGain", "uAspect", "uSize", "uBend", "uR"].forEach((name) => { material.uniforms[name] = u[name]; });
  const ready = pressEmblem(renderer).then((t) => { own.tPrint.value = t; }).catch((error) => console.warn("skell", error));
  return { mesh, own, lay, wear, ready };
}
// where that light stops, both rooms have to agree or the cut between them shows
export const SUN = { x: -5.2, y: 4.6, z: 3.1 };
// how tall the emblem stands on that wall, so that a phone sees all of it too
export const emblemOn = (narrow) => (narrow ? 5.7 : 8.4);
