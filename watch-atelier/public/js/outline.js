// Tracing the outline of a shape from its coverage on a pixel grid (marching squares), for the raised numerals and
// letters of the 3D model. Pure: no canvas, no three.js, so it is tested in Node.
//
// The fault this module exists to prevent: a pixel covered almost exactly half put a point of the outline on a grid
// corner, where the piece of outline from the next cell starts too. Two pieces then shared one starting point, one was
// lost, the loop stayed open, and the figure came out as a crushed fragment (a "3" or a "9" drawn as a blob). Here a
// pixel that close to half is read as just inside or just outside, and pieces are kept by the cell edge they start on,
// which no two pieces share, so every loop closes.

/**
 * Closed loops of [x, y] points around every region where `alphaAt(i, j)` (0..1) is over one half.
 * Points are at least `step` apart, so a bevel has clean corners; loops shorter than `least` points are dust and dropped.
 */
export function traceOutline(alphaAt, W, H, { step = 2.2, least = 8 } = {}) {
  const at = (i, j) => { if (i < 0 || j < 0 || i >= W || j >= H) return 0; const v = alphaAt(i, j); return Math.abs(v - 0.5) < 0.04 ? (v > 0.5 ? 0.54 : 0.46) : v; };
  const segs = new Map();
  const cross = (i0, j0, i1, j1) => { const a = at(i0, j0), b = at(i1, j1), t = (0.5 - a) / (b - a); return [i0 + (i1 - i0) * t, j0 + (j1 - j0) * t]; };
  // an edge of the grid is named by its cell and side; the same edge has the same name from both cells that share it
  const T = (i, j) => ({ k: `h${i},${j}`, p: () => cross(i, j, i + 1, j) }), B = (i, j) => T(i, j + 1);
  const L = (i, j) => ({ k: `v${i},${j}`, p: () => cross(i, j, i, j + 1) }), R = (i, j) => L(i + 1, j);
  for (let j = -1; j < H; j++) {
    for (let i = -1; i < W; i++) {
      const k = (at(i, j) > 0.5 ? 1 : 0) | (at(i + 1, j) > 0.5 ? 2 : 0) | (at(i + 1, j + 1) > 0.5 ? 4 : 0) | (at(i, j + 1) > 0.5 ? 8 : 0);
      if (k === 0 || k === 15) continue;
      // edges are directed so that the inside stays on the same side
      const table = { 1: [[L, T]], 2: [[T, R]], 3: [[L, R]], 4: [[R, B]], 5: [[L, T], [R, B]], 6: [[T, B]], 7: [[L, B]], 8: [[B, L]], 9: [[B, T]], 10: [[T, R], [B, L]], 11: [[B, R]], 12: [[R, L]], 13: [[R, T]], 14: [[T, L]] };
      for (const [from, to] of table[k]) { const a = from(i, j), b = to(i, j); segs.set(a.k, { p: a.p(), next: b.k }); }
    }
  }
  const loops = [];
  while (segs.size) {
    const [key, first] = segs.entries().next().value;
    segs.delete(key);
    const loop = [first.p];
    let next = first.next, closed = false;
    for (;;) {
      if (next === key) { closed = true; break; }
      const seg = segs.get(next);
      if (!seg) break;
      segs.delete(next); loop.push(seg.p); next = seg.next;
    }
    if (!closed || loop.length <= least) continue;
    // evenly spaced points only: near-duplicates make bevels shoot out spikes
    const even = [loop[0]];
    for (const p of loop) { const q = even.at(-1); if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= step) even.push(p); }
    while (even.length > 3 && Math.hypot(even.at(-1)[0] - even[0][0], even.at(-1)[1] - even[0][1]) < step) even.pop();
    if (even.length >= 3) loops.push(even);
  }
  return loops;
}
