import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import Module from '../site/vendor/manifold.js';
import * as g from '../site/generator.js';

const wasm = await Module(); wasm.setup();
const opt = (nx, ny, stack, ears = false, bed = 256) => ({ nx, ny, stack, ears, bedX: bed, bedY: bed });

// Every edge must be shared by exactly two faces, in opposite directions, after coordinates are rounded for the file.
function watertight(items) {
  for (const mesh of new Set(items.map(i => i.mesh))) {
    const ids = new Map(), idx = [];
    for (let i = 0; i < mesh.v.length; i += mesh.p) {
      const k = [0, 1, 2].map(a => mesh.v[i + a].toFixed(5)).join();
      if (!ids.has(k)) ids.set(k, ids.size);
      idx.push(ids.get(k));
    }
    assert.equal(ids.size, idx.length, 'no two vertices collapse together');
    const edges = new Set();
    for (let i = 0; i < mesh.t.length; i += 3) for (let e = 0; e < 3; e++) {
      const k = mesh.t[i + e] + '>' + mesh.t[i + (e + 1) % 3];
      assert.ok(!edges.has(k), 'edge used twice'); edges.add(k);
    }
    for (const k of edges) assert.ok(edges.has(k.split('>').reverse().join('>')), 'open edge');
  }
}
const box = items => {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const { mesh, z, flip } of items) for (let i = 0; i < mesh.v.length; i += mesh.p) {
    const p = [mesh.v[i], flip ? -mesh.v[i + 1] : mesh.v[i + 1], (flip ? g.PLATE_H - mesh.v[i + 2] : mesh.v[i + 2]) + z];
    p.forEach((c, a) => { lo[a] = Math.min(lo[a], c); hi[a] = Math.max(hi[a], c); });
  }
  return { lo, hi };
};

for (const [nx, ny, n, ears] of [[1, 1, 1], [1, 6, 3], [2, 2, 2, true], [4, 4, 4], [5, 3, 10], [5, 5, 10, true], [6, 6, 3, true]])
  test(`${nx}x${ny} x${n}${ears ? ' with ears' : ''} is watertight and the right size`, () => {
    const o = opt(nx, ny, n, ears), b = g.buildStack(wasm, o);
    watertight(b.plates); watertight(b.separators);
    const { lo, hi } = box(b.plates);
    assert.ok(Math.abs(hi[2] - g.stackHeight(n)) < 1e-4 && Math.abs(lo[2]) < 1e-6);
    if (!ears) assert.ok(Math.abs(hi[0] - lo[0] - g.tileSize(nx)) < 1e-3 && Math.abs(hi[1] - lo[1] - g.tileSize(ny)) < 1e-3);
    assert.ok(hi[0] <= 127.001 && hi[1] <= 127.001, 'stays on the bed');
  });

test('limits follow the bed', () => {
  assert.equal(g.maxCells(256), 6); assert.equal(g.maxCells(180), 4); assert.equal(g.maxCells(350), 8);
  assert.throws(() => g.buildStack(wasm, opt(7, 1, 2)));
  assert.throws(() => g.buildStack(wasm, opt(2, 2, 21)));
});
test('tower sits in a cell for odd and even grids', () => {
  assert.equal(g.towerCell(5), 0); assert.equal(g.towerCell(4), 21);
  assert.ok(g.TOWER + 2 * g.TOWER_BRIM < 36.3 - 2);
  const t = g.towerPosition(opt(5, 5, 10)); assert.ok(Math.abs(t.x - 113.3) < 1e-9 && Math.abs(t.y - 113.3) < 1e-9);
  assert.ok(Math.abs(g.towerPosition(opt(4, 5, 10)).x - 134.3) < 1e-9);
});
test('peanuts cover the largest layout', () => { assert.ok(g.peanutCount(opt(5, 5, 10)) >= 52); assert.equal(g.peanutCount(opt(1, 1, 5)), 0); });
test('template holds two filaments and nothing personal', async () => {
  const s = await readFile(new URL('../site/template/p2s.json', import.meta.url), 'utf8'), t = JSON.parse(s);
  assert.equal(t.filament_settings_id.length, 2); assert.equal(t.flush_volumes_matrix.length, 4);
  assert.ok(!/DesignerUserId|C:\\\\|\/Users\//.test(s));
});
