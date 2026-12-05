'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fsum, repr, fixed, general, dumps, csvLine } = require('../lib/pyfmt');

test('fsum is exact where plain addition is not', () => {
  assert.equal(fsum([0.1, 0.2, 0.3]), 0.6);
  assert.equal(fsum([1e100, 1, -1e100]), 1);
  assert.equal(fsum([0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1]), 1);
  assert.equal(fsum([]), 0);
});

test('fsum of a constant window gives exact zero spread', () => {
  const v = Array(128).fill(9.80665);
  const mu = fsum(v) / v.length;
  assert.equal(fsum(v.map((x) => (x - mu) * (x - mu))), 0);
});

test('repr writes floats like Python', () => {
  assert.equal(repr(1), '1.0');
  assert.equal(repr(0.02), '0.02');
  assert.equal(repr(1e-5), '1e-05');
  assert.equal(repr(0.0001), '0.0001');
  assert.equal(repr(1.5e-7), '1.5e-07');
  assert.equal(repr(1e16), '1e+16');
  assert.equal(repr(123456789012345.0), '123456789012345.0');
  assert.equal(repr(-0.5), '-0.5');
  assert.equal(repr(0.1 + 0.2), '0.30000000000000004');
});

test('fixed rounds half to even on exact ties', () => {
  assert.equal(fixed(0.0625, 3), '0.062');
  assert.equal(fixed(0.1875, 3), '0.188');
  assert.equal(fixed(1, 3), '1.000');
  assert.equal(fixed(2 / 3, 3), '0.667');
  assert.equal(fixed(0.02, 4), '0.0200');
});

test('general writes numbers like %g', () => {
  assert.equal(general(0.8), '0.8');
  assert.equal(general(16), '16');
  assert.equal(general(0.0000123), '1.23e-05');
});

test('dumps matches the Python JSON layout', () => {
  assert.equal(dumps({ a: [], b: {}, precision: 1, n: 2 }, 2), '{\n  "a": [],\n  "b": {},\n  "precision": 1.0,\n  "n": 2\n}');
  assert.equal(dumps({ x: [1, 2.5], y: 'a' }, null), '{"x": [1.0, 2.5], "y": "a"}');
  assert.equal(dumps({ k: 'caf' + String.fromCharCode(233) }, null), '{"k": "caf\\u00e9"}');
  assert.equal(dumps([null, true], 2), '[\n  null,\n  true\n]');
});

test('csvLine quotes only when needed', () => {
  assert.equal(csvLine(['a', 1, 'b,c', 'q"r']), 'a,1,"b,c","q""r"\n');
});
