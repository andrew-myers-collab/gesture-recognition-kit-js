'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { run, tmpdir, writeTrace, goodRows, HEADER } = require('./helpers');

const TRACES = 'samples/traces';
const EVAL = ['evaluate', '--traces', TRACES, '--model', 'tree', '--test-subjects', 'S05,S06'];

test('evaluate exits 0 with the text report', () => {
  const r = run(...EVAL);
  assert.equal(r.code, 0);
  assert.match(r.out, /macro-F1/);
});

test('evaluate csv has one row per class', () => {
  const r = run('evaluate', '--traces', TRACES, '--model', 'tree', '--test-subjects', 'S06', '--format', 'csv');
  assert.equal(r.out.split('\n')[0], 'true,precision,recall,f1,support,pred_RUN,pred_SHAKE,pred_STILL,pred_WALK');
  assert.equal(r.out.trim().split('\n').length, 5);
});

test('evaluate --out writes the file and prints nothing', () => {
  const out = path.join(tmpdir(), 'r.txt');
  const r = run(...EVAL, '--out', out);
  assert.equal(r.code, 0);
  assert.equal(r.out, '');
  assert.match(fs.readFileSync(out, 'utf8'), /accuracy 1\.000/);
});

test('check on the planted defects exits 1 and lists every TRC code', () => {
  const r = run('check', '--traces', 'samples/defects/traces');
  assert.equal(r.code, 1);
  for (const c of ['TRC001', 'TRC002', 'TRC003', 'TRC004', 'TRC005', 'TRC006']) assert.ok(r.out.includes(c), c);
});

test('check with no findings prints a line and exits 0', () => {
  const dir = tmpdir();
  writeTrace(dir, 'OK', goodRows(128));
  const r = run('check', '--traces', dir);
  assert.equal(r.code, 0);
  assert.equal(r.out, 'no findings\n');
});

test('features writes a header and one row per window', () => {
  const r = run('features', '--traces', 'samples/traces/DEMO-T001.csv');
  const lines = r.out.trim().split('\n');
  assert.equal(r.code, 0);
  assert.equal(lines[0].split(',').length, 26);
  assert.equal(lines.length, 1 + 22);
});

test('train then predict gives the same labels as evaluate would', () => {
  const model = path.join(tmpdir(), 'model.json');
  const t = run('train', '--traces', TRACES, '--model', 'tree', '--out', model, '--train-subjects', 'S01,S02,S03,S04');
  assert.equal(t.code, 0);
  assert.match(t.out, /^trained tree on 352 windows -> /);
  const p = run('predict', '--traces', 'samples/traces/DEMO-T001.csv', '--model-file', model, '--format', 'json');
  const rows = JSON.parse(p.out);
  assert.equal(rows.length, 22);
  assert.ok(rows.every((x) => x.trace === 'DEMO-T001' && x.predicted === rows[0].predicted));
});

test('exit 2: missing path', () => {
  const r = run('check', '--traces', 'no/such/folder');
  assert.equal(r.code, 2);
  assert.match(r.err, /^error: path not found/);
});

test('exit 2: empty folder, empty file, bad header', () => {
  const dir = tmpdir();
  assert.equal(run('check', '--traces', dir).code, 2);
  const empty = path.join(dir, 'e.csv');
  fs.writeFileSync(empty, '');
  assert.equal(run('check', '--traces', empty).code, 2);
  const bad = path.join(dir, 'b.csv');
  fs.writeFileSync(bad, 'a,b,c\n1,2,3\n');
  const r = run('check', '--traces', bad);
  assert.equal(r.code, 2);
  assert.match(r.err, /bad header/);
});

test('exit 2: short row', () => {
  const file = path.join(tmpdir(), 's.csv');
  fs.writeFileSync(file, HEADER + 'x,S01,0.02,1,2\n');
  const r = run('check', '--traces', file);
  assert.equal(r.code, 2);
  assert.match(r.err, /row 1 has 5 columns/);
});

test('exit 2: bad values and wrong options', () => {
  assert.equal(run('check', '--traces', TRACES, '--rate', '0').code, 2);
  assert.equal(run('check', '--traces', TRACES, '--window', '1').code, 2);
  assert.equal(run('check', '--traces', TRACES, '--purity', '1.5').code, 2);
  assert.equal(run('check', '--traces', TRACES, '--rate', 'fast').code, 2);
  assert.equal(run('check', '--traces', TRACES, '--format', 'xml').code, 2);
  assert.equal(run('check', '--traces', TRACES, '--bogus', '1').code, 2);
  assert.equal(run('check').code, 2);
  assert.equal(run('nothing').code, 2);
  assert.equal(run().code, 2);
  assert.equal(run(...EVAL, '--k', '0').code, 2);
  assert.equal(run(...EVAL, '--max-depth', '-1').code, 2);
});

test('exit 2: unknown test subject and missing model file', () => {
  const r = run('evaluate', '--traces', TRACES, '--model', 'tree', '--test-subjects', 'S99');
  assert.equal(r.code, 2);
  assert.match(r.err, /no windows for test subject\(s\): S99/);
  assert.equal(run('predict', '--traces', TRACES, '--model-file', 'none.json').code, 2);
});

test('option value with an equals sign works', () => {
  assert.equal(run('check', '--traces=' + TRACES, '--format=json').code, 0);
});

test('demo exits 0 and prints the summary lines', () => {
  const r = run('demo');
  assert.equal(r.code, 0);
  assert.match(r.out, /^evaluate tree test S05,S06: windows 192  accuracy 1\.000  macro-F1 1\.000  kappa 1\.000  exit 0$/m);
  assert.match(r.out, /^evaluate knn  test S05,S06: windows 192/m);
  assert.match(r.out, /^check planted defects: 12 finding\(s\), codes TRC001 TRC002 TRC003 TRC004 TRC005 TRC006 WIN002  exit 1$/m);
  assert.match(r.out, /demo ok\n$/);
});

test('demo through bin/cli.js exits 0', () => {
  const r = require('node:child_process').spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'cli.js'), 'demo'], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /demo ok/);
});
