import * as THREE from "./vendor/three-r170.js?v=19";
import { asset, loadBytes, loadModel, V3 } from "./kit.js?v=19";

export const LENGTH = 4.57;
// the garage opens on this shot and the shelf ends on it, that is what hides the change of scale
export const PROFILE = { pos: [7.8, 0.92, 0.15], look: [0, 0.7, 0.05], fov: 31 };

let job = null, bytes = null;
const carFile = () => document.querySelector('meta[name="take-car"]')?.content || "car.glb";

// the download can start long before anyone needs the car, unpacking it waits for a calm moment
export const fetchPorsche = () => (bytes ||= loadBytes(asset(carFile())).catch(() => null));

// i flatten the car into plain meshes that sit in metres, nose towards +z, so every part can move on its own
async function open() {
  const model = await loadModel(asset(carFile()), fetchPorsche());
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
    root.add(mesh);
  }
  return root;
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
