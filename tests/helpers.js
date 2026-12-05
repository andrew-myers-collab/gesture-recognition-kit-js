'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { main } = require('../lib/cli');

const ROOT = path.join(__dirname, '..');
const HEADER = 'trace,subject,t_s,ax,ay,az,label\n';

// Run the command line in the project root. Returns { code, out, err }.
function run(...argv) {
  process.chdir(ROOT);
  let out = '';
  let err = '';
  const code = main(argv, { out: (s) => { out += s; }, err: (s) => { err += s; } });
  return { code, out, err };
}

function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'gk-'));
}

// Rows are [t, ax, ay, az, label] arrays. Returns the file path.
function writeTrace(dir, name, rows, subject = 'S01', header = HEADER) {
  const file = path.join(dir, name + '.csv');
  fs.writeFileSync(file, header + rows.map((r) => `${name},${subject},${r.join(',')}\n`).join(''));
  return file;
}

function goodRows(n = 10, label = 'WALK') {
  return Array.from({ length: n }, (_, i) => [((i + 1) * 0.02).toFixed(3), 0, 0, 9.80665, label]);
}

module.exports = { ROOT, HEADER, run, tmpdir, writeTrace, goodRows };
