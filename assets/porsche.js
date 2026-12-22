import * as THREE from "./vendor/three-r170.js?v=15";
import { asset, loadModel, V3 } from "./kit.js?v=15";

export const LENGTH = 4.57;
// the garage opens on this shot and the shelf ends on it, that is what hides the change of scale
export const PROFILE = { pos: [7.8, 0.92, 0.15], look: [0, 0.7, 0.05], fov: 31 };

let job = null;
const carFile = () => document.querySelector('meta[name="take-car"]')?.content || "car.glb";

// i flatten the car into plain meshes that sit in metres, nose towards +z, so every part can move on its own
async function open() {
  const model = await loadModel(asset(carFile()));
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(V3());
  const k = LENGTH / Math.max(size.x, size.z), c = box.getCenter(V3());
  const place = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  if (size.x > size.z) place.premultiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
  const meshes = [];
  model.traverse((o) => o.isMesh && meshes.push(o));
  const root = new THREE.Group();
  for (const mesh of meshes) {
    const world = place.clone().multiply(mesh.matrixWorld);
    mesh.removeFromParent();
    world.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.updateMatrix();
    dress(mesh.material);
    if (mesh.material.name === "EXT_Carpaint_Inst") polish(mesh.geometry);
    root.add(mesh);
  }
  return root;
}
// the file keeps its normals in 8 bits and a thin light turns that into kinks, so i work them out again from the shape
function polish(g) {
  const p = g.attributes.position, old = g.attributes.normal, index = g.index, n = p.count;
  const O = new Float32Array(n * 3), N = new Float32Array(n * 3), a = V3(), b = V3(), c = V3();
  for (let i = 0; i < n; i++) { a.fromBufferAttribute(old, i).normalize().toArray(O, i * 3); }
  const dot = (A, i, B, j) => A[i * 3] * B[j * 3] + A[i * 3 + 1] * B[j * 3 + 1] + A[i * 3 + 2] * B[j * 3 + 2];
  const settle = (A) => { for (let i = 0; i < A.length; i += 3) { const l = Math.hypot(A[i], A[i + 1], A[i + 2]) || 1; A[i] /= l; A[i + 1] /= l; A[i + 2] /= l; } return A; };
  for (let t = 0; t < index.count; t += 3) {
    const v = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    a.fromBufferAttribute(p, v[0]); b.fromBufferAttribute(p, v[1]).sub(a); c.fromBufferAttribute(p, v[2]).sub(a); b.cross(c);
    const l = b.length() || 1;
    for (const i of v) if ((b.x * O[i * 3] + b.y * O[i * 3 + 1] + b.z * O[i * 3 + 2]) / l > 0.6) { N[i * 3] += b.x; N[i * 3 + 1] += b.y; N[i * 3 + 2] += b.z; }
  }
  for (let i = 0; i < n; i++) if (!N[i * 3] && !N[i * 3 + 1] && !N[i * 3 + 2]) N.set(O.subarray(i * 3, i * 3 + 3), i * 3);
  const spots = new Map();
  for (let i = 0; i < n; i++) { const key = `${p.array[i * p.itemSize]}|${p.array[i * p.itemSize + 1]}|${p.array[i * p.itemSize + 2]}`; if (spots.has(key)) spots.get(key).push(i); else spots.set(key, [i]); }
  const seam = (A) => { const out = A.slice(); for (const list of spots.values()) if (list.length > 1) for (const i of list) for (const j of list) if (i !== j && dot(O, i, O, j) > 0.85) for (let k = 0; k < 3; k++) out[i * 3 + k] += A[j * 3 + k]; return settle(out); };
  let now = seam(N);
  for (let pass = 0; pass < 3; pass++) {
    const next = now.slice();
    for (let t = 0; t < index.count; t += 3) for (let e = 0; e < 3; e++) {
      const i = index.getX(t + e), j = index.getX(t + ((e + 1) % 3));
      if (dot(now, i, now, j) > 0.93) for (let k = 0; k < 3; k++) { next[i * 3 + k] += now[j * 3 + k] * 0.35; next[j * 3 + k] += now[i * 3 + k] * 0.35; }
    }
    now = seam(settle(next));
  }
  g.setAttribute("normal", new THREE.BufferAttribute(now, 3));
}
function dress(m) {
  if (m.userData.dressed) return;
  m.userData.dressed = true;
  if (m.name === "EXT_Carpaint_Inst") {
    // the file puts a carbon weave under the paint and it only turns into noise at this size
    m.map = m.normalMap = null;
    m.color.setRGB(0.25, 0.257, 0.267);
    m.metalness = 0.72; m.roughness = 0.34;
    if ("clearcoat" in m) { m.clearcoat = 1; m.clearcoatRoughness = 0.02; }
  }
  if (/Windows|Windshield/i.test(m.name)) { m.color.setRGB(0.02, 0.022, 0.025); m.roughness = 0.015; m.metalness = 0.2; if (m.transparent) m.opacity = Math.min(Math.max(m.opacity, 0.6), 0.74); }
  if (/Glass_Emissive_Front/.test(m.name)) { m.color.setRGB(0.5, 0.53, 0.56); m.map = null; }
  if (/CALIPER/i.test(m.name)) { m.color.setRGB(0.1, 0.1, 0.11); m.map = null; }
}
export const loadPorsche = () => (job ||= open().catch((error) => { job = null; throw error; }));

export function copyPorsche(source) {
  const twins = new Map(), copy = source.clone(true);
  copy.traverse((o) => {
    if (!o.isMesh) return;
    if (!twins.has(o.material)) twins.set(o.material, o.material.clone());
    o.material = twins.get(o.material);
  });
  return copy;
}
