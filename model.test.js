// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { compileModel, MATERIALS } from './halo3d-model.js';

const one = (shape) => compileModel({ parts: [shape] })[0].geometry;

/** Volume of the mesh. Fails if there is a hole, or if normals disagree with the triangles. */
function measure(g) {
  const edges = new Map(), at = (i) => g.positions.subarray(i * 3, i * 3 + 3), name = (p) => p.join();
  let volume = 0, wrong = 0;
  for (let i = 0; i < g.indices.length; i += 3) {
    const ids = [...g.indices.subarray(i, i + 3)], [a, b, c] = ids.map(at);
    const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
    volume += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6;
    const area = Math.hypot(...n), m = g.normals.subarray(ids[0] * 3, ids[0] * 3 + 3);
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < -0.2 * area) wrong += area / 2;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const there = `${name(p)}|${name(q)}`, back = `${name(q)}|${name(p)}`;
      if (edges.get(back)) edges.set(back, edges.get(back) - 1); else edges.set(there, (edges.get(there) ?? 0) + 1);
    }
  }
  assert.equal([...edges.values()].filter(Boolean).length, 0, 'mesh has holes');
  assert.ok(wrong < 1e-3, `normals disagree with ${wrong} m² of surface`);
  return volume;
}

const square = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
const cases = {
  box: [{ box: [1, 0.6, 0.4] }, 0.24],
  'turned box': [{ box: [1, 0.6, 0.4], turn: [20, 35, 50], at: [3, 1, 2] }, 0.24],
  sphere: [{ sphere: 0.5 }, Math.PI / 6],
  cylinder: [{ cylinder: [0.3, 1] }, Math.PI * 0.09],
  cone: [{ cone: [0.5, 0, 1] }, Math.PI / 12],
  torus: [{ torus: [0.5, 0.15] }, 2 * Math.PI ** 2 * 0.5 * 0.0225],
  extrude: [{ extrude: { points: square, depth: 0.5 } }, 0.5],
  'extrude drawn the other way round': [{ extrude: { points: [...square].reverse(), depth: 0.5 } }, 0.5],
  lathe: [{ lathe: { points: [[0.4, 0], [0.4, 0.5]] } }, Math.PI * 0.08],
  tube: [{ tube: { points: [[0, 0, 0], [0, 1, 0]], radius: 0.2 } }, Math.PI * 0.04 + 4 / 3 * Math.PI * 0.008],
  'hole through a box': [{ box: [1, 0.4, 1], cut: [{ cylinder: [0.2, 1] }] }, 0.4 - Math.PI * 0.016],
  shell: [{ sphere: 0.5, shell: 0.1, detail: 0.012 }, 4 / 3 * Math.PI * (0.125 - 0.064)],
  keep: [{ sphere: 0.5, keep: [{ box: [2, 1, 2], at: [0, 0.5, 0] }] }, Math.PI / 12],
  scale: [{ sphere: 0.5, scale: [1, 0.5, 2] }, Math.PI / 6],
  mirror: [{ box: [0.2, 0.2, 0.2], at: [0.5, 0, 0], mirror: 'x' }, 0.016],
  'nested ring': [{ group: [{ box: [0.2, 0.2, 0.2], at: [0.6, 0, 0], ring: 5 }] }, 0.04],
  twist: [{ box: [0.4, 1, 0.4], twist: 90 }, 0.16],
};
for (const [name, [shape, volume]] of Object.entries(cases)) {
  test(`${name}: closed, facing out, right volume`, () => {
    const v = measure(one(shape));
    assert.ok(Math.abs(v / volume - 1) < 0.02, `volume ${v}, expected ${volume}`);
  });
}

test('box corners stay sharp', () => {
  const { positions } = one({ box: [1, 1, 1] });
  assert.ok(Math.abs(Math.max(...positions) - 0.5) < 0.004);
  let nearest = Infinity;
  for (let i = 0; i < positions.length; i += 3) nearest = Math.min(nearest, Math.hypot(positions[i] - 0.5, positions[i + 1] - 0.5, positions[i + 2] - 0.5));
  assert.ok(nearest < 0.006, `corner is ${nearest} off`);
});

test('a small rounded rim is smooth, not creased', () => {
  const { positions, indices } = one({ cylinder: [0.085, 0.022], round: 0.006, detail: 0.003 });
  assert.equal(new Set(Array.from({ length: positions.length / 3 }, (_, i) => positions.subarray(i * 3, i * 3 + 3).join())).size, positions.length / 3);
  assert.ok(indices.length);
});

test('ring and repeat share one mesh between copies', () => {
  const [p] = compileModel({ parts: [{ box: [0.1, 1, 0.1], at: [0.4, 0, 0], ring: 6, repeat: { count: [2, 1, 1], step: [3, 0, 0] } }] });
  assert.equal(p.spots.length, 12);
  assert.ok(Math.abs(p.spots[0][12] - (-1.5 + 0.4)) < 1e-6);
});

test('mistakes say where they are', () => {
  const bad = (recipe, message) => assert.throws(() => compileModel(recipe), message);
  bad({}, /recipe\.parts/);
  bad({ parts: [{ boxx: [1, 1, 1] }] }, /parts\[0\]: unknown key "boxx"/);
  bad({ parts: [{ name: 'leg', box: [1, 1] }] }, /\(leg\)\.box: needs 3 numbers/);
  bad({ parts: [{ box: [1, 1, 1], sphere: 1 }] }, /exactly one/);
  bad({ parts: [{ box: [1, 1, 1], cut: [{ box: [2, 2, 2] }] }] }, /nothing is left/);
  bad({ parts: [{ box: [1, 1, 1], material: 'oka' }] }, /unknown material "oka"/);
  bad({ parts: [{ box: [1, 1, 1], material: 'constructor' }] }, /unknown material/);
  bad({ parts: [{ box: [1, 1, 1], detail: 0.0001 }] }, /too fine/);
  bad({ parts: [{ box: [1, 1, 1], ring: 1e9 }] }, /whole number/);
});

test('every material name is accepted', () => {
  for (const use of Object.keys(MATERIALS)) compileModel({ parts: [{ sphere: 1, detail: 0.3, material: use }] });
});

test('the bundled examples and the recipe in MODELS.md build', async () => {
  const { readFile, readdir } = await import('node:fs/promises');
  const files = await readdir(new URL('./models/', import.meta.url));
  const recipes = await Promise.all(files.map((f) => readFile(new URL(`./models/${f}`, import.meta.url), 'utf8')));
  recipes.push((await readFile(new URL('./MODELS.md', import.meta.url), 'utf8')).match(/```json\r?\n([\s\S]*?)```/)[1]);
  for (const text of recipes) assert.ok(compileModel(JSON.parse(text)).length);
});
