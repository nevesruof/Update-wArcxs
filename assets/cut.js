import * as THREE from "./vendor/three-r170.js?v=20";

// steps from the edge to the ridge, close together where the metal turns fast
const STEPS = [0, 0.004, 0.018, 0.05, 0.11, 0.21, 0.36, 0.56, 0.78], RISE = 0.36 * Math.SQRT1_2, BACK = 0.6;

function point([ax, ay, bx, by, cx, cy, dx, dy], t) {
  const u = 1 - t, x = u * u * (bx - ax) + 2 * u * t * (cx - bx) + t * t * (dx - cx), y = u * u * (by - ay) + 2 * u * t * (cy - by) + t * t * (dy - cy), l = Math.hypot(x, y);
  return { t, x: u * u * u * ax + 3 * u * u * t * bx + 3 * u * t * t * cx + t * t * t * dx, y: u * u * u * ay + 3 * u * u * t * by + 3 * u * t * t * cy + t * t * t * dy, nx: y / l, ny: -x / l };
}
const sample = (s, n) => Array.from({ length: n }, (_, i) => point(s, 0.5 - 0.5 * Math.cos((i / (n - 1)) * Math.PI)));
const long = ([ax, ay, bx, by, cx, cy, dx, dy]) => Math.hypot(bx - ax, by - ay) + Math.hypot(cx - bx, cy - by) + Math.hypot(dx - cx, dy - cy);

// loops of curves with the metal on their right, turned into a solid with an edge, a flank and a ridge
function cut(loops) {
  const all = loops.flat(), edge = all.flatMap((s) => sample(s, Math.ceil(long(s) / 0.007) + 6)), tips = [], pos = [], nor = [], ind = [];
  const corner = (a, b) => { const p = point(a, 1), q = point(b, 0); return Math.atan2(p.nx * q.ny - p.ny * q.nx, p.nx * q.nx + p.ny * q.ny); };
  for (const loop of loops) loop.forEach((s, i) => { if (corner(loop.at(i - 1), s) < -0.5) tips.push(s); });
  // the ridge is where the biggest circle that touches this point also touches another one
  const ridge = (p) => {
    let m = 1.5 * Math.min(...tips.map(([x, y]) => Math.hypot(p.x - x, p.y - y))), other = null;
    for (const q of edge) {
      const x = q.x - p.x, y = q.y - p.y, d = x * p.nx + y * p.ny;
      if (d > 1e-6 && (x * x + y * y) / (2 * d) < m) { m = (x * x + y * y) / (2 * d); other = q; }
    }
    const rx = p.x + p.nx * m, ry = p.y + p.ny * m;
    return Object.assign(p, { m, rx, ry, sx: other && m ? (p.nx + (rx - other.x) / m) / 2 : p.nx, sy: other && m ? (p.ny + (ry - other.y) / m) / 2 : p.ny });
  };
  function sew(row) {
    const rings = STEPS.length + 2, base = pos.length / 3, count = row.length * rings;
    for (const side of [1, -BACK]) for (const p of row) for (let r = 0; r < rings; r++) {
      const last = r === rings - 1, d = last ? p.m : r === rings - 2 ? p.m - Math.min(0.0055, p.m * 0.2) : p.m * STEPS[r];
      const lean = 0.5 * RISE * Math.abs(side), x = last ? p.sx : p.nx, y = last ? p.sy : p.ny, z = Math.sqrt(d) * Math.sign(side), l = Math.hypot(lean * x, lean * y, z) || 1;
      pos.push(p.x + p.nx * d, p.y + p.ny * d, RISE * Math.sqrt(d) * side);
      nor.push((-lean * x) / l, (-lean * y) / l, z / l);
    }
    for (let i = 0; i < row.length - 1; i++) for (let r = 0; r < rings - 1; r++) {
      const a = base + i * rings + r, b = a + rings;
      ind.push(a, a + 1, b, b, a + 1, b + 1, a + count, b + count, a + count + 1, b + count, b + count + 1, a + count + 1);
    }
  }
  const follow = (s) => {
    let row = sample(s, Math.ceil(long(s) / 0.022) + 4).map(ridge);
    // where three ridges meet, or a tight curve opens up, the line needs more points or the two sides stop touching
    for (let k = 0; k < 4; k++) row = row.flatMap((p, j) => {
      const a = row[j - 1], c = row[j + 1];
      if (!a || !c || p.m < 0.01) return [p];
      const turn = Math.abs(Math.atan2((p.rx - a.rx) * (c.ry - p.ry) - (p.ry - a.ry) * (c.rx - p.rx), (p.rx - a.rx) * (c.rx - p.rx) + (p.ry - a.ry) * (c.ry - p.ry)));
      return turn > 0.2 || Math.hypot(c.rx - a.rx, c.ry - a.ry) > 0.06 ? [ridge(point(s, (a.t + p.t) / 2)), p, ridge(point(s, (p.t + c.t) / 2))] : [p];
    }).filter((p, j, list) => !j || p.t - list[j - 1].t > 1e-6);
    return row;
  };
  for (const loop of loops) {
    const rows = loop.map(follow), turns = loop.map((s, i) => corner(loop.at(i - 1), s));
    // curves that follow one another share the point where they meet
    rows.forEach((row, i) => { if (Math.abs(turns[i]) < 0.3) row[0] = rows.at(i - 1).at(-1); });
    rows.forEach(sew);
    // an inner corner has no width on the edge but the metal opens like a fan from it
    loop.forEach((s, i) => {
      if (turns[i] < 0.3) return;
      const n = Math.ceil(turns[i] / 0.05) + 1, p = point(loop.at(i - 1), 1);
      sew(Array.from({ length: n + 1 }, (_, j) => { const w = (turns[i] * j) / n, c = Math.cos(w), z = Math.sin(w); return ridge({ t: j, x: s[0], y: s[1], nx: p.nx * c - p.ny * z, ny: p.nx * z + p.ny * c }); }));
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(ind);
  return g;
}

// the pieces are the same paths the header draws, a hundred units tall and with y pointing down
export const cutPath = (id) => cut(document.getElementById(id).getAttribute("d").split("Z").filter(Boolean).map((part) => {
  const n = part.match(/-?[\d.]+/g).map((v, i) => (Number(v) / 100) * (i % 2 ? -1 : 1)), out = [];
  for (let i = 0; i + 7 < n.length; i += 6) out.push(n.slice(i, i + 8));
  return out;
}));
