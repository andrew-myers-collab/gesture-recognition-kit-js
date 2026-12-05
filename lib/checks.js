'use strict';
// Data checks TRC001 to TRC006 (see README for the table).
const { LABELS } = require('./labels');
const { fixed, general } = require('./pyfmt');

const G = 9.80665;
const finding = (code, severity, trace, message) => ({ code, severity, trace, message });
const hasError = (findings) => findings.some((f) => f.severity === 'error');
const sortedUnique = (list) => [...new Set(list)].sort();

function checkTrace(trace, rate = 50, rangeG = 16) {
  const out = [];
  const { name, rows } = trace;

  // TRC003: empty, non-numeric, NaN, or infinite values
  const bad = [];
  for (const r of rows) {
    for (const [col, v] of [['t_s', r.t], ['ax', r.ax], ['ay', r.ay], ['az', r.az]]) {
      if (v === null) bad.push([r.n, col]);
    }
  }
  if (bad.length) out.push(finding('TRC003', 'error', name, `${bad.length} bad value(s); first at row ${bad[0][0]} column ${bad[0][1]}`));

  // TRC001: time must rise strictly
  let prev = null;
  const back = [];
  const steps = [];
  for (const r of rows) {
    if (r.t === null) continue;
    if (prev !== null) {
      if (r.t <= prev) back.push(r.n);
      else steps.push(r.t - prev);
    }
    prev = r.t;
  }
  if (back.length) out.push(finding('TRC001', 'error', name, `t_s not strictly rising at row ${back[0]} (${back.length} time(s))`));

  // TRC002: step differs from 1/rate by more than 10%
  const nominal = 1 / rate;
  const off = steps.filter((s) => Math.abs(s - nominal) > 0.1 * nominal);
  if (off.length) {
    out.push(finding('TRC002', 'warning', name,
      `${off.length} time step(s) off nominal ${fixed(nominal, 4)} s; largest ${fixed(Math.max(...off), 3)} s`));
  }

  // TRC004: saturation, 3 or more samples in a row on one axis
  const limit = rangeG * G;
  let runs = 0;
  for (const axis of ['ax', 'ay', 'az']) {
    let n = 0;
    for (const r of rows) {
      if (r[axis] !== null && Math.abs(r[axis]) >= limit) {
        n++;
        if (n === 3) runs++;
      } else n = 0;
    }
  }
  if (runs) out.push(finding('TRC004', 'warning', name, `${runs} saturated run(s) at |a| >= ${general(rangeG)} g`));

  // TRC005: label outside the label set
  const labels = sortedUnique(rows.filter((r) => !LABELS.includes(r.label)).map((r) => r.label));
  if (labels.length) out.push(finding('TRC005', 'error', name, 'unknown label(s): ' + labels.map((l) => `'${l}'`).join(', ')));

  // TRC006: more than one subject
  const subjects = sortedUnique(rows.map((r) => r.subject));
  if (subjects.length > 1) out.push(finding('TRC006', 'error', name, 'more than one subject: ' + subjects.join(', ')));
  return out;
}

const checkTraces = (traces, rate = 50, rangeG = 16) => traces.flatMap((t) => checkTrace(t, rate, rangeG));

module.exports = { G, finding, hasError, checkTrace, checkTraces };
