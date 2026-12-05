'use strict';
// Cut a trace into fixed windows with overlap.
const { LABELS } = require('./labels');
const { usableRows } = require('./traces');

// Returns { windows, dropped, tail }. Window i covers samples [i*hop, i*hop + window).
function makeWindows(trace, window = 128, hop = 64, purity = 0.8) {
  const rows = usableRows(trace.rows);
  const n = rows.length;
  const count = n >= window ? Math.floor((n - window) / hop) + 1 : 0;
  const tail = count ? n - ((count - 1) * hop + window) : n;
  const windows = [];
  let dropped = 0;
  for (let i = 0; i < count; i++) {
    const seg = rows.slice(i * hop, i * hop + window);
    const counts = new Map(LABELS.map((l) => [l, 0]));
    for (const r of seg) counts.set(r.label, counts.get(r.label) + 1);
    const top = Math.max(...counts.values());
    const label = LABELS.find((l) => counts.get(l) === top); // sorted-first on ties
    if (top / window < purity) { dropped++; continue; }
    windows.push({
      trace: trace.name, subject: trace.subject, startS: seg[0].t, label,
      ax: seg.map((r) => r.ax), ay: seg.map((r) => r.ay), az: seg.map((r) => r.az),
    });
  }
  return { windows, dropped, tail };
}

module.exports = { makeWindows };
