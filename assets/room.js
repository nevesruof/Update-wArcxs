import * as THREE from "https://esm.sh/three@0.170.0";
import { GLTFLoader } from "https://esm.sh/three@0.170.0/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "https://esm.sh/three@0.170.0/examples/jsm/libs/meshopt_decoder.module.js";
import { Reflector } from "https://esm.sh/three@0.170.0/examples/jsm/objects/Reflector.js";
import { FullScreenQuad } from "https://esm.sh/three@0.170.0/examples/jsm/postprocessing/Pass.js";
import { createLinks, drawTerminal, terminalLine, K as INNER, CMD } from "./portal.js";

/* =====================================================================
   The room: one architectural space split into a white world and a black
   world by a single irregular line. The line is the intersection of one
   wavy "curtain" x = g(y, z) with every surface, so floor, walls, ceiling,
   corners and furniture all agree on which side they are.
   ===================================================================== */

const W = 7, D = 6, H = 4.6; // half width, half depth, height (metres)
// control grid of the curtain: rows are heights (0, H/4, H/2, 3H/4, H), columns are depths z = -6 … 6 step 2
const GRID = [
  [0.4, -2.6, -0.5, 1.2, -1.0, 0.3, 1.7],
  [2.6, -1.1, 0.7, 2.1, -0.3, 1.1, 2.5],
  [0.3, 0.6, 2.7, 0.9, -1.9, -0.5, 0.7],
  [-1.7, 3.1, 1.3, -2.3, 0.5, 2.3, -0.5],
  [0.9, 2.1, -3.1, -0.7, 1.9, 0.1, -1.3],
];
const flatGrid = GRID.flat();
function cr(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
export function boundaryX(y, z) {
  const fy = Math.min(Math.max(y / H, 0), 1) * 4, fz = (Math.min(Math.max(z, -D), D) + D) / 2;
  const iy = Math.min(3, Math.floor(fy)), iz = Math.min(5, Math.floor(fz));
  const ty = fy - iy, tz = fz - iz;
  const row = (r) => { const R = GRID[Math.min(4, Math.max(0, r))]; const c = (k) => R[Math.min(6, Math.max(0, k))]; return cr(c(iz - 1), c(iz), c(iz + 1), c(iz + 2), tz); };
  return cr(row(iy - 1), row(iy), row(iy + 1), row(iy + 2), ty);
}
const GLSL_BOUNDARY = /* glsl */ `
  uniform float uGrid[35];
  float gAt(int r, int c){ r = clamp(r, 0, 4); c = clamp(c, 0, 6); return uGrid[r*7 + c]; }
  float crf(float p0, float p1, float p2, float p3, float t){ float t2=t*t, t3=t2*t; return 0.5*(2.0*p1 + (-p0+p2)*t + (2.0*p0-5.0*p1+4.0*p2-p3)*t2 + (-p0+3.0*p1-3.0*p2+p3)*t3); }
  float rowAt(int r, int iz, float tz){ return crf(gAt(r,iz-1), gAt(r,iz), gAt(r,iz+1), gAt(r,iz+2), tz); }
  float boundaryX(float y, float z){
    float fy = clamp(y/${H.toFixed(2)}, 0.0, 1.0)*4.0, fz = (clamp(z, -${D.toFixed(1)}, ${D.toFixed(1)}) + ${D.toFixed(1)})/2.0;
    int iy = int(min(3.0, floor(fy))), iz = int(min(5.0, floor(fz)));
    float ty = fy - float(iy), tz = fz - float(iz);
    return crf(rowAt(iy-1,iz,tz), rowAt(iy,iz,tz), rowAt(iy+1,iz,tz), rowAt(iy+2,iz,tz), ty);
  }
  // signed distance (approx) to the curtain: < 0 white world, > 0 black world
  float sideDist(vec3 p){
    float g = boundaryX(p.y, p.z);
    float e = 0.02;
    float gy = (boundaryX(p.y + e, p.z) - boundaryX(p.y - e, p.z))/(2.0*e);
    float gz = (boundaryX(p.y, p.z + e) - boundaryX(p.y, p.z - e))/(2.0*e);
    return (p.x - g)/sqrt(1.0 + gy*gy + gz*gz);
  }
  float hash3(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float noise3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(hash3(i), hash3(i+vec3(1,0,0)), f.x), mix(hash3(i+vec3(0,1,0)), hash3(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(hash3(i+vec3(0,0,1)), hash3(i+vec3(1,0,1)), f.x), mix(hash3(i+vec3(0,1,1)), hash3(i+vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm3(vec3 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a*noise3(p); p *= 2.03; a *= 0.5; } return v; }
  // marble: thin veins over a soft cloud, w = 0 white, 1 black
  vec3 marble(vec3 p, float w){
    float n = fbm3(p*0.55);
    float v = abs(sin((p.x*0.9 + p.z*0.6 + p.y*0.7 + n*5.5)*2.2));
    float vein = pow(1.0 - v, 40.0) + pow(1.0 - abs(sin((p.z*2.3 - p.x*0.5 + n*3.0)*4.1)), 90.0)*0.45;
    float cloud = fbm3(p*1.7 + 4.0);
    vec3 white = mix(vec3(0.9,0.895,0.885), vec3(0.94,0.935,0.925), cloud) - vec3(0.16,0.155,0.15)*vein;
    vec3 black = mix(vec3(0.016,0.016,0.018), vec3(0.028,0.028,0.031), cloud) + vec3(0.07,0.07,0.075)*vein;
    return mix(white, black, w);
  }
`;

/* ------------------------------------------------------------------ shell material: MeshStandard + boundary */
function shellMaterial({ kind = "marble", inlayGlow = 0, roughWhite = 0.32, roughBlack = 0.18, whiteTone = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0, envMapIntensity: 0.7 });
  m.userData.uniforms = { uGrid: { value: flatGrid }, uGlow: { value: inlayGlow }, uPower: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.uniforms);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld;")
      .replace("#include <fog_vertex>", "#include <fog_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vWorld;\nuniform float uGlow; uniform float uPower;\n${GLSL_BOUNDARY}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float sd = sideDist(vWorld);
        float side = smoothstep(-0.004, 0.004, sd);
        float inlay = 1.0 - smoothstep(0.012, 0.016, abs(sd));
        ${kind === "concrete"
          ? "vec3 base = mix(vec3(0.82,0.81,0.79)*(0.92 + 0.12*fbm3(vWorld*3.0)), vec3(0.03,0.03,0.032)*(0.8 + 0.4*fbm3(vWorld*3.0)), side);"
          : "vec3 base = marble(vWorld, side);"}
        base *= mix(${whiteTone.toFixed(3)}, 1.0, side);
        diffuseColor.rgb = mix(base, vec3(0.78,0.8,0.83), inlay);
        // soft occlusion where the floor meets the walls and in the corners
        float ao = 1.0 - 0.28*exp(-(vWorld.y)*3.0);
        ao *= 1.0 - 0.32*exp(-(${W.toFixed(2)} - abs(vWorld.x))*2.2) - 0.22*exp(-(${D.toFixed(2)} + vWorld.z)*2.2) - 0.18*exp(-(${H.toFixed(2)} - vWorld.y)*2.0);
        diffuseColor.rgb *= clamp(ao, 0.35, 1.0);`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(${roughWhite.toFixed(2)}, ${roughBlack.toFixed(2)}, side), 0.22, inlay);`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\nmetalnessFactor = mix(0.0, 1.0, inlay);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.98, 0.95)*inlay*uGlow*uPower*3.2;`);
  };
  return m;
}

/* ------------------------------------------------------------------ floor: planar reflection + marble + light pools */
const FloorShader = {
  name: "TakeFloor",
  uniforms: {
    color: { value: new THREE.Color(1, 1, 1) }, tDiffuse: { value: null }, textureMatrix: { value: null },
    uGrid: { value: flatGrid }, uPower: { value: 0 }, uReflect: { value: 1 }, tShadow: { value: null }, uShadowBox: { value: new THREE.Vector4(0, 0, 1, 1) },
    uSpots: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uCam: { value: new THREE.Vector3() },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWorld;
    void main(){ vUv = textureMatrix*vec4(position, 1.0); vWorld = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color; uniform sampler2D tDiffuse, tShadow; uniform float uPower, uReflect; uniform vec4 uShadowBox; uniform vec4 uSpots[4]; uniform vec3 uCam;
    varying vec4 vUv; varying vec3 vWorld;
    ${GLSL_BOUNDARY}
    void main(){
      vec3 p = vWorld;
      float sd = sideDist(vec3(p.x, 0.0, p.z));
      float side = smoothstep(-0.004, 0.004, sd);
      float inlay = 1.0 - smoothstep(0.014, 0.019, abs(sd));
      vec3 base = marble(p*vec3(1.0,1.0,1.0), side);
      // light: the white world bathes in soft cove light, the black world lives in pools under the spots
      vec3 L = mix(vec3(0.8,0.79,0.77), vec3(0.06,0.06,0.065), side)*uPower;
      for (int i = 0; i < 4; i++){
        vec4 s = uSpots[i];
        float d = length(p.xz - s.xy);
        L += vec3(1.0,0.97,0.92)*s.w*exp(-d*d/(s.z*s.z))*uPower;
      }
      float wall = min(${W.toFixed(2)} - abs(p.x), ${D.toFixed(2)} - abs(p.z));
      L *= 1.0 - 0.35*exp(-wall*2.4);
      vec3 col = base*L;
      // contact shadow of the car
      vec2 su = (p.xz - uShadowBox.xy)/uShadowBox.zw + 0.5;
      if (su.x > 0.0 && su.x < 1.0 && su.y > 0.0 && su.y < 1.0) col *= 1.0 - texture2D(tShadow, su).r*0.88;
      // reflection: polished stone, the black side mirrors more
      vec3 V = normalize(uCam - p);
      float fres = 0.04 + 0.96*pow(1.0 - max(V.y, 0.0), 5.0);
      float rr = length(p.xz - vec2(0.1, -0.6));
      float disc = 1.0 - smoothstep(3.22, 3.235, rr);
      float k = mix(0.16, 0.42, side) + fres*0.35 + disc*mix(0.14, 0.08, side);
      vec2 jitter = (vec2(fbm3(p*6.0), fbm3(p*6.0 + 3.1)) - 0.5)*0.012;
      vec3 r = vec3(0.0);
      r += texture2DProj(tDiffuse, vUv + vec4(jitter*vUv.w, 0.0, 0.0)).rgb*0.4;
      r += texture2DProj(tDiffuse, vUv + vec4((jitter + vec2(0.004,0.0))*vUv.w, 0.0, 0.0)).rgb*0.15;
      r += texture2DProj(tDiffuse, vUv + vec4((jitter - vec2(0.004,0.0))*vUv.w, 0.0, 0.0)).rgb*0.15;
      r += texture2DProj(tDiffuse, vUv + vec4((jitter + vec2(0.0,0.005))*vUv.w, 0.0, 0.0)).rgb*0.15;
      r += texture2DProj(tDiffuse, vUv + vec4((jitter - vec2(0.0,0.005))*vUv.w, 0.0, 0.0)).rgb*0.15;
      col = mix(col, col + r, k*uReflect);
      col = mix(col, vec3(0.6,0.62,0.66)*(0.25 + uPower) + r*0.6*uReflect, inlay);
      col *= 1.0 - 0.75*exp(-pow((rr - 3.245)/0.012, 2.0));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/* ------------------------------------------------------------------ helpers */
function rbox(w, h, d, r = 0.01, s = 3) {
  // rounded box via BoxGeometry + spherify of the corners
  const g = new THREE.BoxGeometry(w, h, d, s * 2, s * 2, s * 2);
  const p = g.attributes.position, v = new THREE.Vector3();
  const hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const c = new THREE.Vector3(Math.max(-hw, Math.min(hw, v.x)), Math.max(-hh, Math.min(hh, v.y)), Math.max(-hd, Math.min(hd, v.z)));
    const n = v.clone().sub(c);
    if (n.lengthSq() > 0) v.copy(c).add(n.normalize().multiplyScalar(r));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
function canvasTex(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.userData.redraw = (...a) => { draw(c.getContext("2d"), c, ...a); t.needsUpdate = true; };
  t.userData.redraw();
  return t;
}

/* =====================================================================
   createRoom
   ===================================================================== */
const TUNE = { key: 46, rim: 34, logo: 14, pool: 0.08, paint: 0.25, paintMetal: 0.72, paintRough: 0.34, carEnv: 0.85, plinthWhite: 0.46, dimWhite: 0.42 };
export function createRoom({ renderer, coarse, software, calm, markGeometry, links, rows, mail, timezone, place, onLetter, carUrl, carData = null, skellImage, cue = () => {} }) {
  const lite = coarse || software;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 60);
  const hot = []; // interactive meshes
  const powerList = []; // [light, base, delay]
  const addLight = (l, base, delay) => { l.intensity = 0; powerList.push([l, base, delay]); scene.add(l); return l; };

  /* ---------------- shell */
  const walls = shellMaterial({ kind: "marble", roughBlack: 0.26 });
  const ceilMat = shellMaterial({ kind: "concrete", inlayGlow: 1, roughWhite: 0.9, roughBlack: 0.85 });
  const floorRT = Math.round((lite ? 256 : 1024));
  const floor = new Reflector(new THREE.PlaneGeometry(W * 2, D * 2), { textureWidth: floorRT, textureHeight: floorRT, clipBias: 0.003, shader: FloorShader });
  floor.rotation.x = -Math.PI / 2;
  floor.material.uniforms.uGrid.value = flatGrid;
  floor.material.uniforms.uReflect.value = lite ? 0 : 1;
  if (lite) floor.onBeforeRender = () => {};
  scene.add(floor);

  const shell = new THREE.Group();
  scene.add(shell);
  const plane = (w, h, mat, pos, rot) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 1, 1), mat); m.position.set(...pos); m.rotation.set(...rot); m.receiveShadow = true; shell.add(m); return m; };
  plane(W * 2, H, walls, [0, H / 2, -D], [0, 0, 0]);                 // back
  plane(W * 2, H, walls, [0, H / 2, D], [0, Math.PI, 0]);            // front
  plane(D * 2, H, walls, [-W, H / 2, 0], [0, Math.PI / 2, 0]);        // left
  // right wall with an integrated niche (z from -3.4 to 0.4, y from 0.6 to 3.0, depth 0.5)
  const NZ0 = -3.4, NZ1 = 0.4, NY0 = 0.62, NY1 = 3.0, ND = 0.5;
  plane(NZ0 + D, H, walls, [W, H / 2, (-D + NZ0) / 2], [0, -Math.PI / 2, 0]);
  plane(D - NZ1, H, walls, [W, H / 2, (NZ1 + D) / 2], [0, -Math.PI / 2, 0]);
  plane(NZ1 - NZ0, NY0, walls, [W, NY0 / 2, (NZ0 + NZ1) / 2], [0, -Math.PI / 2, 0]);
  plane(NZ1 - NZ0, H - NY1, walls, [W, (NY1 + H) / 2, (NZ0 + NZ1) / 2], [0, -Math.PI / 2, 0]);
  const nicheMat = new THREE.MeshStandardMaterial({ color: 0x08090a, roughness: 0.38, metalness: 0.6, envMapIntensity: 0.6 });
  const nb = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), nicheMat); m.position.set(x, y, z); m.receiveShadow = m.castShadow = !lite; shell.add(m); return m; };
  nb(0.02, NY1 - NY0, NZ1 - NZ0, W + ND, (NY0 + NY1) / 2, (NZ0 + NZ1) / 2);            // back of niche
  nb(ND, 0.02, NZ1 - NZ0, W + ND / 2, NY0, (NZ0 + NZ1) / 2);                            // bottom
  nb(ND, 0.02, NZ1 - NZ0, W + ND / 2, NY1, (NZ0 + NZ1) / 2);                            // top
  nb(ND, NY1 - NY0, 0.02, W + ND / 2, (NY0 + NY1) / 2, NZ0);                            // sides
  nb(ND, NY1 - NY0, 0.02, W + ND / 2, (NY0 + NY1) / 2, NZ1);
  const shelfY = [1.38, 2.18];
  shelfY.forEach((y) => nb(ND - 0.04, 0.025, NZ1 - NZ0 - 0.04, W + ND / 2, y, (NZ0 + NZ1) / 2));
  // warm backlight strips along the top of each compartment
  const strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.86, 0.68) });
  strip.userData.base = strip.color.clone();
  [NY0 + 0.02, ...shelfY].forEach((y, i) => {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.012, NZ1 - NZ0 - 0.1), strip);
    s.position.set(W + ND - 0.02, (i === 0 ? shelfY[0] : i === 1 ? shelfY[1] : NY1) - 0.03, (NZ0 + NZ1) / 2);
    shell.add(s);
  });
  const ceil = plane(W * 2, D * 2, ceilMat, [0, H, 0], [Math.PI / 2, 0, 0]);
  // ceiling cove along the white wall: a recessed light slot
  const coveMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.99, 0.97) });
  const cove = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, D * 2 - 0.4), coveMat);
  cove.position.set(-W + 0.35, H - 0.01, 0);
  shell.add(cove);

  /* ---------------- plinth under the car: half white, half black like everything else */
  const plinthMat = shellMaterial({ kind: "marble", roughWhite: 0.42, roughBlack: 0.14, whiteTone: TUNE.plinthWhite });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.3, 0.06, 96, 1), plinthMat);
  plinth.position.set(0.1, 0.03, -0.6);
  plinth.receiveShadow = !lite;
  plinth.visible = false; // the platform is inlaid in the floor instead, so the car keeps its reflection
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.26, 0.006, 6, 160), new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.25 }));
  ring.rotation.x = Math.PI / 2; ring.position.set(0.1, 0.0, -0.6); ring.scale.z = 0.4;
  scene.add(ring);

  /* ---------------- the mark: a chrome sculpture standing off the back wall, across the line */
  const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.06, envMapIntensity: 1.4 });
  let sculpture = null;
  if (markGeometry) {
    sculpture = new THREE.Mesh(markGeometry, chrome);
    sculpture.scale.setScalar(0.95);
    sculpture.position.set(boundaryX(2.55, -D) + 0.15, 2.55, -D + 0.32);
    sculpture.rotation.set(0, 0, 0);
    sculpture.castShadow = !lite;
    scene.add(sculpture);
    const pinMat = new THREE.MeshStandardMaterial({ color: 0x9ea3a8, metalness: 1, roughness: 0.3 });
    [[-0.35, 0.25], [0.4, -0.2], [0.05, 0.05]].forEach(([dx, dy]) => {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 12), pinMat);
      pin.rotation.x = Math.PI / 2;
      pin.position.set(sculpture.position.x + dx * 0.95, sculpture.position.y + dy * 0.95, -D + 0.15);
      scene.add(pin);
    });
  }

  /* ---------------- the desk: white marble slab cantilevered from the white wall */
  const deskMat = shellMaterial({ kind: "marble", roughWhite: 0.18, roughBlack: 0.15 });
  const desk = new THREE.Mesh(rbox(0.78, 0.06, 2.6, 0.012), deskMat);
  const DX = -W + 0.39, DY = 0.74, DZ = -1.9;
  desk.position.set(DX, DY, DZ);
  desk.castShadow = desk.receiveShadow = !lite;
  scene.add(desk);
  const steel = new THREE.MeshStandardMaterial({ color: 0xd8dbe0, metalness: 1, roughness: 0.18 });
  const deskEdge = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.062, 2.6), steel);
  deskEdge.position.set(DX + 0.39, DY, DZ);
  scene.add(deskEdge);
  // monitor: thin slab on a chrome arm, angled toward the room
  const mon = new THREE.Group();
  const bezel = new THREE.Mesh(rbox(0.012, 0.42, 0.92, 0.004), new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.35, metalness: 0.4 }));
  const term = canvasTex(1024, 470, (g, c, hover = -1, typed = "") => drawTerminal(g, c, links, hover, typed));
  // the glass: shows the terminal canvas from afar, and once the visitor walks up to it, the space behind it (a portal)
  const screenMat = new THREE.ShaderMaterial({
    uniforms: { tTerm: { value: term }, tPortal: { value: null }, uMix: { value: 0 }, uSub: { value: 0 }, uGlass: { value: 0.2 }, uRes: { value: new THREE.Vector2(1, 1) }, tEnv: { value: null } },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vWorld; varying vec3 vN;
      void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position, 1.0); vWorld = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tTerm, tPortal; uniform samplerCube tEnv; uniform float uMix, uSub, uGlass; uniform vec2 uRes;
      varying vec2 vUv; varying vec3 vWorld; varying vec3 vN;
      void main(){
        vec3 term = texture2D(tTerm, vUv).rgb*1.3;
        vec3 col = uMix > 0.5 ? texture2D(tPortal, gl_FragCoord.xy/uRes).rgb : term;
        // up close the glass shows what it is made of: stripes of red, green and blue
        vec2 cell = vUv*vec2(640.0, 291.0);
        float px = 1.0/max(fwidth(cell.x), 1e-5);
        float vis = smoothstep(2.2, 5.5, px)*uSub;
        vec2 f = fract(cell);
        float sx = f.x*3.0;
        vec3 mask = vec3(smoothstep(0.05, 0.2, sx)*smoothstep(0.95, 0.8, sx), smoothstep(1.05, 1.2, sx)*smoothstep(1.95, 1.8, sx), smoothstep(2.05, 2.2, sx)*smoothstep(2.95, 2.8, sx));
        mask *= smoothstep(0.02, 0.12, f.y)*smoothstep(0.98, 0.88, f.y);
        col = mix(col, (col + 0.004)*mask*3.6, vis);
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 N = normalize(vN);
        float fres = 0.035 + 0.965*pow(1.0 - max(dot(V, N), 0.0), 5.0);
        vec3 r = reflect(-V, N);
        col += textureCube(tEnv, vec3(-r.x, r.yz)).rgb*fres*uGlass;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.4), screenMat);
  screen.rotation.y = Math.PI / 2;
  screen.position.x = 0.0072;
  screen.userData = { kind: "terminal" };
  hot.push(screen);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 12), steel);
  arm.position.set(-0.05, -0.26, 0);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.012, 32), steel);
  foot.position.set(-0.05, -0.43, 0);
  mon.add(bezel, screen, arm, foot);
  mon.scale.setScalar(1.45);
  mon.position.set(DX - 0.04, DY + 0.66, DZ - 0.15);
  mon.rotation.y = -0.38;
  bezel.castShadow = !lite;
  scene.add(mon);
  // keyboard (aluminium, low profile) and mouse
  const kb = new THREE.Mesh(rbox(0.13, 0.014, 0.42, 0.004), new THREE.MeshStandardMaterial({ color: 0xc5c9ce, metalness: 0.9, roughness: 0.34 }));
  kb.position.set(DX + 0.14, DY + 0.037, DZ - 0.05); kb.rotation.y = -0.38;
  const keycaps = new THREE.InstancedMesh(rbox(0.016, 0.006, 0.016, 0.002, 1), new THREE.MeshStandardMaterial({ color: 0xeeeeec, roughness: 0.5 }), 6 * 22);
  const mtx = new THREE.Matrix4(); let ki = 0;
  for (let r = 0; r < 6; r++) for (let c = 0; c < 22; c++) { mtx.makeTranslation(-0.05 + r * 0.019, 0.01, -0.2 + c * 0.0185); keycaps.setMatrixAt(ki++, mtx); }
  kb.add(keycaps);
  const mouse = new THREE.Mesh(new THREE.SphereGeometry(0.035, 24, 12), new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.4 }));
  mouse.scale.set(0.9, 0.42, 1.55); mouse.position.set(DX + 0.16, DY + 0.045, DZ + 0.32);
  scene.add(kb, mouse);
  // desk clock showing the real local time
  let fmt = null;
  try { fmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: timezone }); } catch { fmt = null; }
  const clockTex = canvasTex(256, 128, (g, c) => {
    g.fillStyle = "#0a0b0c"; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#f1f3f4"; g.font = '500 46px "Geist Mono", monospace'; g.textAlign = "center";
    g.fillText(fmt ? fmt.format(new Date()).toLowerCase() : "", 128, 70);
    g.fillStyle = "#7d868e"; g.font = '400 18px "Geist Mono", monospace'; g.fillText((place || "").toLowerCase(), 128, 104);
  });
  const clock = new THREE.Group();
  const cbody = new THREE.Mesh(rbox(0.07, 0.07, 0.14, 0.01), new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.25, metalness: 0.5 }));
  const cface = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.06), new THREE.MeshBasicMaterial({ map: clockTex, toneMapped: false }));
  cface.rotation.y = Math.PI / 2; cface.position.x = 0.0352;
  clock.add(cbody, cface);
  clock.position.set(DX + 0.12, DY + 0.065, DZ - 0.78); clock.rotation.y = -0.2;
  cbody.userData = cface.userData = { kind: "clock" };
  hot.push(cbody, cface);
  scene.add(clock);
  setInterval(() => clockTex.userData.redraw(), 30000);
  // the letter: a sealed envelope on the corner of the desk
  const env = new THREE.Group();
  const paper = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.004, 0.24), new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.85 }));
  const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.004, 24), new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.4 }));
  seal.position.y = 0.004;
  env.add(paper, seal);
  env.position.set(DX + 0.2, DY + 0.033, DZ + 0.95); env.rotation.y = 0.3;
  paper.userData = seal.userData = { kind: "letter" };
  hot.push(paper, seal);
  scene.add(env);
  // chair: cantilevered chrome tube frame and a white leather shell
  const chair = new THREE.Group();
  const tube = new THREE.CatmullRomCurve3([[0, 0.02, 0.26], [0, 0.02, -0.22], [0, 0.06, -0.26], [0, 0.44, -0.2], [0, 0.46, 0.2], [0, 0.92, 0.28]].map((v) => new THREE.Vector3(...v)));
  [-0.22, 0.22].forEach((x) => { const t = new THREE.Mesh(new THREE.TubeGeometry(tube, 64, 0.011, 10), steel); t.position.x = x; chair.add(t); });
  const leather = new THREE.MeshStandardMaterial({ color: 0xf1f0ec, roughness: 0.55 });
  const seat = new THREE.Mesh(rbox(0.5, 0.06, 0.46, 0.025), leather); seat.position.set(0, 0.48, 0);
  const back = new THREE.Mesh(rbox(0.48, 0.42, 0.05, 0.022), leather); back.position.set(0, 0.74, 0.24); back.rotation.x = -0.12;
  chair.add(seat, back);
  chair.position.set(DX + 1.0, 0, DZ + 1.2); chair.rotation.y = -Math.PI / 2 - 0.85;
  chair.traverse((o) => { if (o.isMesh) o.castShadow = !lite; });
  scene.add(chair);
  // one shelf above the desk with the Skell visual framed in glass
  const frameTex = skellImage ? new THREE.TextureLoader().load(skellImage, (t) => { t.colorSpace = THREE.SRGBColorSpace; }) : null;
  const frame = new THREE.Group();
  const fback = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.62, 1.04), new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.6 }));
  const fimg = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.506), new THREE.MeshStandardMaterial({ map: frameTex, roughness: 0.5 }));
  fimg.rotation.y = Math.PI / 2; fimg.position.x = 0.0105;
  const fglass = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.6), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transmission: 1, thickness: 0.01, ior: 1.5, envMapIntensity: 0.8 }));
  fglass.rotation.y = Math.PI / 2; fglass.position.x = 0.016;
  frame.add(fback, fimg, fglass);
  frame.position.set(-W + 0.012, 2.05, DZ - 0.1);
  scene.add(frame);

  /* ---------------- the niche on the black side: miniatures and objects */
  const nicheObjects = new THREE.Group();
  scene.add(nicheObjects);
  const chromeDark = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08, envMapIntensity: 1.2 });
  const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.11, 0.032, 200, 24, 2, 3), chromeDark);
  knot.position.set(W + 0.24, shelfY[1] + 0.2, -2.7);
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.13, 48, 24), chromeDark);
  sphere.position.set(W + 0.24, NY0 + 0.15, -0.3);
  const prism = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.38, 3, 1), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transmission: 1, thickness: 0.3, ior: 1.6, dispersion: 6, envMapIntensity: 1.2 }));
  prism.position.set(W + 0.24, shelfY[0] + 0.2, -0.25);
  // pixel blocks: a small stack of voxel cubes (an original texture, a nod to block games)
  const px = canvasTex(64, 64, (g) => {
    const pal = ["#2f6b2a", "#3a7d31", "#4b8f3a", "#5a4632", "#6b5238", "#7a6044"];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const top = y < 4 || (y < 6 && (x * 7 + y * 3) % 5 === 0);
      g.fillStyle = pal[(top ? 0 : 3) + ((x * 13 + y * 7) % 3)];
      g.fillRect(x * 4, y * 4, 4, 4);
    }
  });
  px.magFilter = THREE.NearestFilter; px.minFilter = THREE.NearestFilter; px.generateMipmaps = false;
  const blockMat = new THREE.MeshStandardMaterial({ map: px, roughness: 0.85 });
  [[0, 0, 0], [0.13, 0, 0.02], [0.06, 0.12, 0.01]].forEach(([dx, dy, dz]) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), blockMat);
    b.position.set(W + 0.18 + dz, NY0 + 0.07 + dy, -2.9 + dx);
    nicheObjects.add(b);
  });
  nicheObjects.add(knot, sphere, prism);
  nicheObjects.traverse((o) => { if (o.isMesh) o.castShadow = !lite; });

  /* ---------------- lights */
  scene.add(new THREE.HemisphereLight(0xffffff, 0x101012, 0.0));
  const hemi = addLight(new THREE.HemisphereLight(0xf4f2ee, 0x0c0c0e, 1), 0.5, 0.05);
  const whiteFill = addLight(new THREE.DirectionalLight(0xfffaf2, 1), 0.65, 0.08);
  whiteFill.position.set(-3, 2.5, 7); whiteFill.target.position.set(-4, 1, -3); scene.add(whiteFill.target);
  const whiteKey = addLight(new THREE.DirectionalLight(0xfff6ea, 1), 1.25, 0.0);
  whiteKey.position.set(-6, 4.4, 3); whiteKey.target.position.set(-2, 0, -1); scene.add(whiteKey.target);
  const carKey = addLight(new THREE.SpotLight(0xfff4e6, 1, 14, 0.5, 0.9, 1.4), TUNE.key, 0.25);
  carKey.position.set(-1.6, H - 0.05, 1.4); carKey.target.position.set(0, 0.4, -0.6); scene.add(carKey.target);
  if (!lite) { carKey.castShadow = true; carKey.shadow.mapSize.set(1024, 1024); carKey.shadow.bias = -0.0004; carKey.shadow.radius = 4; carKey.shadow.camera.near = 0.5; carKey.shadow.camera.far = 12; }
  // the car and its key light never move: the shadow map is redrawn now and then (for the slow sway of the sculpture), not every frame
  carKey.shadow.autoUpdate = false;
  carKey.shadow.needsUpdate = true;
  let shadowTick = 0;
  const carRim = addLight(new THREE.SpotLight(0xdfe8ff, 1, 14, 0.42, 0.9, 1.4), TUNE.rim, 0.35);
  carRim.position.set(2.4, H - 0.05, -3.2); carRim.target.position.set(0, 0.5, -0.6); scene.add(carRim.target);
  const logoLight = addLight(new THREE.SpotLight(0xffffff, 1, 8, 0.4, 0.8, 1.5), TUNE.logo, 0.5);
  logoLight.position.set(0.2, H - 0.05, -D + 1.6); logoLight.target.position.set(sculpture ? sculpture.position.x : 0, 2.5, -D); scene.add(logoLight.target);
  const nicheLight = addLight(new THREE.PointLight(0xffd9b0, 1, 4.5, 1.4), lite ? 3 : 9, 0.6);
  const nicheLight2 = addLight(new THREE.PointLight(0xffd9b0, 1, 3.5, 1.4), lite ? 0 : 5, 0.65);
  nicheLight2.position.set(W + 0.1, 1.0, -2.6);
  nicheLight.position.set(W + 0.1, 2.1, -1.5);
  const spotsUniform = floor.material.uniforms.uSpots.value;

  /* ---------------- car */
  const car = new THREE.Group();
  scene.add(car);
  const shadowRT = new THREE.WebGLRenderTarget(512, 512);
  const shadowBox = new THREE.Vector4(0.1, -0.6, 3.2, 5.6);
  floor.material.uniforms.tShadow.value = shadowRT.texture;
  floor.material.uniforms.uShadowBox.value.copy(shadowBox);
  let carReady = false, carReadyAt = 0;
  const minis = [];
  async function loadCar() {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    let gltf;
    // the file may already be on its way (fetched during the entrance); otherwise it is fetched now
    const early = carData ? await carData : null;
    if (/\.txt$/.test(carUrl)) {
      const raw = atob((typeof early === "string" ? early : await (await fetch(carUrl)).text()).trim());
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      gltf = await loader.parseAsync(bytes.buffer, "");
    } else if (early instanceof ArrayBuffer) gltf = await loader.parseAsync(early, carUrl.replace(/[^/]*$/, ""));
    else gltf = await loader.loadAsync(carUrl);
    const model = gltf.scene;
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = !lite;
      const m = o.material;
      if (!m) return;
      if (m.name === "EXT_Carpaint_Inst") {
        m.map = null;
        m.color.setRGB(TUNE.paint, TUNE.paint * 1.03, TUNE.paint * 1.07);
        m.metalness = TUNE.paintMetal; m.roughness = TUNE.paintRough;
        if ("clearcoat" in m) { m.clearcoat = 1; m.clearcoatRoughness = 0.02; }
        m.needsUpdate = true;
      }
      if (/Windows|Windshield/i.test(m.name)) { m.color.setRGB(0.02, 0.022, 0.025); m.roughness = 0.015; m.metalness = 0.2; if (m.transparent) m.opacity = Math.min(Math.max(m.opacity, 0.6), 0.74); }
      if (/CALIPER/i.test(m.name)) { m.color.setRGB(0.1, 0.1, 0.11); m.map = null; }
      if (/Glass_Emissive_Front|Emissive_Light_Front/i.test(m.name)) { m.color.setRGB(0.9, 0.92, 0.95); if (m.emissive) m.emissive.setRGB(0.6, 0.62, 0.66); }
      m.envMapIntensity = TUNE.carEnv;
    });
    // normalise: 4.57 m long, sitting on the plinth
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const k = 4.57 / Math.max(size.x, size.z);
    model.scale.setScalar(k);
    const box2 = new THREE.Box3().setFromObject(model);
    const c = box2.getCenter(new THREE.Vector3());
    model.position.sub(new THREE.Vector3(c.x, box2.min.y, c.z));
    if (size.x > size.z) model.rotation.y = Math.PI / 2;
    car.add(model);
    car.position.set(0.1, 0.0, -0.6);
    car.rotation.y = -0.62;
    // miniatures in the niche: the same car at 1:18
    [[-2.25, 0.55], [-1.2, 0.95]].forEach(([z, s], i) => {
      const mini = model.clone(true);
      const g = new THREE.Group();
      g.add(mini);
      g.scale.setScalar(1 / 18);
      g.position.set(W + 0.24, (i ? shelfY[0] : NY0) + 0.03, z);
      g.rotation.y = i ? 2.4 : -0.8;
      scene.add(g);
      minis.push(g);
    });
    bakeContactShadow(model);
    carReady = true;
    carReadyAt = performance.now();
  }
  function bakeContactShadow(model) {
    const cam = new THREE.OrthographicCamera(-shadowBox.z / 2, shadowBox.z / 2, shadowBox.w / 2, -shadowBox.w / 2, 0, 3);
    cam.position.set(shadowBox.x, 0.02, shadowBox.y);
    cam.lookAt(shadowBox.x, 2, shadowBox.y);
    cam.up.set(0, 0, 1);
    cam.lookAt(shadowBox.x, 2, shadowBox.y);
    const s = new THREE.Scene();
    const proxy = car.clone(true);
    proxy.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ color: 0xffffff }); });
    s.add(proxy);
    const fade = new THREE.ShaderMaterial({ uniforms: { tMap: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.0,1.0); }`,
      fragmentShader: `uniform sampler2D tMap; uniform vec2 uDir; varying vec2 vUv; void main(){ vec4 c = vec4(0.0); float w = 0.0; for (int i = -8; i <= 8; i++){ float k = exp(-float(i*i)/24.0); c += texture2D(tMap, vUv + uDir*float(i))*k; w += k; } gl_FragColor = c/w; }` });
    const tmp = new THREE.WebGLRenderTarget(512, 512);
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(tmp);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    // only the lowest 40 cm of the car darkens the floor
    cam.far = 0.4;
    cam.updateProjectionMatrix();
    renderer.render(s, cam);
    const q = new FullScreenQuad(fade);
    for (let pass = 0; pass < 2; pass++) {
      fade.uniforms.tMap.value = tmp.texture; fade.uniforms.uDir.value.set(1.6 / 512, 0); renderer.setRenderTarget(shadowRT); q.render(renderer);
      fade.uniforms.tMap.value = shadowRT.texture; fade.uniforms.uDir.value.set(0, 1.6 / 512); renderer.setRenderTarget(tmp); q.render(renderer);
    }
    fade.uniforms.tMap.value = tmp.texture; fade.uniforms.uDir.value.set(0.8 / 512, 0); renderer.setRenderTarget(shadowRT); q.render(renderer);
    renderer.setRenderTarget(prev);
  }

  /* ---------------- reflections for metal and paint: the room itself */
  const envRT = new THREE.WebGLCubeRenderTarget(lite ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cubeCam = new THREE.CubeCamera(0.1, 40, envRT);
  cubeCam.position.set(0.1, 1.0, -0.6);
  scene.add(cubeCam);
  scene.environment = envRT.texture;
  screenMat.uniforms.tEnv.value = envRT.texture;
  let lastEnvPower = -1, envBaked = false, envK = 0;
  const envMats = [];
  function updateEnv(power) {
    if (Math.abs(power - lastEnvPower) < 0.08 && lastEnvPower >= 0) return;
    lastEnvPower = power;
    car.visible = false;
    if (sculpture) sculpture.visible = false;
    const before = floor.onBeforeRender;
    floor.onBeforeRender = () => {};
    cubeCam.update(renderer, scene);
    floor.onBeforeRender = before;
    envRT.texture.needsPMREMUpdate = true;
    car.visible = true;
    if (sculpture) sculpture.visible = true;
  }

  /* ---------------- camera path (scroll) */
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // the car: nose direction and side, so every shot is described around the car itself
  const CC = V(0.1, 0.62, -0.6), NOSE = V(Math.sin(-0.62), 0, Math.cos(-0.62)), SIDE = V(Math.cos(-0.62), 0, -Math.sin(-0.62));
  const around = (deg, dist, y) => { const a = THREE.MathUtils.degToRad(deg); return CC.clone().addScaledVector(NOSE, Math.cos(a) * dist).addScaledVector(SIDE, Math.sin(a) * dist).setY(y); };
  const onCar = (fwd, side, y) => CC.clone().addScaledVector(NOSE, fwd).addScaledVector(SIDE, side).setY(y);
  // the monitor: everything after the car is measured from its glass
  const screenCenter = new THREE.Vector3(), screenNormal = new THREE.Vector3();
  function measureScreen() {
    mon.updateMatrixWorld(true);
    screen.getWorldPosition(screenCenter);
    screenNormal.set(0, 0, 1).applyQuaternion(screen.getWorldQuaternion(new THREE.Quaternion())).normalize();
  }
  measureScreen();
  const inFront = (d, dy = 0) => screenCenter.clone().addScaledVector(screenNormal, d).add(V(0, dy, 0));
  const screenRight = V(1, 0, 0).applyQuaternion(screen.getWorldQuaternion(new THREE.Quaternion())).normalize();
  // where the visitor stands in front of the monitor before walking into it
  const DESK = { d: [2.6, 3.0], side: [0.55, 0.22], rise: [0.05, 0.04], fov: [40, 50] };
  const deskPose = (narrow) => { const i = narrow ? 1 : 0; return { pos: inFront(DESK.d[i], DESK.rise[i]).addScaledVector(screenRight, DESK.side[i]), look: screenCenter.clone().addScaledVector(screenRight, DESK.side[i] * 0.12), fov: DESK.fov[i] }; };
  const roomKeys = (narrow) => narrow
    ? [
        { p: 0.0, pos: V(0.6, 1.7, 7.4), look: V(0.0, 1.3, -2.0), fov: 58 },
        { p: 0.16, pos: V(0.2, 1.5, 6.8), look: V(0.0, 0.8, -0.8), fov: 56 },
        { p: 0.3, pos: around(22, 6.0, 0.85), look: onCar(0.7, 0.1, 0.55), fov: 52 },
        { p: 0.44, pos: onCar(2.9, 1.3, 0.55), look: onCar(1.55, 0.55, 0.45), fov: 46 },
        { p: 0.58, pos: around(118, 5.4, 1.05), look: onCar(-0.4, 0, 0.6), fov: 54 },
        { p: 0.72, pos: around(158, 4.6, 2.05), look: onCar(-1.7, 0, 1.0), fov: 52 },
        { p: 0.86, pos: around(200, 5.2, 2.6), look: onCar(-0.6, -0.4, 0.5), fov: 58 },
        { p: 1.0, ...deskPose(true) },
      ]
    : [
        { p: 0.0, pos: V(0.8, 1.8, 7.6), look: V(0.0, 1.4, -2.0), fov: 46 },
        { p: 0.16, pos: V(0.3, 1.55, 6.6), look: V(0.1, 0.9, -0.8), fov: 42 },
        { p: 0.3, pos: around(38, 5.0, 0.72), look: onCar(0.55, 0.05, 0.55), fov: 36 },
        { p: 0.44, pos: onCar(2.75, 1.85, 0.5), look: onCar(1.45, 0.7, 0.48), fov: 34 },
        { p: 0.58, pos: around(90, 5.5, 0.86), look: onCar(0, 0, 0.6), fov: 38 },
        { p: 0.72, pos: around(150, 4.8, 1.95), look: onCar(-1.55, 0, 0.95), fov: 38 },
        { p: 0.86, pos: around(196, 5.3, 2.55), look: onCar(-0.5, -0.3, 0.5), fov: 44 },
        { p: 1.0, ...deskPose(false) },
      ];
  const sm = (t) => t * t * (3 - 2 * t);
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  function camAt(K, p) {
    let i = 0;
    while (i < K.length - 2 && p > K[i + 1].p) i++;
    const a = K[i], b = K[i + 1];
    const t = sm(clamp01((p - a.p) / (b.p - a.p)));
    return { pos: a.pos.clone().lerp(b.pos, t), look: a.look.clone().lerp(b.look, t), fov: a.fov + (b.fov - a.fov) * t };
  }

  /* ---------------- the monitor as a door */
  const inner = createLinks({ lite, calm, renderer });
  inner.setRows(rows || links);
  screen.updateMatrixWorld(true);
  const toInner = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().makeScale(INNER, INNER, INNER), screen.matrixWorld.clone().invert());
  const glassQ = screen.getWorldQuaternion(new THREE.Quaternion()).invert();
  const sigma = INNER / screen.getWorldScale(new THREE.Vector3()).x;
  const Q = { type0: 0.06, type1: 0.18, portal: 0.2, open0: 0.22, cross: 0.52, arrive: 0.87 };
  const D_SWITCH = 0.12;
  function mirrorCamera() {
    // the space seen through the glass from where the visitor stands in the room
    const c = inner.camera;
    c.position.copy(camera.position).applyMatrix4(toInner);
    c.quaternion.copy(glassQ).multiply(camera.quaternion);
    c.fov = camera.fov; c.near = camera.near * sigma; c.far = camera.far * sigma;
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
  }
  const bez = (a, b, c, d, t) => { const u = 1 - t; return a.clone().multiplyScalar(u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t); };
  let typedNow = "";
  let phase = { seg: "room", q: 0, inside: false };
  const resolution = new THREE.Vector2(1, 1);

  /* ---------------- interaction */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let hoverLine = -1;
  function pick(x, y) {
    ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(hot, false)[0];
    if (!hit) return null;
    const kind = hit.object.userData.kind;
    if (kind === "terminal") {
      const line = terminalLine(links, (1 - hit.uv.y) * 470);
      if (line >= 0) return { kind, line, label: links[line].label, href: links[line].href };
      return null;
    }
    if (kind === "clock") return { kind, label: `${(place || "").toLowerCase()} · ${fmt ? fmt.format(new Date()).toLowerCase() : ""}` };
    if (kind === "letter") return { kind, label: "a letter" };
    return null;
  }
  function hover(info) {
    const line = info && info.kind === "terminal" ? info.line : -1;
    if (line !== hoverLine) { hoverLine = line; term.userData.redraw(line, typedNow); }
  }
  function activate(info) {
    if (!info) return;
    if (info.kind === "terminal") window.open(info.href, info.href.startsWith("mailto:") ? "_self" : "_blank", "noopener");
    if (info.kind === "letter" && onLetter) onLetter();
  }

  /* ---------------- per frame */
  let power = 0;
  const post = { bloom: 0.32, k: 0.06, ca: 0.35, fade: 0 };
  let view = { scene, camera };
  const softWhite = new Set([hemi, whiteFill, whiteKey]);
  const lamps = powerList.map(() => ({ on: false, off: 0 }));
  function lightsAt(pr, t, stage = 0, audible = false) {
    // lights come on in sequence as the visitor walks in, then stay on
    power = clamp01((pr - 0.02) / 0.2);
    powerList.forEach(([l, base, delay], i) => {
      const k = clamp01((power - delay) / 0.45);
      const lamp = lamps[i];
      if (k > 0.01 && !lamp.on) {
        lamp.on = true;
        if (audible && !l.isHemisphereLight && performance.now() - lamp.off > 700) cue("light", { pan: clamp01((l.position.x / W + 1) / 2) * 1.2 - 0.6, i });
      } else if (k <= 0 && lamp.on) { lamp.on = false; lamp.off = performance.now(); }
      const flick = k > 0 && k < 1 && !calm ? (Math.sin(t * 60 + delay * 40) > 0.2 ? 1 : 0.35) : 1;
      l.intensity = base * sm(k) * flick * (softWhite.has(l) ? 1 - TUNE.dimWhite * stage : 1);
    });
    envK = sm(clamp01((power - 0.05) / 0.55));
    if (envBaked) for (const [m, base] of envMats) m.envMapIntensity = base * envK;
    const glow = clamp01((power - 0.1) / 0.5);
    ceilMat.userData.uniforms.uPower.value = glow;
    coveMat.color.setScalar(glow * 2.2);
    strip.color.copy(strip.userData.base).multiplyScalar(clamp01((power - 0.55) / 0.4) * 2.4);
    floor.material.uniforms.uPower.value = power;
    spotsUniform[0].set(carKey.target.position.x + 0.1, carKey.target.position.z + 0.3, 2.4, TUNE.pool * clamp01((power - 0.25) / 0.45));
    spotsUniform[1].set(carRim.target.position.x, carRim.target.position.z - 0.4, 2.0, 0.13 * clamp01((power - 0.35) / 0.45));
    spotsUniform[2].set(sculpture ? sculpture.position.x : 0, -D + 0.6, 1.2, 0.11 * clamp01((power - 0.5) / 0.45));
    spotsUniform[3].set(W - 0.4, -1.5, 1.4, 0.12 * clamp01((power - 0.6) / 0.4));
  }
  function placeCam(c, pointer, par) {
    camera.position.copy(c.pos).add(V(pointer.x * 0.14 * par, -pointer.y * 0.08 * par, 0));
    if (camera.fov !== c.fov) { camera.fov = c.fov; camera.updateProjectionMatrix(); }
    camera.lookAt(c.look);
    floor.material.uniforms.uCam.value.copy(camera.position);
  }
  function setTyped(str, audible = false) {
    if (str === typedNow) return;
    if (audible && str.length > typedNow.length) cue("key");
    typedNow = str;
    term.userData.redraw(hoverLine, str);
    inner.setTyped(str);
  }
  let lastT = 0, lastP = -1, lastQ = -1;
  function diveAt(q, t, pointer, narrow) {
    // the monitor becomes a window, then the visitor passes through its glass (only while walking forward, not on jumps)
    if (lastQ >= 0 && q > lastQ && q - lastQ < 0.08) {
      if (lastQ < Q.portal && q >= Q.portal) cue("screen");
      if (lastQ < Q.cross && q >= Q.cross) cue("through");
    }
    const stepQ = lastQ >= 0 && q > lastQ && q - lastQ < 0.08;
    lastQ = q;
    const dt = Math.min(0.1, Math.max(0, t - lastT)); lastT = t;
    lightsAt(1, t, 0);
    const desk = deskPose(narrow);
    const di = narrow ? 1 : 0;
    // the command types itself, then the screen becomes a window
    setTyped(CMD.slice(0, Math.floor(clamp01((q - Q.type0) / (Q.type1 - Q.type0)) * CMD.length + 1e-4)), stepQ);
    const reveal = clamp01((q - Q.open0) / (0.62 - Q.open0));
    const space = clamp01((q - Q.open0 - 0.02) / 0.14);
    const fin = inner.final;
    let inside = false, here = 0, d = DESK.d[di];
    if (calm) {
      // reduced motion: no flight, the room fades out and the space fades in
      inside = q >= 0.45;
      Object.assign(post, { fade: sm(clamp01(1 - Math.abs(q - 0.45) / 0.13)), bloom: inside ? 0.5 : 0.32, k: inside ? 0 : 0.06, ca: inside ? 0.12 : 0.35 });
      if (!inside) placeCam(desk, pointer, 0);
      else { inner.camera.position.copy(fin.pos); inner.camera.fov = fin.fov; inner.camera.near = 0.3; inner.camera.far = 600; inner.camera.updateProjectionMatrix(); inner.camera.lookAt(fin.look); here = 1; }
      inner.pose({ reveal: inside ? 1 : 0, space: inside ? 1 : 0, here, t, dt, pointer });
    } else if (q < Q.cross) {
      // walk up to the glass: faster and faster, drifting onto its axis
      const u = clamp01((q - Q.type0) / (Q.cross - Q.type0));
      d = DESK.d[di] - (DESK.d[di] - D_SWITCH) * Math.pow(u, 1.5);
      const off = DESK.side[di] * Math.pow(1 - sm(clamp01(u * 1.15)), 1.4);
      const pos = inFront(d, DESK.rise[di] * (1 - sm(u))).addScaledVector(screenRight, off);
      const look = screenCenter.clone().addScaledVector(screenRight, off * 0.12);
      placeCam({ pos, look, fov: desk.fov }, pointer, 0);
      mirrorCamera();
      inner.pose({ reveal, space, here: 0, t, dt, pointer });
      Object.assign(post, { bloom: 0.32, k: 0.06 * sm(clamp01((d - 0.15) / 0.6)), ca: 0.35 + 0.9 * Math.exp(-Math.pow((d - 0.25) / 0.14, 2)), fade: 0 });
    } else {
      // through: the same camera continues inside, and slows down in front of the list
      inside = true;
      const v = clamp01((q - Q.cross) / (Q.arrive - Q.cross));
      const P0 = inFront(D_SWITCH, 0).applyMatrix4(toInner);
      // through the glass at full speed, then a long glide that settles in front of the list
      const e = 1 - Math.pow(1 - v, 2.4);
      const c = inner.camera;
      c.position.set(THREE.MathUtils.lerp(P0.x, fin.pos.x, sm(v)), THREE.MathUtils.lerp(P0.y, fin.pos.y, sm(clamp01(v * 1.3))), THREE.MathUtils.lerp(P0.z, fin.pos.z, e));
      c.position.x += pointer.x * 0.25 * (calm ? 0 : 1) * sm(v);
      c.position.y += -pointer.y * 0.12 * (calm ? 0 : 1) * sm(v);
      const ahead = P0.clone().add(V(0, 0, -45));
      // a short widening of the lens as the glass goes past, then the calm framing of the list
      c.fov = THREE.MathUtils.lerp(desk.fov, fin.fov, sm(v)) + (calm ? 0 : 11 * Math.sin(Math.PI * clamp01(v * 2.4)) * (1 - clamp01(v * 2.4)) * 1.6);
      c.near = 0.3; c.far = 600;
      c.updateProjectionMatrix();
      c.up.set(Math.sin(v * Math.PI) * 0.04 * (calm ? 0 : 1), 1, 0).normalize();
      c.lookAt(ahead.lerp(fin.look, sm(clamp01(v * 1.4))));
      c.up.set(0, 1, 0);
      here = v;
      inner.pose({ reveal, space, here, t, dt, pointer });
      Object.assign(post, { bloom: THREE.MathUtils.lerp(0.32, 0.55, sm(v)), k: 0, ca: THREE.MathUtils.lerp(1.0, 0.12, sm(clamp01(v * 2))), fade: 0 });
    }
    // the glass
    const u = screenMat.uniforms;
    u.uMix.value = q >= Q.portal ? 1 : 0;
    u.uSub.value = 0;
    u.uGlass.value = 0.2 * sm(clamp01((d - 0.25) / 0.8));
    u.uRes.value.copy(resolution);
    view = inside ? { scene: inner.scene, camera: inner.camera } : { scene, camera };
    phase = { seg: "links", q, inside, here };
    // the portal is drawn before the room, from the visitor's own point of view
    if (!inside && u.uMix.value > 0.5) {
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(inner.rt);
      renderer.setClearColor(0x000000, 1);
      renderer.clear();
      renderer.render(inner.scene, inner.camera);
      renderer.setRenderTarget(prev);
      u.tPortal.value = inner.rt.texture;
    }
  }
  function update(seg, p, t, pointer, narrow) {
    const par = calm ? 0 : 1;
    if (seg === "room") {
      lastT = t;
      const wait = carReady ? clamp01((performance.now() - carReadyAt) / 1400) : 0;
      lightsAt(Math.min(p, 0.02 + wait * 0.3), t, sm(clamp01((p - 0.1) / 0.14)) * (1 - sm(clamp01((p - 0.8) / 0.2))), Math.abs(p - lastP) < 0.08);
      lastP = p;
      placeCam(camAt(roomKeys(narrow), p), pointer, par * (1 - sm(clamp01((p - 0.9) / 0.1))));
      setTyped("");
      lastQ = -1;
      screenMat.uniforms.uMix.value = 0; screenMat.uniforms.uSub.value = 0; screenMat.uniforms.uGlass.value = 0.2 * (envBaked ? envK : 1);
      Object.assign(post, { bloom: 0.32, k: 0.06, ca: 0.35, fade: 0 });
      view = { scene, camera };
      phase = { seg, q: 0, inside: false };
    } else diveAt(p, t, pointer, narrow);
    if (phase.inside) return;
    if (++shadowTick % 12 === 0) carKey.shadow.needsUpdate = true;
    if (!calm) {
      knot.rotation.y = t * 0.25;
      if (sculpture) sculpture.rotation.y = Math.sin(t * 0.3) * 0.06 + pointer.x * 0.12;
    }
    if (!envBaked) updateEnv(power);
  }
  /* ---------------- getting the garage ready before the visitor arrives
     Entering used to compile ~27 shaders, upload ~40 textures and re-render the room's reflections ten times while
     the lights came on, all in the first frames. Now, once the car is in: the reflections of the lit room are baked
     once, every shader is compiled in the background (in parallel where the browser allows), textures are uploaded
     a few at a time while the page is idle, and one quiet frame is drawn off screen. */
  let warmed = false, warmDone = false;
  const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 500 }) : setTimeout(r, 60)));
  function bakeEnv() {
    const saved = powerList.map(([l]) => l.intensity);
    lightsAt(1, 0, 0);
    lastEnvPower = -1;
    updateEnv(1);
    powerList.forEach(([l], i) => (l.intensity = saved[i]));
    scene.traverse((o) => [].concat(o.material || []).forEach((m) => { if (m && "envMapIntensity" in m && !m.envMap && !envMats.some(([x]) => x === m)) envMats.push([m, m.envMapIntensity]); }));
    envBaked = true;
  }
  async function warm(target) {
    if (warmed) return;
    warmed = true;
    await idle();
    bakeEnv();
    // the programs must be made for the same kind of target the garage is drawn into (linear, no tone mapping)
    const prev = renderer.getRenderTarget();
    for (const [sc, cam] of [[scene, camera], [inner.scene, inner.camera]]) {
      await idle();
      renderer.setRenderTarget(target);
      const job = renderer.compileAsync ? renderer.compileAsync(sc, cam) : (renderer.compile(sc, cam), Promise.resolve());
      renderer.setRenderTarget(prev);
      try { await job; } catch { /* compiled on first use instead */ }
    }
    const texs = new Set();
    const grab = (root) => root.traverse((o) => [].concat(o.material || []).forEach((m) => {
      if (!m) return;
      for (const k in m) { const v = m[k]; if (v && v.isTexture && !v.isRenderTargetTexture) texs.add(v); }
      if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k].value; if (v && v.isTexture && !v.isRenderTargetTexture) texs.add(v); }
    }));
    grab(scene); grab(inner.scene);
    let n = 0;
    for (const t of texs) { if (n++ % 4 === 0) await idle(); try { renderer.initTexture(t); } catch { /* uploaded on first use */ } }
    // one frame of the room and one of the space inside the monitor, off screen and with nothing culled, so every
    // object has been drawn once (shadow map, floor reflections, portal) before the visitor arrives
    const drawAll = async (sc, cam, rt) => {
      await idle();
      const culled = [];
      sc.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
      renderer.setRenderTarget(rt);
      renderer.render(sc, cam);
      renderer.setRenderTarget(prev);
      culled.forEach((o) => (o.frustumCulled = true));
    };
    placeCam(camAt(roomKeys(innerWidth < 761), 0.3), { x: 0, y: 0 }, 0);
    lightsAt(1, 0, 0);
    carKey.shadow.needsUpdate = true;
    await drawAll(scene, camera, target);
    lightsAt(0, 0, 0);
    await drawAll(inner.scene, inner.camera, inner.rt);
    await drawAll(inner.scene, inner.camera, target);
    warmDone = true;
  }
  function resize(w, h) {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    resolution.set(Math.round(w * pr), Math.round(h * pr));
    inner.resize(w, h, pr);
    const s = lite ? 0.35 : 0.6;
    floor.getRenderTarget().setSize(Math.round(w * s), Math.round(h * s));
  }
  loadCar().catch((e) => console.warn("car", e));
  const objects = { plinth, floor, carKey, carRim, logoLight, car, whiteKey, whiteFill, hemi };
  return { objects, inner, phase: () => phase, rects: (w, h) => inner.rects(w, h), hoverRow: (i) => inner.setHover(i), setRows: (r) => inner.setRows(r), get scene() { return view.scene; }, get camera() { return view.camera; }, view: () => view, post, update, resize, pick, hover, activate, warm, get ready() { return carReady; }, get warmDone() { return warmDone; } };
}
