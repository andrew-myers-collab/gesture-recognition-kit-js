'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const features = require('../lib/features');
const { makeWindows } = require('../lib/windows');
const knn = require('../lib/knn');
const tree = require('../lib/tree');
const metrics = require('../lib/metrics');
const scale = require('../lib/scale');
const { readTrace } = require('../lib/traces');
const { tmpdir, writeTrace, goodRows, run } = require('./helpers');

test('22 feature names in the documented order', () => {
  assert.equal(features.NAMES.length, 22);
  assert.deepEqual(features.NAMES.slice(0, 5), ['ax_mean', 'ax_std', 'ax_min', 'ax_max', 'ay_mean']);
  assert.deepEqual(features.NAMES.slice(16), ['sma', 'm_energy', 'm_mcr', 'm_domfreq', 'm_dompow', 'corr_xz']);
});

test('constant window: zero spread, no frequency, zero correlation', () => {
  const n = 16;
  const f = features.compute(Array(n).fill(0), Array(n).fill(0), Array(n).fill(9.80665));
  const get = (name) => f[features.NAMES.indexOf(name)];
  assert.equal(get('az_std'), 0);
  assert.equal(get('m_domfreq'), 0);
  assert.equal(get('m_dompow'), 0);
  assert.equal(get('corr_xz'), 0);
  assert.equal(get('sma'), 9.80665);
});

test('a pure sine finds the right frequency', () => {
  const n = 128;
  const sine = Array.from({ length: n }, (_, i) => Math.sin(2 * Math.PI * 4 * i / n));
  const [freq, power] = features.dominant(sine, 50);
  assert.equal(freq, 4 * 50 / n);
  assert.ok(Math.abs(power - 0.5) < 1e-9);
});

test('windows: count, tail, and sorted-first label on a tie', () => {
  const dir = tmpdir();
  const rows = goodRows(10).map((r, i) => (i >= 4 ? [...r.slice(0, 4), 'RUN'] : r));
  const t = readTrace(writeTrace(dir, 'W', rows));
  const a = makeWindows(t, 4, 2, 0.5);
  assert.equal(a.windows.length, 4);
  assert.equal(a.tail, 0);
  assert.equal(a.windows[1].label, 'RUN'); // samples 2..5: two WALK, two RUN, tie goes to RUN
  const b = makeWindows(t, 4, 3, 0.5);
  assert.equal(b.tail, 0 + (10 - ((b.windows.length - 1) * 3 + 4)));
});

test('windows: purity drop and short trace', () => {
  const dir = tmpdir();
  const rows = goodRows(8).map((r, i) => (i >= 4 ? [...r.slice(0, 4), 'RUN'] : r));
  const t = readTrace(writeTrace(dir, 'P', rows));
  const r = makeWindows(t, 4, 2, 0.9);
  assert.equal(r.dropped, 1);
  assert.equal(r.windows.length, 2);
  const short = makeWindows(t, 20, 2, 0.8);
  assert.deepEqual([short.windows.length, short.tail], [0, 8]);
});

test('scale: z-score and a zero std becomes 1', () => {
  const { mean, std } = scale.fit([[1, 5], [3, 5]]);
  assert.deepEqual(mean, [2, 5]);
  assert.deepEqual(std, [1, 1]);
  assert.deepEqual(scale.apply([3, 5], mean, std), [1, 0]);
});

test('knn: majority vote and index order on equal distances', () => {
  const X = [[0], [1], [2], [10]];
  const y = ['B', 'A', 'A', 'B'];
  assert.equal(knn.predict(X, y, 3, [1.2]), 'A');
  assert.equal(knn.predict(X, y, 1, [0.5]), 'B'); // equal distance: lower index (B) first
});

test('knn: a vote tie goes to the lowest distance sum, then the name', () => {
  assert.equal(knn.predict([[0], [3]], ['B', 'A'], 2, [1]), 'B'); // sums 1 and 2
  assert.equal(knn.predict([[0], [2]], ['B', 'A'], 2, [1]), 'A'); // equal sums: name
});

test('tree: gini values', () => {
  assert.equal(tree.gini(['A', 'A', 'A']), 0);
  assert.equal(tree.gini(['A', 'B']), 0.5);
});

test('tree: midpoint threshold, left is x <= thr, and min-leaf blocks a split', () => {
  const X = [[1], [2], [8], [9]];
  const y = ['A', 'A', 'B', 'B'];
  const [gain, f, thr] = tree.bestSplit(X, y, 1);
  assert.deepEqual([gain, f, thr], [0.5, 0, 5]);
  assert.equal(tree.bestSplit([[1], [2], [3]], ['A', 'B', 'B'], 2), null);
  const root = tree.build(X, y, 6, 2);
  assert.equal(tree.predict(root, [5]), 'A');
  assert.equal(tree.predict(root, [5.1]), 'B');
});

test('tree: stops at max depth and on a pure node, with a majority leaf', () => {
  const X = [[1], [2], [3], [4]];
  const y = ['A', 'B', 'A', 'B'];
  assert.deepEqual(tree.build(X, y, 0, 1), { leaf: 'A', n: 4 }); // tie: sorted-first
  assert.deepEqual(tree.build([[1], [2]], ['B', 'B'], 6, 1), { leaf: 'B', n: 2 });
});

test('tree: ties keep the lowest feature index', () => {
  const X = [[1, 1], [2, 2], [8, 8], [9, 9]];
  const [, f] = tree.bestSplit(X, ['A', 'A', 'B', 'B'], 1);
  assert.equal(f, 0);
});

test('metrics: matrix, precision, recall, accuracy and kappa', () => {
  const m = metrics.compute(['A', 'A', 'B', 'B'], ['A', 'B', 'B', 'B']);
  assert.deepEqual(m.cm, { A: { A: 1, B: 1 }, B: { A: 0, B: 2 } });
  assert.equal(m.per_class.A.precision, 1);
  assert.equal(m.per_class.A.recall, 0.5);
  assert.equal(m.accuracy, 0.75);
  assert.equal(m.kappa, 0.5);
  assert.equal(m.macro_n, 2);
});

test('metrics: an undefined F1 is n/a and macro-F1 uses the defined ones', () => {
  const m = metrics.compute(['A', 'A'], ['A', 'B']);
  assert.equal(m.per_class.B.precision, 0);
  assert.equal(m.per_class.B.recall, null);
  assert.equal(m.per_class.B.f1, null);
  assert.equal(m.macro_n, 1);
  const same = metrics.compute(['A', 'A'], ['A', 'A']);
  assert.equal(same.kappa, null); // p_e = 1
});

test('MDL001 warns when a class has too few training windows', () => {
  const dir = tmpdir();
  const rows = (label, t0) => goodRows(40, label).map((r, i) => [((t0 + i + 1) * 0.02).toFixed(3), ...r.slice(1)]);
  writeTrace(dir, 'A1', rows('WALK', 0), 'S01');
  writeTrace(dir, 'A2', rows('STILL', 0), 'S02');
  writeTrace(dir, 'A3', rows('WALK', 0), 'S03');
  const r = run('evaluate', '--traces', dir, '--model', 'knn', '--test-subjects', 'S03', '--window', '8', '--hop', '8', '--k', '9');
  assert.match(r.out, /MDL001 warning -: class (STILL|WALK) has \d+ training window\(s\), fewer than 9/);
});

test('MDL002 fires when a subject is in both sets', () => {
  const r = run('evaluate', '--traces', 'samples/traces', '--model', 'tree', '--test-subjects', 'S05', '--train-subjects', 'S04,S05');
  assert.equal(r.code, 1);
  assert.match(r.out, /MDL002 error -: subject\(s\) in both train and test sets: S05/);
});

test('MDL002 does not fire for a clean split', () => {
  const r = run('evaluate', '--traces', 'samples/traces', '--model', 'tree', '--test-subjects', 'S05');
  assert.equal(r.code, 0);
  assert.equal(r.out.includes('MDL002'), false);
});

test('MDL003 fires for a model file with wrong feature names', () => {
  const model = path.join(tmpdir(), 'bad.json');
  fs.writeFileSync(model, JSON.stringify({ kind: 'tree', feature_names: ['x'], scale: {}, root: {} }));
  const r = run('predict', '--traces', 'samples/traces/DEMO-T001.csv', '--model-file', model);
  assert.equal(r.code, 1);
  assert.match(r.out, /^MDL003 error -: model file kind or feature names do not match this version/);
});

test('WIN001 and WIN002 are info findings listed by check', () => {
  const r = run('check', '--traces', 'samples/traces/DEMO-T025.csv');
  assert.equal(r.code, 0);
  assert.match(r.out, /WIN001 info DEMO-T025: 1 window\(s\) dropped for purity < 0\.8/);
  assert.match(r.out, /WIN002 info DEMO-T025: 48 tail sample\(s\) dropped/);
});
