import * as THREE from "./vendor/three-r170.js?v=20";
import { V3, asset, bakeEnv, canvasTexture, lightCard, mono, sharedModel, tall } from "./kit.js?v=20";

const picture = (file, done) => { const t = new THREE.TextureLoader().load(asset(file), done); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const plain = (color, roughness, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
const add = (group, geometry, material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; group.add(m); return m; };

// a 3.5 inch disk to the millimetre, 90 by 94 and 3.3 thick, lying on its back
export function floppy(done) {
  const T = 0.0033, group = new THREE.Group(), shell = new THREE.Shape(), pit = plain(0x050506, 0.6);
  [[-0.045, -0.047], [0.045, -0.047], [0.045, 0.0425], [0.0405, 0.047], [-0.045, 0.047]].forEach(([x, y], i) => (i ? shell.lineTo(x, y) : shell.moveTo(x, y)));
  add(group, new THREE.ExtrudeGeometry(shell, { depth: T - 0.0008, bevelThickness: 0.0004, bevelSize: 0.0005, bevelOffset: -0.0005, bevelSegments: 2 }).rotateX(-Math.PI / 2), plain(0x1b1d22, 0.46), 0, 0.0004, 0);
  const leaf = new THREE.Shape(), slot = new THREE.Path();
  [[-0.024, -0.0157], [0.024, -0.0157], [0.024, 0.0157], [-0.024, 0.0157]].forEach(([x, y], i) => (i ? leaf.lineTo(x, y) : leaf.moveTo(x, y)));
  [[-0.0165, -0.0122], [-0.0165, 0.0122], [-0.005, 0.0122], [-0.005, -0.0122]].forEach(([x, y], i) => (i ? slot.lineTo(x, y) : slot.moveTo(x, y)));
  leaf.holes.push(slot);
  add(group, new THREE.ExtrudeGeometry(leaf, { depth: 0.0003, bevelEnabled: false }).rotateX(-Math.PI / 2), plain(0xd2d5d8, 0.32, 0.62, { envMapIntensity: 2.2 }), 0.006, T, -0.0313);
  add(group, new THREE.BoxGeometry(0.0115, 0.0001, 0.0244), pit, -0.0048, T + 0.00005, -0.0313);
  for (const x of [-0.0395, 0.0395]) add(group, new THREE.BoxGeometry(0.0042, 0.0001, 0.0046), pit, x, T + 0.00005, 0.0418);
  add(group, new THREE.PlaneGeometry(0.066, 0.052).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: picture("desk/label.webp", done), roughness: 0.8 }), 0, T + 0.0001, 0.0195);
  return group;
}
// a drop of wax with the emblem pressed into it, lying flat
export function seal(markGeometry, size = 1) {
  const group = new THREE.Group(), wax = plain(0x8e1d08, 0.34, 0, { envMapIntensity: 1.6 }), puddle = new THREE.CylinderGeometry(0.0132, 0.0148, 0.0036, 48, 1), p = puddle.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.055 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 7); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  puddle.computeVertexNormals();
  add(group, puddle, wax);
  if (markGeometry) { const press = add(group, markGeometry, wax, 0, 0.0018, 0); press.scale.set(0.0098, 0.0098, 0.007); press.rotation.x = -Math.PI / 2; }
  group.scale.setScalar(size);
  return group;
}

// one thing for every link, and all of them are things of mine. each is about two and a half units tall and faces the camera
export function createProps({ renderer, markGeometry, prepare, camera, scene }) {
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.BoxGeometry(30, 16, 30), new THREE.MeshBasicMaterial({ color: 0x050506, side: THREE.BackSide })));
  lightCard(room, 22, 0.5, [0, 5.4, -13], 16); lightCard(room, 8, 9, [-12, 6, 3.5], 13, [1, 0.985, 0.96]); lightCard(room, 0.8, 11, [11, 1, 5], 7, [0.93, 0.965, 1]);
  lightCard(room, 9, 3, [2, 9, 4], 2.6); lightCard(room, 14, 1, [0, -5, 12], 0.8);
  scene.environment = bakeEnv(renderer, room);

  const stand = new THREE.Group(), all = {};
  scene.add(stand);
  const thing = (name) => { const g = new THREE.Group(); g.visible = false; stand.add(g); return (all[name] = g); };

  // the same picture and the same ring that let me in
  const who = plain(0xffffff, 0.42), chrome = plain(0xffffff, 0.07, 1, { envMapIntensity: 1.5 });
  { const g = thing("discord"); add(g, new THREE.CylinderGeometry(1.2, 1.2, 0.09, 96).rotateX(Math.PI / 2), [plain(0x17181a, 0.5), plain(0x17181a, 0.5), plain(0x17181a, 0.5)]); add(g, new THREE.CircleGeometry(1.185, 96), who, 0, 0, 0.0465); add(g, new THREE.TorusGeometry(1.31, 0.034, 24, 160), chrome); }

  const front = plain(0xffffff, 0.4), board = plain(0x9a958c, 0.8);
  { const g = thing("spotify"); add(g, new THREE.BoxGeometry(2.5, 2.5, 0.05), [board, board, board, board, front, plain(0x1a1a1a, 0.7)]); }

  { const g = thing("github"), d = floppy(); d.scale.setScalar(27); d.rotation.x = Math.PI / 2; g.add(d); }

  const label = plain(0xffffff, 0.6), grooves = canvasTexture(1024, 1024, (c) => {
    c.fillStyle = "#101012"; c.fillRect(0, 0, 1024, 1024);
    for (let r = 176; r < 506; r += 1.5) { const song = Math.abs(Math.sin(r * 0.031 + 0.6)) < 0.045; c.strokeStyle = song ? "rgba(0,0,0,0.9)" : `rgba(255,255,255,${0.05 + 0.1 * Math.abs(Math.sin(r * 0.37) * Math.sin(r * 0.051))})`; c.lineWidth = song ? 2 : 1; c.beginPath(); c.arc(512, 512, r, 0, 7); c.stroke(); }
    for (const [a, wide, k] of [[-0.95, 0.34, 0.62], [2.19, 0.4, 0.5], [0.45, 0.16, 0.2], [3.6, 0.16, 0.18]]) for (let i = -24; i <= 24; i++) { const f = i / 24; c.fillStyle = `rgba(214,222,232,${(k * Math.pow(1 - f * f, 2)) / 13})`; c.beginPath(); c.moveTo(512, 512); c.arc(512, 512, 504, a + f * wide - 0.09, a + f * wide + 0.09); c.fill(); }
  });
  const spin = new THREE.Group();
  { const g = thing("stats.fm"), side = plain(0x3a3a3e, 0.3); add(g, new THREE.CylinderGeometry(1.32, 1.32, 0.03, 128).rotateX(Math.PI / 2), [side, side, side]); add(g, new THREE.CircleGeometry(1.32, 128), new THREE.MeshStandardMaterial({ map: grooves, roughness: 0.34, metalness: 0.1 }), 0, 0, 0.0155); add(spin, new THREE.CircleGeometry(0.45, 64), label, 0, 0, 0.0165); add(spin, new THREE.CircleGeometry(0.03, 24), plain(0x000000, 1), 0, 0, 0.0172); g.add(spin); }

  // fmsociety.me is the manual of the bot, so here it is as a manual
  const jacket = plain(0xffffff, 0.5, 0, { map: canvasTexture(720, 1000, (c) => {
    c.fillStyle = "#1d1d20"; c.fillRect(0, 0, 720, 1000); c.fillStyle = "#efece4"; c.textBaseline = "alphabetic";
    c.font = tall(236, 800); c.fillText("FM", 48, 250); c.font = tall(150, 800); c.fillText("SOCIETY", 50, 392);
    c.fillStyle = "#ff5a1f"; c.fillRect(54, 440, 612, 5); c.fillStyle = "#efece4"; c.font = mono(30); c.fillText("documentation", 54, 500); c.fillStyle = "#8b8a86"; c.fillText("discord bot", 54, 938);
  }) });
  { const g = thing("fmsociety.me"), page = plain(0xd9d5ca, 0.9), black = plain(0x26262a, 0.42); add(g, new THREE.BoxGeometry(1.74, 2.4, 0.2), [page, black, page, page, black, black]); add(g, new THREE.BoxGeometry(1.8, 2.5, 0.022), [black, black, black, black, jacket, black], 0.01, 0, 0.111); add(g, new THREE.BoxGeometry(1.8, 2.5, 0.022), black, 0.01, 0, -0.111); }

  { const g = thing("mail"), map = canvasTexture(1240, 826, (c) => {
      const W = 1240, H = 826; c.fillStyle = "#ddd0b6"; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 150; i++) { c.strokeStyle = `rgba(70,48,24,${0.03 + Math.random() * 0.05})`; const x = Math.random() * W, y = Math.random() * H, a = Math.random() * 7; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * 14, y + Math.sin(a) * 9, x + Math.cos(a) * 30, y + Math.sin(a) * 26); c.stroke(); }
      const fold = (points, tone) => { c.save(); c.shadowColor = "rgba(50,30,10,0.5)"; c.shadowBlur = 16; c.shadowOffsetY = 5; c.fillStyle = tone; c.beginPath(); points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); c.restore(); };
      fold([[0, 0], [W / 2, H * 0.6], [0, H]], "rgba(226,214,190,0.55)"); fold([[W, 0], [W / 2, H * 0.6], [W, H]], "rgba(226,214,190,0.55)"); fold([[0, H], [W / 2, H * 0.47], [W, H]], "#dfd2b8"); fold([[-6, -8], [W / 2, H * 0.57], [W + 6, -8]], "#e4d8bf");
    });
    add(g, new THREE.BoxGeometry(2.9, 1.93, 0.045), [board, board, board, board, plain(0xffffff, 0.86, 0, { map }), board]); const s = seal(markGeometry, 15.6); s.rotation.x = Math.PI / 2; s.position.set(0, -0.13, 0.03); g.add(s); }

  { const g = thing("playstation"); sharedModel("pad").then(async (model) => {
      const body = model.clone(true); body.remove(body.getObjectByName("card"));
      body.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.setScalar(3.4); o.material.roughness = 0.5; } });
      const box = new THREE.Box3().setFromObject(body), size = box.getSize(V3()), mid = box.getCenter(V3()), k = 3 / size.x;
      body.scale.multiplyScalar(k); body.position.copy(mid).multiplyScalar(-k); const turn = new THREE.Group(); turn.add(body); turn.rotation.x = 1.02;
      await prepare(turn, camera, scene); g.add(turn);
    }).catch((error) => console.warn("pad", error)); }

  const put = (material, map) => { if (material.map === map) return; material.map = map; material.needsUpdate = true; };
  let shown = "";
  return {
    stand, names: Object.keys(all),
    show(name) { if (name === shown) return; if (all[shown]) all[shown].visible = false; shown = name; if (all[name]) all[name].visible = true; },
    setPicture(t) { put(who, t); },
    setSong(first, last) { put(front, first); put(label, last || first); },
    turn(t) { spin.rotation.z = -t; },
  };
}
