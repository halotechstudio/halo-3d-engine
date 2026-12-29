// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { box, color, extractSun, geometry, parseHDR, plane, sphere, torusKnot } from './halo3d.js';

const hdr = (w, h, body, head = '#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n') =>
  new Uint8Array([...new TextEncoder().encode(`${head}-Y ${h} +X ${w}\n`), ...body]).buffer;

for (const [name, g] of Object.entries({ plane: plane(2), sphere: sphere(), box: box(1, 2, 3), torusKnot: torusKnot() })) {
  test(`${name}: triangles face the same way as their normals`, () => {
    const at = (a, i) => [...a.subarray(i * 3, i * 3 + 3)];
    for (let i = 0; i < g.indices.length; i += 3) {
      const [a, b, c] = g.indices.subarray(i, i + 3), [p, q, r] = [a, b, c].map((k) => at(g.positions, k));
      const u = q.map((v, k) => v - p[k]), w = r.map((v, k) => v - p[k]), n = at(g.normals, a);
      const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-5);
      assert.ok(face[0] * n[0] + face[1] * n[1] + face[2] * n[2] > -1e-9, `triangle ${i / 3}`);
    }
  });
}

test('geometry rejects missing normals', () => assert.throws(() => geometry({ positions: [0, 0, 0] }), /normal/));

test('colours convert from sRGB to linear', () => {
  assert.deepEqual(color('#ffffff'), [1, 1, 1]);
  assert.ok(Math.abs(color('#808080')[0] - 0.2159) < 1e-3);
  assert.throws(() => color('red'), /rrggbb/);
});

test('parseHDR reads flat and run-length rows', () => {
  assert.deepEqual([...parseHDR(hdr(1, 1, [128, 64, 0, 129])).data], [1, 0.5, 0, 1]);
  const rle = [2, 2, 0, 8, 136, 128, 8, 1, 2, 3, 4, 5, 6, 7, 8, 136, 0, 136, 129];
  const { data, width } = parseHDR(hdr(8, 1, rle));
  assert.equal(width, 8);
  assert.deepEqual([...data.slice(28)], [1, 8 / 128, 0, 1]);
});

test('parseHDR rejects bad files', () => {
  assert.throws(() => parseHDR(new TextEncoder().encode('PNG').buffer), /header/);
  assert.throws(() => parseHDR(hdr(8, 1, [2, 2, 0, 8, 136])), /truncated|corrupt/);
  assert.throws(() => parseHDR(hdr(4, 4, [1, 2, 3, 4])), /truncated/);
});

test('extractSun moves the excess into the light and finds its direction', () => {
  const image = { width: 64, height: 32, data: new Float32Array(64 * 32 * 4).fill(1) };
  const o = (8 * 64 + 48) * 4;
  image.data.set([1000, 500, 0], o);
  const { direction, color: c } = extractSun(image);
  assert.deepEqual([...image.data.slice(o, o + 3)], [20, 10, 0]);
  assert.ok(direction[1] > 0.6 && direction[2] > 0.6 && Math.abs(direction[0]) < 0.1);
  assert.ok(Math.abs(c[0] / c[1] - 2) < 1e-6 && c[2] === 0);
});
