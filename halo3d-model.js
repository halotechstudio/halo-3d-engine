// HALO 3D Engine: models and materials from plain data. MIT licence.
// A recipe describes solid shapes. MODELS.md lists every shape, change and material.

import { geometry, modelMatrix, mul } from './halo3d.js';

const along = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const RAD = Math.PI / 180, AXES = ['x', 'y', 'z'];
const MAX_PARTS = 500, MAX_COPIES = 2000, MAX_POINTS = 16e6;

// ───────────────────────────── checking recipes ─────────────────────────────

const fail = (path, why) => { throw new Error(`HALO 3D model: ${path}: ${why}`); };
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function number(v, path, min = -Infinity) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min) fail(path, `needs a number${min > -Infinity ? ` of at least ${min}` : ''}, got ${JSON.stringify(v)}`);
  return v;
}
function vector(v, path, size, min) {
  if (!Array.isArray(v) || v.length !== size) fail(path, `needs ${size} numbers, got ${JSON.stringify(v)}`);
  return v.map((x, i) => number(x, `${path}[${i}]`, min));
}
function points(v, path, size, least) {
  if (!Array.isArray(v) || v.length < least) fail(path, `needs at least ${least} points`);
  return v.map((p, i) => vector(p, `${path}[${i}]`, size));
}
function only(o, path, allowed) {
  if (!isObject(o)) fail(path, `needs an object, got ${JSON.stringify(o)}`);
  for (const k in o) if (!allowed.includes(k)) fail(path, `unknown key "${k}". Use: ${allowed.join(', ')}`);
  return o;
}

// ───────────────────────────── solids ─────────────────────────────
// A solid is a distance function d(x, y, z), negative inside, the box that holds it, and the triangle size that shows it well.
// d must never claim more room than there is, because the mesher skips space it reports as empty.

const SMALL = 1e-9;
const solid = (d, min, max, fine) => ({ d, min, max, fine });

// Distance to a closed 2D outline (after Inigo Quilez).
function outline(pts) {
  const p = pts.filter((a, i) => { const b = pts[(i + 1) % pts.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) > SMALL; });
  const n = p.length, X = p.map((a) => a[0]), Y = p.map((a) => a[1]);
  const EX = X.map((x, i) => X[(i + 1) % n] - x), EY = Y.map((y, i) => Y[(i + 1) % n] - y), L = EX.map((e, i) => e * e + EY[i] * EY[i]);
  return (x, y) => {
    let best = Infinity, inside = false;
    for (let i = 0; i < n; i++) {
      const wx = x - X[i], wy = y - Y[i], t = Math.min(1, Math.max(0, (wx * EX[i] + wy * EY[i]) / L[i]));
      const dx = wx - EX[i] * t, dy = wy - EY[i] * t, d = dx * dx + dy * dy;
      if (d < best) best = d;
      const below = wy >= 0, next = y >= Y[i] + EY[i];
      if (below !== next && (EX[i] * wy > EY[i] * wx) === (EY[i] > 0)) inside = !inside;
    }
    return inside ? -Math.sqrt(best) : Math.sqrt(best);
  };
}

/** Curve through every point. */
function smoothLine(p, closed, steps = 10) {
  const n = p.length, at = (i) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]), out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let s = 0; s < steps; s++) {
    const t = s / steps, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)));
  }
  if (!closed) out.push(p[n - 1]);
  return out;
}

/** Replace each corner with an arc of radius r, or the largest that fits. */
function roundCorners(p, r, closed) {
  if (!r) return p;
  const n = p.length, out = [];
  p.forEach((c, i) => {
    if (!closed && (i === 0 || i === n - 1)) return out.push(c);
    const a = p[(i + n - 1) % n], b = p[(i + 1) % n], u = [a[0] - c[0], a[1] - c[1]], v = [b[0] - c[0], b[1] - c[1]];
    const lu = Math.hypot(...u), lv = Math.hypot(...v);
    if (lu < SMALL || lv < SMALL) return out.push(c);
    const half = Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (lu * lv)))) / 2;
    if (half > 1.55 || half < 0.02) return out.push(c);
    const cut = Math.min(r / Math.tan(half), lu * 0.49, lv * 0.49), R = cut * Math.tan(half);
    const from = [c[0] + u[0] / lu * cut, c[1] + u[1] / lu * cut], to = [c[0] + v[0] / lv * cut, c[1] + v[1] / lv * cut];
    const mid = [u[0] / lu + v[0] / lv, u[1] / lu + v[1] / lv], lm = Math.hypot(...mid), far = R / Math.sin(half);
    const o = [c[0] + mid[0] / lm * far, c[1] + mid[1] / lm * far], a0 = Math.atan2(from[1] - o[1], from[0] - o[0]);
    let turn = Math.atan2(to[1] - o[1], to[0] - o[0]) - a0;
    if (turn > Math.PI) turn -= 2 * Math.PI; if (turn < -Math.PI) turn += 2 * Math.PI;
    for (let s = 0; s <= 6; s++) out.push([o[0] + Math.cos(a0 + turn * s / 6) * R, o[1] + Math.sin(a0 + turn * s / 6) * R]);
  });
  return out;
}

const range = (list, k) => list.reduce(([lo, hi], p) => [Math.min(lo, p[k]), Math.max(hi, p[k])], [Infinity, -Infinity]);

// A flat outline spun around Y. Mirroring it across the axis keeps the axis itself solid.
function spin(line, r = 0) {
  const pts = roundCorners([[0, line[0][1]], ...line, [0, line.at(-1)[1]]].filter((p, i, all) => !i || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > SMALL), r, false);
  const d2 = outline([...pts, ...pts.map(([x, y]) => [-x, y]).reverse()]), R = range(pts, 0)[1], [lo, hi] = range(pts, 1);
  return solid((x, y, z) => d2(Math.sqrt(x * x + z * z), y), [-R, lo, -R], [R, hi, R], Math.min(R / 14, (hi - lo) / 3));
}

const PRIMITIVES = {
  box(v, path, { round }) {
    const h = vector(v, path, 3, SMALL).map((x) => x / 2), r = Math.min(round, ...h);
    return solid((x, y, z) => {
      const a = Math.abs(x) - h[0] + r, b = Math.abs(y) - h[1] + r, c = Math.abs(z) - h[2] + r;
      const A = Math.max(a, 0), B = Math.max(b, 0), C = Math.max(c, 0);
      return Math.sqrt(A * A + B * B + C * C) + Math.min(Math.max(a, b, c), 0) - r;
    }, h.map((x) => -x), h, Math.min(...h) / 1.5);
  },
  sphere(v, path) {
    const r = number(v, path, SMALL);
    return solid((x, y, z) => Math.sqrt(x * x + y * y + z * z) - r, [-r, -r, -r], [r, r, r], r / 16);
  },
  cylinder(v, path, { round }) {
    const [r, h] = vector(v, path, 2, SMALL);
    return spin([[r, -h / 2], [r, h / 2]], round);
  },
  cone(v, path, { round }) {
    const [a, b, h] = vector(v, path, 3, 0);
    if (!h || !(a || b)) fail(path, 'needs a height and at least one radius above 0');
    return spin([[a, -h / 2], [b, h / 2]], round);
  },
  torus(v, path) {
    const [R, r] = vector(v, path, 2, SMALL);
    return solid((x, y, z) => { const q = Math.sqrt(x * x + z * z) - R; return Math.sqrt(q * q + y * y) - r; }, [-R - r, -r, -R - r], [R + r, r, R + r], r / 7);
  },
  lathe(v, path, { round }) {
    only(v, path, ['points', 'smooth']);
    const p = points(v.points, `${path}.points`, 2, 2);
    if (p.some(([r]) => r < 0)) fail(`${path}.points`, 'the first number is a radius and cannot be negative');
    // Overshoot of the smooth curve must not cross the axis.
    return spin(v.smooth ? smoothLine(p, false).map(([r, y]) => [Math.max(r, 0), y]) : p, v.smooth ? 0 : round);
  },
  extrude(v, path, { round }) {
    only(v, path, ['points', 'depth', 'smooth']);
    const p = points(v.points, `${path}.points`, 2, 3), h = number(v.depth, `${path}.depth`, SMALL) / 2, r = Math.min(round, h);
    const line = v.smooth ? smoothLine(p, true) : roundCorners(p, round, true), d2 = outline(line), [x0, x1] = range(line, 0), [y0, y1] = range(line, 1);
    return solid((x, y, z) => {
      const a = d2(x, y) + r, b = Math.abs(z) - h + r, A = Math.max(a, 0), B = Math.max(b, 0);
      return Math.sqrt(A * A + B * B) + Math.min(Math.max(a, b), 0) - r;
    }, [x0, y0, -h], [x1, y1, h], Math.min(x1 - x0, y1 - y0, h * 2) / (v.smooth ? 24 : 3));
  },
  tube(v, path) {
    only(v, path, ['points', 'radius', 'smooth', 'closed']);
    let p = points(v.points, `${path}.points`, 3, 2);
    const radii = Array.isArray(v.radius) ? vector(v.radius, `${path}.radius`, p.length, 0) : p.map(() => number(v.radius, `${path}.radius`, SMALL));
    p = p.map((q, i) => [...q, radii[i]]);
    if (v.smooth) p = smoothLine(p, v.closed).map((q) => [q[0], q[1], q[2], Math.max(q[3], 0)]); // the radius follows the curve too
    if (v.closed) p.push(p[0]);
    const n = p.length - 1, P = Float64Array.from(p.flat());
    let steep = 0;
    const L = Float64Array.from({ length: n }, (_, i) => {
      const len = Math.hypot(P[i * 4 + 4] - P[i * 4], P[i * 4 + 5] - P[i * 4 + 1], P[i * 4 + 6] - P[i * 4 + 2]);
      if (len > SMALL) steep = Math.max(steep, Math.abs(P[i * 4 + 7] - P[i * 4 + 3]) / len);
      return Math.max(len * len, SMALL * SMALL);
    });
    const safe = 1 / Math.sqrt(1 + steep * steep), box = [0, 1, 2].map((k) => [Math.min(...p.map((q) => q[k] - q[3])), Math.max(...p.map((q) => q[k] + q[3]))]);
    return solid((x, y, z) => {
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        const o = i * 4, ex = P[o + 4] - P[o], ey = P[o + 5] - P[o + 1], ez = P[o + 6] - P[o + 2], wx = x - P[o], wy = y - P[o + 1], wz = z - P[o + 2];
        const t = Math.min(1, Math.max(0, (wx * ex + wy * ey + wz * ez) / L[i])), dx = wx - ex * t, dy = wy - ey * t, dz = wz - ez * t;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - P[o + 3] - (P[o + 7] - P[o + 3]) * t;
        if (d < best) best = d;
      }
      return best * safe;
    }, box.map((b) => b[0]), box.map((b) => b[1]), Math.max(...p.map((q) => q[3])) / 6);
  },
  group(v, path, { blend, count }) {
    if (!Array.isArray(v) || !v.length) fail(path, 'needs a list of shapes');
    return union(v.map((c, i) => compile(c, `${path}[${i}]`, count)), blend);
  },
};

const boxDistance = (s, x, y, z) => {
  const a = Math.max(s.min[0] - x, 0, x - s.max[0]), b = Math.max(s.min[1] - y, 0, y - s.max[1]), c = Math.max(s.min[2] - z, 0, z - s.max[2]);
  return Math.sqrt(a * a + b * b + c * c);
};
// Smallest of two distances, with the crease between them filled over width k.
const soften = (a, b, k) => { const h = k > 0 ? Math.max(k - Math.abs(a - b), 0) / k : 0; return Math.min(a, b) - h * h * k / 4; };

function union(list, k = 0) {
  if (list.length === 1) return list[0];
  return solid((x, y, z) => {
    let best = 1e9;
    for (const s of list) if (boxDistance(s, x, y, z) < best + k) best = soften(best, s.d(x, y, z), k);
    return best;
  }, AXES.map((_, i) => Math.min(...list.map((s) => s.min[i])) - k / 4), AXES.map((_, i) => Math.max(...list.map((s) => s.max[i])) + k / 4), Math.min(...list.map((s) => s.fine)));
}
const cut = (a, b, k) => solid((x, y, z) => { const d = a.d(x, y, z); return boxDistance(b, x, y, z) >= k - d ? d : -soften(-d, b.d(x, y, z), k); }, a.min, a.max, a.fine);
const keep = (a, b, k) => solid((x, y, z) => -soften(-a.d(x, y, z), -b.d(x, y, z), k), a.min.map((v, i) => Math.max(v, b.min[i])), a.max.map((v, i) => Math.min(v, b.max[i])), a.fine);

const corners = ({ min, max }) => Array.from({ length: 8 }, (_, i) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]);

// m may rotate, mirror and move, but not scale.
function place(s, m) {
  const c = corners(s).map(([x, y, z]) => AXES.map((_, i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12]));
  const [a, b, e, , f, g, h, , i, j, k, , X, Y, Z] = m;
  return solid((x, y, z) => { x -= X; y -= Y; z -= Z; return s.d(a * x + b * y + e * z, f * x + g * y + h * z, i * x + j * y + k * z); },
    AXES.map((_, n) => Math.min(...c.map((p) => p[n]))), AXES.map((_, n) => Math.max(...c.map((p) => p[n]))), s.fine);
}

const matrix = (position = [0, 0, 0], degrees = [0, 0, 0]) => modelMatrix({ position, rotation: degrees.map((d) => d * RAD), scale: 1 });

// ───────────────────────────── recipe to solid ─────────────────────────────

const SHAPE_KEYS = [...Object.keys(PRIMITIVES), 'round', 'shell', 'add', 'cut', 'keep', 'blend', 'twist', 'scale', 'mirror', 'at', 'turn', 'ring', 'repeat'];

const total = (count, path) => { if ((count.n = (count.n ?? 0) + 1) > MAX_COPIES) fail(path, `more than ${MAX_COPIES} shapes and copies`); };

// Matrices for `ring` and `repeat`, outermost first.
function copies(node, path) {
  let list = [matrix()];
  if (node.ring !== undefined) {
    const n = number(node.ring, `${path}.ring`, 1);
    if (!Number.isInteger(n) || n > MAX_COPIES) fail(`${path}.ring`, `needs a whole number up to ${MAX_COPIES}`);
    list = Array.from({ length: n }, (_, i) => matrix([0, 0, 0], [0, 360 * i / n, 0]));
  }
  if (node.repeat !== undefined) {
    only(node.repeat, `${path}.repeat`, ['count', 'step']);
    const count = vector(node.repeat.count, `${path}.repeat.count`, 3, 1), step = vector(node.repeat.step, `${path}.repeat.step`, 3);
    if (!count.every(Number.isInteger) || list.length * count[0] * count[1] * count[2] > MAX_COPIES) fail(`${path}.repeat.count`, `needs whole numbers, ${MAX_COPIES} copies at most`);
    const spots = [];
    for (let x = 0; x < count[0]; x++) for (let y = 0; y < count[1]; y++) for (let z = 0; z < count[2]; z++) spots.push(matrix([x, y, z].map((v, i) => (v - (count[i] - 1) / 2) * step[i])));
    list = spots.flatMap((s) => list.map((m) => mul(s, m)));
  }
  return list;
}

function placement(node, path) {
  return matrix(node.at && vector(node.at, `${path}.at`, 3), node.turn && vector(node.turn, `${path}.turn`, 3));
}

// Everything in a node except where it stands: at, turn, ring and repeat.
function body(node, path, count) {
  total(count, path);
  const kinds = Object.keys(PRIMITIVES).filter((k) => k in node);
  if (kinds.length !== 1) fail(path, `needs exactly one of ${Object.keys(PRIMITIVES).join(', ')}, got ${kinds.join(' and ') || 'none'}`);
  const opt = (k) => (node[k] === undefined ? 0 : number(node[k], `${path}.${k}`, 0)), round = opt('round'), blend = opt('blend'), shell = opt('shell');
  let s = PRIMITIVES[kinds[0]](node[kinds[0]], `${path}.${kinds[0]}`, { round, blend, count });
  if (shell) { const f = s.d; s = solid((x, y, z) => { const d = f(x, y, z); return Math.max(d, -d - shell); }, s.min, s.max, Math.min(s.fine, shell / 2)); }
  for (const [key, join] of [['add', (a, b) => union([a, b], blend)], ['cut', (a, b) => cut(a, b, blend)], ['keep', (a, b) => keep(a, b, blend)]]) {
    if (node[key] === undefined) continue;
    if (!Array.isArray(node[key])) fail(`${path}.${key}`, 'needs a list of shapes');
    node[key].forEach((c, i) => { s = join(s, compile(c, `${path}.${key}[${i}]`, count)); });
  }
  if (node.twist) {
    const k = number(node.twist, `${path}.twist`) * RAD, f = s.d, R = Math.max(...corners(s).map((c) => Math.hypot(c[0], c[2]))), safe = 1 / Math.sqrt(1 + (k * R) ** 2);
    s = solid((x, y, z) => { const c = Math.cos(k * y), n = Math.sin(k * y); return f(c * x - n * z, y, n * x + c * z) * safe; }, [-R, s.min[1], -R], [R, s.max[1], R], s.fine);
  }
  if (node.scale !== undefined) {
    const k = vector(Array.isArray(node.scale) ? node.scale : [node.scale, node.scale, node.scale], `${path}.scale`, 3, SMALL), f = s.d, safe = Math.min(...k);
    s = solid((x, y, z) => f(x / k[0], y / k[1], z / k[2]) * safe, s.min.map((v, i) => v * k[i]), s.max.map((v, i) => v * k[i]), s.fine * safe);
  }
  return s;
}

function reflected(s, node, path) {
  if (node.mirror === undefined) return s;
  const axis = AXES.indexOf(node.mirror);
  if (axis < 0) fail(`${path}.mirror`, "needs 'x', 'y' or 'z'");
  const flip = matrix();
  flip[axis * 5] = -1;
  return union([s, place(s, flip)]);
}

function compile(node, path, count) {
  only(node, path, SHAPE_KEYS);
  const s = reflected(place(body(node, path, count), placement(node, path)), node, path), all = copies(node, path);
  all.forEach(() => total(count, path));
  return all.length === 1 ? s : union(all.map((m) => place(s, m)));
}

// ───────────────────────────── solid to triangles ─────────────────────────────

/** Dual contouring: one vertex per surface cell, placed where the surfaces around it meet, so edges stay sharp. */
function polygonise(s, cell, path) {
  // The odd offset keeps flat faces from landing exactly on grid planes.
  const o = s.min.map((v) => v - cell * 2.37), n = s.max.map((v, i) => Math.ceil((v - o[i]) / cell) + 3), [nx, ny, nz] = n;
  if (!n.every((v) => v > 0 && Number.isFinite(v))) fail(path, 'nothing is left of this shape. Either a cut removed all of it, or it is thinner than its detail');
  if (nx * ny * nz > MAX_POINTS) fail(path, `detail ${cell} is too fine for a part this size; use ${(cell * Math.cbrt(nx * ny * nz / MAX_POINTS) * 1.05).toPrecision(2)} or more, or split the part`);
  const step = [1, nx, nx * ny], grid = new Float32Array(nx * ny * nz).fill(NaN);
  const value = (i, j, k) => {
    const at = i + nx * (j + ny * k);
    let v = grid[at];
    if (v !== v) v = grid[at] = s.d(o[0] + i * cell, o[1] + j * cell, o[2] + k * cell);
    return v;
  };
  const e = cell * 1e-3;
  const slope = (x, y, z) => {
    const a = s.d(x + e, y - e, z - e), b = s.d(x - e, y - e, z + e), c = s.d(x - e, y + e, z - e), d = s.d(x + e, y + e, z + e);
    const u = a - b - c + d, v = -a - b + c + d, w = -a + b - c + d, l = Math.sqrt(u * u + v * v + w * w) || 1;
    return [u / l, v / l, w / l];
  };

  const hits = [], cells = new Map(), quads = [], B = 8, reach = (B / 2 + 1) * cell * Math.sqrt(3);
  for (let bk = 0; bk < nz - 1; bk += B) for (let bj = 0; bj < ny - 1; bj += B) for (let bi = 0; bi < nx - 1; bi += B) {
    if (Math.abs(s.d(o[0] + (bi + B / 2) * cell, o[1] + (bj + B / 2) * cell, o[2] + (bk + B / 2) * cell)) > reach) continue;
    for (let k = bk; k < Math.min(bk + B, nz - 1); k++) for (let j = bj; j < Math.min(bj + B, ny - 1); j++) for (let i = bi; i < Math.min(bi + B, nx - 1); i++) {
      const v = value(i, j, k), here = i + nx * (j + ny * k);
      for (let axis = 0; axis < 3; axis++) {
        const w = value(i + (axis === 0), j + (axis === 1), k + (axis === 2));
        if (v < 0 === w < 0) continue;
        // Close in on the surface from both sides.
        const p = [o[0] + i * cell, o[1] + j * cell, o[2] + k * cell], base = p[axis];
        let lo = 0, hi = 1, a = v, b = w, t = a / (a - b);
        for (let step = 0; step < 4; step++) {
          p[axis] = base + t * cell;
          const m = s.d(p[0], p[1], p[2]);
          if (m < 0 === a < 0) { lo = t; a = m; } else { hi = t; b = m; }
          t = step & 1 ? (lo + hi) / 2 : lo + (hi - lo) * (a === b ? 0.5 : a / (a - b));
        }
        p[axis] = base + t * cell;
        const hit = hits.push([p, slope(p[0], p[1], p[2])]) - 1, u = step[(axis + 1) % 3], q = step[(axis + 2) % 3];
        const around = [here, here - u, here - u - q, here - q];
        for (const c of around) { const list = cells.get(c); list ? list.push(hit) : cells.set(c, [hit]); }
        quads.push(v < 0 ? around : around.reverse(), hit);
      }
    }
  }

  // Is there an edge between these points, or only a tight curve? Closing in on a curve flattens it, an edge stays.
  const creased = (list) => {
    let a, b, least = 2;
    for (const i of list) for (const j of list) { const c = along(hits[i][1], hits[j][1]); if (c < least) { least = c; a = hits[i]; b = hits[j]; } }
    for (let step = 0; step < 5; step++) {
      const p = a[0].map((v, i) => (v + b[0][i]) / 2), d = s.d(p[0], p[1], p[2]), n = slope(p[0], p[1], p[2]);
      const q = p.map((v, i) => v - n[i] * d), mid = [q, slope(q[0], q[1], q[2])];
      if (along(a[1], mid[1]) < along(mid[1], b[1])) b = mid; else a = mid;
    }
    return along(a[1], b[1]) < 0.9;
  };

  const vertices = new Map();
  for (const [c, list] of cells) {
    const mass = [0, 0, 0], mean = [0, 0, 0];
    for (const h of list) for (let i = 0; i < 3; i++) { mass[i] += hits[h][0][i] / list.length; mean[i] += hits[h][1][i]; }
    const l = Math.hypot(...mean) || 1, sharp = list.some((h) => (hits[h][1][0] * mean[0] + hits[h][1][1] * mean[1] + hits[h][1][2] * mean[2]) / l < 0.9) && creased(list);
    if (!sharp) {
      // On a curve, the average point dropped onto the surface keeps the volume true.
      const d = s.d(mass[0], mass[1], mass[2]), m = slope(mass[0], mass[1], mass[2]), p = mass.map((v, i) => v - m[i] * d);
      vertices.set(c, { p, n: slope(p[0], p[1], p[2]), made: new Map() });
      continue;
    }
    // Least-squares meeting point of the planes, held near their average where they do not decide it.
    let xx = 0.02, xy = 0, xz = 0, yy = 0.02, yz = 0, zz = 0.02, X = 0, Y = 0, Z = 0;
    for (const h of list) {
      const [p, m] = hits[h], d = m[0] * (p[0] - mass[0]) + m[1] * (p[1] - mass[1]) + m[2] * (p[2] - mass[2]);
      xx += m[0] * m[0]; xy += m[0] * m[1]; xz += m[0] * m[2]; yy += m[1] * m[1]; yz += m[1] * m[2]; zz += m[2] * m[2];
      X += m[0] * d; Y += m[1] * d; Z += m[2] * d;
    }
    const A = yy * zz - yz * yz, D = xz * yz - xy * zz, E = xy * yz - xz * yy, det = xx * A + xy * D + xz * E;
    const F = xx * zz - xz * xz, G = xy * xz - xx * yz, H = xx * yy - xy * xy;
    const move = [(A * X + D * Y + E * Z) / det, (D * X + F * Y + G * Z) / det, (E * X + G * Y + H * Z) / det];
    const index = [c % nx, Math.floor(c / nx) % ny, Math.floor(c / step[2])];
    const p = mass.map((v, i) => Math.min(o[i] + (index[i] + 1) * cell, Math.max(o[i] + index[i] * cell, v + move[i])));
    vertices.set(c, { p, n: null, made: new Map() });
  }

  const positions = [], normals = [], indices = [];
  // Smooth points share one normal. Points on an edge get one per face, so the edge stays crisp.
  const corner = (vertex, face) => {
    const m = vertex.n ?? face, key = vertex.n ? 0 : Math.round(m[0] * 12) * 625 + Math.round(m[1] * 12) * 25 + Math.round(m[2] * 12);
    let at = vertex.made.get(key);
    if (at === undefined) { vertex.made.set(key, at = positions.length / 3); positions.push(...vertex.p); normals.push(...m); }
    return at;
  };
  const span = (a, b) => (a.p[0] - b.p[0]) ** 2 + (a.p[1] - b.p[1]) ** 2 + (a.p[2] - b.p[2]) ** 2;
  for (let i = 0; i < quads.length; i += 2) {
    const v = quads[i].map((c) => vertices.get(c)), f = hits[quads[i + 1]][1], [a, b, c, d] = v.map((x) => corner(x, f));
    // Split along the crease if there is one, otherwise along the shorter diagonal.
    const ac = !v[0].n && !v[2].n, bd = !v[1].n && !v[3].n;
    if (ac === bd ? span(v[0], v[2]) <= span(v[1], v[3]) : ac) indices.push(a, b, c, a, c, d); else indices.push(a, b, d, b, c, d);
  }
  if (!indices.length) fail(path, 'nothing is left of this shape. Either a cut removed all of it, or it is thinner than its detail');
  return geometry({ positions, normals, indices });
}

const PART_KEYS = [...SHAPE_KEYS, 'name', 'material', 'detail', 'grain'];

// Smallest rounding anywhere in a node, so the mesh can be fine enough to show it.
const finest = (node) => Math.min(node.round || Infinity, node.blend || Infinity, node.shell || Infinity, ...['add', 'cut', 'keep', 'group'].flatMap((k) => (Array.isArray(node[k]) ? node[k].map(finest) : [])));

/** Turn a recipe into geometry without touching the GPU. Returns one entry per part. */
export function compileModel(recipe) {
  only(recipe, 'recipe', ['name', 'detail', 'materials', 'parts']);
  if (!Array.isArray(recipe.parts) || !recipe.parts.length || recipe.parts.length > MAX_PARTS) fail('recipe.parts', `needs a list of 1 to ${MAX_PARTS} parts`);
  const named = recipe.materials === undefined ? {} : recipe.materials;
  if (!isObject(named)) fail('recipe.materials', 'needs an object');
  const count = {};
  const parts = recipe.parts.map((part, i) => {
    const path = `parts[${i}]${isObject(part) && part.name ? ` (${part.name})` : ''}`;
    only(part, path, PART_KEYS);
    if (part.grain !== undefined && !AXES.includes(part.grain)) fail(`${path}.grain`, "needs 'x', 'y' or 'z'");
    const spec = Object.hasOwn(named, part.material) ? named[part.material] : part.material ?? 'plastic';
    const material = checkMaterial(typeof spec === 'string' ? { use: spec } : spec, `${path}.material`);
    // Copies share one mesh. A mirrored part is meshed whole, because mirroring turns triangles inside out.
    let shape = body(part, path, count), spots = copies(part, path);
    const stand = placement(part, path);
    if (part.mirror === undefined) spots = spots.map((m) => mul(m, stand)); else shape = reflected(place(shape, stand), part, path);
    spots.forEach(() => total(count, path));
    return { part, path, shape, material: part.grain ? { ...material, grain: part.grain } : material, spots };
  });
  const reach = parts.flatMap(({ shape, spots }) => spots.flatMap((m) => { const b = place(shape, m); return [b.min, b.max]; }));
  const whole = Math.max(...AXES.map((_, k) => range(reach, k)[1] - range(reach, k)[0]));
  return parts.map(({ part, path, shape, material, spots }, i) => {
    const size = Math.max(...shape.max.map((v, k) => v - shape.min[k])), detail = part.detail ?? recipe.detail;
    // Small parts of a large model get fewer triangles, but never so few that a thin sheet slips through the grid.
    const cell = detail === undefined
      ? Math.max(Math.min(size / 32, shape.fine, finest(part) / 2), Math.min(Math.max(size / 150, whole / 500), shape.fine * 2))
      : number(detail, `${path}.detail`, SMALL);
    return { name: part.name ?? `part ${i + 1}`, geometry: polygonise(shape, cell, path), material, spots };
  });
}

// ───────────────────────────── materials ─────────────────────────────

const same = (c) => [c, c];
const metal = (tint, noise = {}) => ({ tile: 0.4, noise: { scale: 6, bump: 0.0004, ao: 0, colors: same(tint), roughness: [0.08, 0.24], metalness: [1, 1], ...noise } });
const brushed = { scale: [96, 1], octaves: 3, bump: 0.0008, roughness: [0.2, 0.42] };
const STEEL = [0.56, 0.57, 0.58], COPPER = [0.95, 0.64, 0.54];
const wood = (dark, light) => ({ tile: 0.5, noise: { size: 1024, type: 'wood', scale: [18, 1], bump: 0.002, ao: 0.6, colors: [dark, light], roughness: [0.68, 0.42] } });

/** Ready materials. `noise` goes to engine.bakeNoise, the rest straight into the material. */
export const MATERIALS = {
  oak: wood('#6b4426', '#bd8f5c'),
  walnut: wood('#24140c', '#6a432b'),
  pine: wood('#a8743c', '#e3bf86'),
  steel: metal(STEEL),
  brushedSteel: metal(STEEL, brushed),
  gold: metal([1, 0.71, 0.29]),
  brass: metal([0.89, 0.72, 0.36]),
  copper: metal(COPPER),
  blackMetal: metal([0.09, 0.092, 0.095], { roughness: [0.3, 0.5] }),
  agedCopper: { tile: 0.5, noise: { scale: 3, warp: 0.5, level: 0.4, bump: 0.004, colors: [COPPER, '#4f9c86'], roughness: [0.22, 0.95], metalness: [1, 0] } },
  rustedIron: { tile: 0.5, noise: { scale: 4, warp: 0.5, level: 0.4, bump: 0.006, colors: [STEEL, '#5a1f08'], roughness: [0.25, 1], metalness: [1, 0] } },
  plastic: { roughness: 0.38 },
  gloss: { roughness: 0.12 },
  rubber: { color: '#1c1c1d', tile: 0.05, noise: { scale: 16, bump: 0.004, colors: same('#ffffff'), roughness: [0.95, 0.75] } },
  ceramic: { color: '#eceae4', tile: 0.3, noise: { scale: 4, octaves: 3, bump: 0.0006, ao: 0, colors: same('#ffffff'), roughness: [0.1, 0.2] } },
  terracotta: { tile: 0.3, noise: { scale: 6, bump: 0.004, colors: ['#8f4a2f', '#c27350'], roughness: [0.95, 0.8] } },
  glass: { transmission: 1, roughness: 0.02, color: '#f4faf8' },
  frostedGlass: { transmission: 1, roughness: 0.4, color: '#f2f6f6' },
  marble: { tile: 0.8, noise: { size: 1024, type: 'veins', scale: 2, octaves: 6, warp: 0.5, bump: 0, ao: 0, colors: ['#ebe8e2', '#5d5a58'], roughness: [0.1, 0.22] } },
  granite: { tile: 0.3, noise: { scale: 40, octaves: 3, bump: 0.0005, ao: 0, colors: ['#26272a', '#c9c4bd'], roughness: [0.2, 0.35] } },
  concrete: { tile: 1, noise: { scale: 4, octaves: 8, bump: 0.004, colors: ['#75736f', '#aaa7a1'], roughness: [0.95, 0.8] } },
  brick: { tile: 0.9, noise: { size: 1024, type: 'brick', scale: [4, 12], bump: 0.012, colors: ['#b8afa3', '#7c2f1c'], roughness: [1, 0.8] } },
  leather: { tile: 0.12, noise: { type: 'cells', scale: 26, warp: 0.3, bump: 0.006, colors: ['#2c170e', '#74401f'], roughness: [0.75, 0.42] } },
  cotton: { tile: 0.08, noise: { type: 'weave', scale: 40, bump: 0.007, colors: ['#9b9489', '#e8e2d6'], roughness: [1, 0.85] } },
  denim: { tile: 0.06, noise: { type: 'weave', scale: 40, bump: 0.007, colors: ['#101b30', '#4a6690'], roughness: [1, 0.85] } },
  skin: { color: '#c98a69', roughness: 0.45, subsurface: { color: [0.9, 0.3, 0.18], radius: 0.012 } },
  wax: { color: '#e6c88f', roughness: 0.35, subsurface: { color: [0.95, 0.6, 0.3], radius: 0.02 } },
  jade: { color: '#6fae86', roughness: 0.22, subsurface: { color: [0.45, 0.85, 0.5], radius: 0.02 } },
};

const MATERIAL_KEYS = ['use', 'color', 'colors', 'roughness', 'metalness', 'emissive', 'normalScale', 'aoStrength', 'tile', 'grain', 'transmission', 'thickness', 'subsurface'];

function checkMaterial(m, path) {
  only(m, path, MATERIAL_KEYS);
  if (m.use !== undefined && !Object.hasOwn(MATERIALS, m.use)) fail(path, `unknown material "${m.use}". Use: ${Object.keys(MATERIALS).join(', ')}`);
  if (m.colors && !MATERIALS[m.use]?.noise) fail(path, '"colors" needs a patterned material; use "color" here');
  if (m.colors && (!Array.isArray(m.colors) || m.colors.length !== 2)) fail(`${path}.colors`, 'needs two colours, for the low and the high parts of the pattern');
  for (const [key, c] of [['color', m.color], ['emissive', m.emissive], ...(m.colors ?? []).map((c) => ['colors', c])]) {
    if (c !== undefined && !/^#[0-9a-f]{6}$/i.test(c)) vector(c, `${path}.${key}`, 3, 0);
  }
  for (const k of ['roughness', 'metalness', 'normalScale', 'aoStrength', 'tile', 'transmission', 'thickness']) if (m[k] !== undefined) number(m[k], `${path}.${k}`, 0);
  if (m.grain !== undefined && !AXES.includes(m.grain)) fail(`${path}.grain`, "needs 'x', 'y' or 'z'");
  if (m.subsurface !== undefined) number(only(m.subsurface, `${path}.subsurface`, ['color', 'radius']).radius, `${path}.subsurface.radius`, SMALL);
  return m;
}

const baked = new WeakMap();

/** A ready material by name, with optional changes: material(engine, 'oak', { tile: 1 }). */
export function material(engine, name, changes = {}) {
  const { use, colors, ...rest } = checkMaterial({ use: name, ...changes }, 'material');
  const { noise, ...preset } = MATERIALS[use] ?? {};
  if (!noise) return { ...preset, ...rest };
  const options = { size: 512, ...noise, ...(colors && { colors }) }, key = JSON.stringify(options);
  if (!baked.has(engine)) baked.set(engine, new Map());
  const store = baked.get(engine);
  if (!store.has(key)) store.set(key, engine.bakeNoise(options));
  return { ...store.get(key), ...preset, ...rest };
}

// ───────────────────────────── recipe to scene ─────────────────────────────

/** Build a recipe and add it to the scene. Move the returned model with its position, rotation and scale. */
export function addModel(engine, recipe, { position = [0, 0, 0], rotation = [0, 0, 0], scale = 1 } = {}) {
  const parts = compileModel(recipe), model = { name: recipe.name ?? 'Model', position, rotation, scale };
  model.meshes = parts.flatMap((part) => {
    const { use, ...changes } = part.material, look = material(engine, use, changes);
    return part.spots.map((local) => engine.add(part.geometry, look, { parent: model, local }));
  });
  model.triangles = parts.reduce((sum, p) => sum + p.geometry.indices.length / 3 * p.spots.length, 0);
  model.remove = () => model.meshes.forEach((m) => engine.remove(m));
  return model;
}
