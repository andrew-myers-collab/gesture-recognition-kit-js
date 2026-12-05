'use strict';
// Each folder in golden/ holds one case made by the original tool: case.json and the expected output.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, run, tmpdir } = require('./helpers');

const GOLDEN = path.join(ROOT, 'golden');
const read = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const cases = fs.readdirSync(GOLDEN, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

// Numbers of a CSV text must be equal to the golden numbers; other cells must be equal text.
function sameCsv(actual, expected) {
  const a = actual.split('\n').map((l) => l.split(','));
  const e = expected.split('\n').map((l) => l.split(','));
  assert.equal(a.length, e.length);
  a.forEach((row, i) => row.forEach((cell, j) => {
    if (Number.isNaN(Number(e[i][j])) || e[i][j] === '') assert.equal(cell, e[i][j]);
    else assert.equal(Number(cell), Number(e[i][j]));
  }));
}

for (const name of cases) {
  const spec = JSON.parse(read(path.join(GOLDEN, name, 'case.json')));
  const expected = read(path.join(GOLDEN, name, spec.expected));
  test(`golden ${name}`, () => {
    let argv = spec.argv;
    if (spec.model) {
      // predict cases: train a model with the port first, then predict
      const model = path.join(tmpdir(), 'model.json');
      const t = run('train', '--traces', 'samples/traces', '--model', spec.model, '--out', model, '--train-subjects', spec.train_subjects);
      assert.equal(t.code, 0);
      argv = [...spec.argv, '--model-file', model];
    }
    const r = run(...argv);
    assert.equal(r.code, spec.exit);
    if (spec.expected.endsWith('.json')) assert.deepEqual(JSON.parse(r.out), JSON.parse(expected));
    else if (name.includes('features')) sameCsv(r.out, expected);
    else assert.equal(r.out, expected);
  });
}

test('golden has at least 3 cases', () => {
  assert.ok(cases.length >= 3);
});
