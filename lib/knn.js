'use strict';
// k-nearest-neighbor vote (Cover and Hart 1967). Inputs are already scaled.
const { fsum } = require('./pyfmt');

function predict(trainX, trainY, k, x) {
  const dist = trainX.map((t, i) => [Math.sqrt(fsum(t.map((a, j) => (a - x[j]) * (a - x[j])))), i]);
  dist.sort((a, b) => a[0] - b[0] || a[1] - b[1]); // equal distances: lower index first
  const votes = new Map();
  const total = new Map();
  for (const [d, i] of dist.slice(0, k)) {
    const lab = trainY[i];
    votes.set(lab, (votes.get(lab) || 0) + 1);
    total.set(lab, (total.get(lab) || 0) + d);
  }
  const top = Math.max(...votes.values());
  const tied = [...votes.keys()].filter((l) => votes.get(l) === top);
  // lowest distance sum first, then label name
  tied.sort((a, b) => total.get(a) - total.get(b) || (a < b ? -1 : a > b ? 1 : 0));
  return tied[0];
}

module.exports = { predict };
