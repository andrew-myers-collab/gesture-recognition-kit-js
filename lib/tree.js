'use strict';
// CART-style binary tree with Gini impurity (after Breiman et al. 1984).
const EPS = 1e-12;

// Counts keep insertion order, so the float sums match the original.
function giniCounts(counts, n) {
  if (!n) return 0;
  let s = 0;
  for (const c of counts.values()) s += (c / n) * (c / n);
  return 1 - s;
}

function count(labels) {
  const m = new Map();
  for (const l of labels) m.set(l, (m.get(l) || 0) + 1);
  return m;
}

const gini = (labels) => giniCounts(count(labels), labels.length);

function majority(y) {
  const counts = count(y);
  const top = Math.max(...counts.values());
  return [...counts.keys()].filter((l) => counts.get(l) === top).sort()[0];
}

// Returns [gain, feature, threshold] or null.
function bestSplit(X, y, minLeaf = 1) {
  const n = y.length;
  const parent = gini(y);
  let best = null;
  for (let f = 0; f < X[0].length; f++) {
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => X[a][f] - X[b][f]);
    const left = new Map();
    const right = count(y);
    for (let pos = 0; pos < n - 1; pos++) {
      const i = order[pos];
      left.set(y[i], (left.get(y[i]) || 0) + 1);
      right.set(y[i], right.get(y[i]) - 1);
      const v = X[i][f];
      const next = X[order[pos + 1]][f];
      if (v === next) continue;
      const nl = pos + 1;
      const nr = n - pos - 1;
      if (nl < minLeaf || nr < minLeaf) continue;
      let thr = (v + next) / 2;
      if (thr >= next) thr = v;
      const gain = parent - nl / n * giniCounts(left, nl) - nr / n * giniCounts(right, nr);
      if (best === null || gain > best[0] + EPS) best = [gain, f, thr]; // ties keep lowest feature, lowest threshold
    }
  }
  return best;
}

function build(X, y, maxDepth = 6, minLeaf = 2, depth = 0) {
  const n = y.length;
  const leaf = { leaf: majority(y), n };
  if (new Set(y).size === 1 || depth >= maxDepth || n < 2 * minLeaf) return leaf;
  const best = bestSplit(X, y, minLeaf);
  if (best === null || best[0] <= EPS) return leaf;
  const [, f, thr] = best;
  const li = [];
  const ri = [];
  for (let i = 0; i < n; i++) (X[i][f] <= thr ? li : ri).push(i);
  return {
    f, thr,
    left: build(li.map((i) => X[i]), li.map((i) => y[i]), maxDepth, minLeaf, depth + 1),
    right: build(ri.map((i) => X[i]), ri.map((i) => y[i]), maxDepth, minLeaf, depth + 1),
  };
}

function predict(node, x) {
  while (!Object.hasOwn(node, 'leaf')) node = x[node.f] <= node.thr ? node.left : node.right;
  return node.leaf;
}

module.exports = { gini, bestSplit, build, predict };
