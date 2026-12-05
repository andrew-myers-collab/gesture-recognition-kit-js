'use strict';
// z-score scaling. Fit on training data only.
const { fsum } = require('./pyfmt');

function fit(X) {
  const n = X.length;
  const mean = [];
  const std = [];
  for (let j = 0; j < X[0].length; j++) {
    const col = X.map((x) => x[j]);
    const mu = fsum(col) / n;
    const sd = Math.sqrt(fsum(col.map((v) => (v - mu) * (v - mu))) / n);
    mean.push(mu);
    std.push(sd !== 0 ? sd : 1);
  }
  return { mean, std };
}

const apply = (x, mean, std) => x.map((v, i) => (v - mean[i]) / std[i]);

module.exports = { fit, apply };
