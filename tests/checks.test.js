'use strict';
// One or more tests per rule ID: it fires, and it does not fire.
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkTrace, hasError } = require('../lib/checks');
const { readTrace } = require('../lib/traces');
const { tmpdir, writeTrace, goodRows } = require('./helpers');

function codes(rows, subject = 'S01') {
  const file = writeTrace(tmpdir(), 'T1', rows, subject);
  return checkTrace(readTrace(file));
}
const has = (findings, code) => findings.some((f) => f.code === code);

test('clean trace gives no findings', () => {
  assert.deepEqual(codes(goodRows(10)), []);
});

test('TRC001 fires when t_s does not rise', () => {
  const rows = goodRows(10);
  rows[5][0] = rows[4][0];
  const f = codes(rows).find((x) => x.code === 'TRC001');
  assert.equal(f.severity, 'error');
  assert.equal(f.message, 't_s not strictly rising at row 6 (1 time(s))');
});

test('TRC002 fires for a gap larger than 10 percent and not for a small one', () => {
  const gap = goodRows(10);
  gap[6][0] = '0.300';
  const f = codes(gap).find((x) => x.code === 'TRC002');
  assert.equal(f.severity, 'warning');
  assert.match(f.message, /^\d+ time step\(s\) off nominal 0\.0200 s; largest 0\.\d{3} s$/);
  const small = goodRows(10);
  small.forEach((r, i) => { r[0] = (i * 0.0205).toFixed(4); });
  assert.equal(has(codes(small), 'TRC002'), false);
});

test('TRC003 fires for text, empty, NaN and infinite values', () => {
  for (const bad of ['abc', '', 'nan', 'inf']) {
    const rows = goodRows(10);
    rows[2][2] = bad;
    const f = codes(rows).find((x) => x.code === 'TRC003');
    assert.equal(f.message, '1 bad value(s); first at row 3 column ay', bad);
  }
});

test('TRC004 fires for 3 saturated samples in a row, not for 2', () => {
  const three = goodRows(10);
  for (const i of [3, 4, 5]) three[i][1] = 200;
  assert.equal(codes(three).find((x) => x.code === 'TRC004').message, '1 saturated run(s) at |a| >= 16 g');
  const two = goodRows(10);
  for (const i of [3, 4]) two[i][1] = 200;
  assert.equal(has(codes(two), 'TRC004'), false);
});

test('TRC005 fires for an unknown label', () => {
  const rows = goodRows(10);
  rows[1][4] = 'JOG';
  assert.equal(codes(rows).find((x) => x.code === 'TRC005').message, "unknown label(s): 'JOG'");
});

test('TRC006 fires when one trace has two subjects', () => {
  const dir = tmpdir();
  const file = writeTrace(dir, 'T2', goodRows(4));
  const text = require('node:fs').readFileSync(file, 'utf8').replace('T2,S01,0.060', 'T2,S02,0.060');
  require('node:fs').writeFileSync(file, text);
  const f = checkTrace(readTrace(file)).find((x) => x.code === 'TRC006');
  assert.equal(f.message, 'more than one subject: S01, S02');
});

test('hasError tells errors from warnings', () => {
  assert.equal(hasError([{ severity: 'warning' }]), false);
  assert.equal(hasError([{ severity: 'warning' }, { severity: 'error' }]), true);
});
