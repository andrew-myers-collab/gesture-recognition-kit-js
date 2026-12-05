'use strict';
// The 22 window features. Order and names are fixed.
const { fsum } = require('./pyfmt');

const CHANNELS = ['ax', 'ay', 'az', 'm'];
const NAMES = [].concat(...CHANNELS.map((c) => ['mean', 'std', 'min', 'max'].map((s) => c + '_' + s)),
  ['sma', 'm_energy', 'm_mcr', 'm_domfreq', 'm_dompow', 'corr_xz']);

const mean = (v) => fsum(v) / v.length;
const std = (v, mu) => Math.sqrt(fsum(v.map((x) => (x - mu) * (x - mu))) / v.length);

const tableCache = new Map();
function tables(n) {
  if (!tableCache.has(n)) {
    const idx = Array.from({ length: n }, (_, j) => j);
    tableCache.set(n, [idx.map((j) => Math.cos(2 * Math.PI * j / n)), idx.map((j) => Math.sin(2 * Math.PI * j / n))]);
  }
  return tableCache.get(n);
}

// Frequency (Hz) and power of the strongest DFT bin k = 1..N/2. Lowest k wins ties.
function dominant(d, rate) {
  const n = d.length;
  const [cos, sin] = tables(n);
  let bestK = 0;
  let bestP = 0;
  for (let k = 1; k <= Math.floor(n / 2); k++) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const j = (k * i) % n;
      re += d[i] * cos[j];
      im += d[i] * sin[j];
    }
    const p = re * re + im * im;
    if (p > bestP) { bestK = k; bestP = p; }
  }
  if (bestP < 1e-12) return [0, 0];
  return [bestK * rate / n, bestP * 2 / (n * n)];
}

function compute(ax, ay, az, rate = 50) {
  const n = ax.length;
  const m = ax.map((x, i) => Math.sqrt(x * x + ay[i] * ay[i] + az[i] * az[i]));
  const out = [];
  const stats = {};
  CHANNELS.forEach((name, c) => {
    const v = [ax, ay, az, m][c];
    const mu = mean(v);
    const sd = std(v, mu);
    stats[name] = [mu, sd];
    out.push(mu, sd, Math.min(...v), Math.max(...v));
  });
  const mMean = stats.m[0];
  const d = m.map((x) => x - mMean);
  const sma = fsum(ax.map((x, i) => Math.abs(x) + Math.abs(ay[i]) + Math.abs(az[i]))) / n;
  const energy = fsum(d.map((x) => x * x)) / n;
  let cross = 0;
  for (let i = 1; i < n; i++) if ((d[i - 1] >= 0) !== (d[i] >= 0)) cross++;
  const mcr = n > 1 ? cross / (n - 1) : 0;
  const [freq, power] = dominant(d, rate);
  const [mx, sx] = stats.ax;
  const [mz, sz] = stats.az;
  let corr = 0;
  if (sx !== 0 && sz !== 0) {
    corr = fsum(ax.map((x, i) => (x - mx) * (az[i] - mz))) / n / (sx * sz);
  }
  return out.concat([sma, energy, mcr, freq, power, corr]);
}

module.exports = { NAMES, compute, dominant };
