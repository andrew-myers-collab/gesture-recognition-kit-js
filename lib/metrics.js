'use strict';
// Confusion matrix, per-class metrics, accuracy, macro-F1, Cohen's kappa (Cohen 1960).
const sum = (list) => list.reduce((a, b) => a + b, 0);

function compute(trueLabels, predLabels) {
  const labels = [...new Set([...trueLabels, ...predLabels])].sort();
  const cm = {};
  for (const t of labels) {
    cm[t] = {};
    for (const p of labels) cm[t][p] = 0;
  }
  trueLabels.forEach((t, i) => { cm[t][predLabels[i]]++; });
  const n = trueLabels.length;
  const rowSum = (c) => sum(Object.values(cm[c]));
  const colSum = (c) => sum(labels.map((t) => cm[t][c]));
  const perClass = {};
  for (const c of labels) {
    const row = rowSum(c);
    const col = colSum(c);
    const tp = cm[c][c];
    const precision = col ? tp / col : null;
    const recall = row ? tp / row : null;
    const f1 = precision !== null && recall !== null && precision + recall > 0
      ? 2 * precision * recall / (precision + recall) : null;
    perClass[c] = { precision, recall, f1, support: row };
  }
  const accuracy = n ? sum(labels.map((c) => cm[c][c])) / n : null;
  const defined = Object.values(perClass).map((v) => v.f1).filter((v) => v !== null);
  const macroF1 = defined.length ? sum(defined) / defined.length : null;
  let kappa = null;
  if (n) {
    const peNum = sum(labels.map((c) => rowSum(c) * colSum(c)));
    if (peNum !== n * n) {
      const pe = peNum / (n * n);
      kappa = (accuracy - pe) / (1 - pe);
    }
  }
  return {
    labels, cm, per_class: perClass, accuracy, macro_f1: macroF1, macro_n: defined.length,
    classes: labels.length, kappa, n,
  };
}

module.exports = { compute };
