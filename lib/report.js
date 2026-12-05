'use strict';
// Format the metrics and the findings as text, CSV, or JSON. Round only here.
const { fixed, dumps, csvLine } = require('./pyfmt');

const f3 = (v) => (v === null ? 'n/a' : fixed(v, 3));

const findingsText = (findings) => findings.map((f) => `${f.code} ${f.severity} ${f.trace}: ${f.message}\n`).join('');

function text(m, findings = []) {
  const labels = m.labels;
  const w = Math.max(...labels.map((x) => x.length), 5, 6) + 2;
  const lines = ['true\\pred'.padEnd(w + 4) + labels.map((x) => x.padStart(w)).join('') + 'total'.padStart(w)];
  for (const t of labels) {
    const row = m.cm[t];
    const total = labels.reduce((a, p) => a + row[p], 0);
    lines.push(t.padEnd(w + 4) + labels.map((p) => String(row[p]).padStart(w)).join('') + String(total).padStart(w));
  }
  const cols = labels.map((p) => labels.reduce((a, t) => a + m.cm[t][p], 0));
  lines.push('total'.padEnd(w + 4) + cols.map((c) => String(c).padStart(w)).join('') + String(m.n).padStart(w));
  lines.push('');
  for (const c of labels) {
    const p = m.per_class[c];
    lines.push(`${c.padEnd(8)}prec ${f3(p.precision)}  rec ${f3(p.recall)}  f1 ${f3(p.f1)}  support ${p.support}`);
  }
  lines.push('');
  lines.push(`accuracy ${f3(m.accuracy)}  macro-F1 ${f3(m.macro_f1)}  kappa ${f3(m.kappa)}  windows ${m.n}`);
  lines.push(`macro-F1 averaged over ${m.macro_n} of ${m.classes} classes`);
  let out = lines.join('\n') + '\n';
  const loud = findings.filter((f) => f.severity !== 'info');
  const quiet = findings.length - loud.length;
  if (loud.length || quiet) {
    out += '\nfindings\n' + findingsText(loud);
    if (quiet) out += `${quiet} info note(s) (WIN001/WIN002); run the check command to list them\n`;
  }
  return out;
}

function csvText(m) {
  let out = csvLine(['true', 'precision', 'recall', 'f1', 'support', ...m.labels.map((x) => 'pred_' + x)]);
  for (const c of m.labels) {
    const p = m.per_class[c];
    out += csvLine([c, f3(p.precision), f3(p.recall), f3(p.f1), p.support, ...m.labels.map((x) => m.cm[c][x])]);
  }
  return out;
}

const jsonText = (m, findings = []) => dumps({ ...m, findings }, 2) + '\n';

module.exports = { f3, findingsText, text, csvText, jsonText };
