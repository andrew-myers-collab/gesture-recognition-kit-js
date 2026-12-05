# gesture-recognition-kit-js

[![ci](https://github.com/andrew-myers-collab/gesture-recognition-kit-js/actions/workflows/ci.yml/badge.svg)](https://github.com/andrew-myers-collab/gesture-recognition-kit-js/actions/workflows/ci.yml)

Small accelerometer activity classifiers are often built with heavy libraries and checked with one accuracy number, so nobody can see which classes get confused or whether the same person was in both the train and the test set. This kit cuts 3-axis accelerometer traces into fixed windows, computes 22 stated features, trains a k-nearest-neighbor model and a decision tree with Node.js only (no npm packages), and prints a confusion matrix report with per-class metrics. It is a JavaScript port of `gesture-recognition-kit` (Python): same rules, same rule IDs, same numbers on the same data. It is a teaching and prototyping kit. It is not fit for medical, fall-detection, or safety use.

## Quick start

Needs Node.js 20 or later (tested on 22). No install step, no dependencies.

```
node bin/cli.js demo
node bin/cli.js evaluate --traces samples/traces --model tree --test-subjects S05,S06
node bin/cli.js evaluate --traces samples/traces --model knn  --test-subjects S05,S06
node bin/cli.js check --traces samples/defects/traces
node --test
```

Other commands: `features --traces PATH [--out F.csv]`, `train --traces PATH --model knn|tree --out M.json [--train-subjects S01,S02]`, `predict --traces PATH --model-file M.json [--format text|csv|json]`. Common options: `--rate 50 --window 128 --hop 64 --purity 0.8`; tree and k-NN options: `--k 5 --max-depth 6 --min-leaf 2`.
Exit codes: 0 clean, 1 an error check fired, 2 usage or file error. The `demo` command exits 0 when its results are as expected, and 1 if not.

## Pipeline

trace CSV -> check -> window (sliding, overlap) -> 22 features -> z-score scale (train data only) -> k-NN or tree -> confusion matrix report.

Trace CSV columns: `trace,subject,t_s,ax,ay,az,label`. `t_s` in seconds, `ax/ay/az` in m/s^2 with gravity. The label set is fixed (four classes, no more): `RUN`, `SHAKE`, `STILL`, `WALK`.

Windowing: window i covers samples `[i*hop, i*hop + window)`. A shorter tail is dropped (WIN002). The window label is the most common sample label (tie: sorted-first label). If its share is below `--purity`, the window is dropped (WIN001).

## Features

m = sqrt(ax^2 + ay^2 + az^2) per sample. N = window length. All std values are population std.

| Name | Formula | Unit |
|---|---|---|
| `ax_mean`, `ay_mean`, `az_mean`, `m_mean` | sum / N | m/s^2 |
| `ax_std`, `ay_std`, `az_std`, `m_std` | sqrt(sum((x-mean)^2) / N) | m/s^2 |
| `*_min`, `*_max` (same 4 channels) | smallest and largest value | m/s^2 |
| `sma` | sum(abs(ax)+abs(ay)+abs(az)) / N | m/s^2 |
| `m_energy` | sum((m - m_mean)^2) / N | (m/s^2)^2 |
| `m_mcr` | crossings of m_mean (zero counts as positive) / (N-1) | ratio |
| `m_domfreq` | k*rate/N, k = argmax of DFT power P[k], k = 1..N/2, lowest k on ties; 0 if all P < 1e-12 | Hz |
| `m_dompow` | P[k] * 2 / N^2 (0 when m_domfreq is 0) | (m/s^2)^2 |
| `corr_xz` | Pearson correlation of ax and az; 0 if either std is 0 | ratio |

Order in output: the 16 channel features (ax, ay, az, m; each mean, std, min, max), then `sma, m_energy, m_mcr, m_domfreq, m_dompow, corr_xz`.

## Classifier rules

- Scaling: `z = (x - mean_train) / std_train` per feature; std 0 becomes 1. The stats are saved in the model.
- k-NN: Euclidean distance on scaled features. Take the k nearest; equal distances go by training index. Vote by count. A tie goes to the label with the lowest sum of distances, then to the sorted-first label.
- Tree (after Breiman et al. 1984): Gini(S) = 1 - sum p_c^2. Thresholds are midpoints between sorted distinct values. Gain = Gini(S) - nL/n Gini(L) - nR/n Gini(R); left = `x <= thr`. Ties: lowest feature index, then lowest threshold. Stop when the node is pure, depth = `--max-depth`, n < 2 x `--min-leaf`, or best gain <= 1e-12. A split must also leave at least `--min-leaf` windows on each side. Leaf label: majority, tie to sorted-first.

## Metrics

Labels = sorted union of true and predicted. CM[t][p] = count. accuracy = trace / n. precision = CM[c][c] / column sum. recall = CM[c][c] / row sum. F1 = 2PR / (P+R). A zero denominator prints `n/a`. Macro-F1 averages the defined F1 values only and the report prints how many were used. Kappa = (p_o - p_e) / (1 - p_e), with p_e = sum(row_c x col_c) / n^2; `n/a` when p_e = 1.

## Checks

| Code | Level | Meaning |
|---|---|---|
| TRC001 | error | `t_s` not strictly rising (row number printed) |
| TRC002 | warning | time step differs from 1/rate by more than 10% (count, largest gap) |
| TRC003 | error | empty, non-numeric, NaN, or infinite value |
| TRC004 | warning | abs value >= range-g x 9.80665 for 3 or more samples in a row on one axis |
| TRC005 | error | label not in the label set |
| TRC006 | error | one trace with more than one subject |
| WIN001 | info | windows dropped for purity |
| WIN002 | info | tail samples dropped |
| MDL001 | warning | class has fewer training windows than k (k-NN) or 2 x min-leaf (tree) |
| MDL002 | error | a subject is in both the train and test sets |
| MDL003 | error | model file kind or feature names do not match this version |

`evaluate` trains on all subjects not in `--test-subjects`. An optional `--train-subjects` overrides this; it exists so MDL002 can be shown. Rows with bad numbers or labels are reported and left out of the windows. `predict` uses the window settings stored in the model unless you pass them. The `evaluate --format csv` output has one row per class; the summary values are in text and JSON output. Info findings are summarized in one line in the evaluate text report; `check` lists them.

## Sample output

Real output of `node bin/cli.js evaluate --traces samples/traces --model tree --test-subjects S05,S06`:

```
true\pred        RUN   SHAKE   STILL    WALK   total
RUN               52       0       0       0      52
SHAKE              0      44       0       0      44
STILL              0       0      44       0      44
WALK               0       0       0      52      52
total             52      44      44      52     192

RUN     prec 1.000  rec 1.000  f1 1.000  support 52
SHAKE   prec 1.000  rec 1.000  f1 1.000  support 44
STILL   prec 1.000  rec 1.000  f1 1.000  support 44
WALK    prec 1.000  rec 1.000  f1 1.000  support 52

accuracy 1.000  macro-F1 1.000  kappa 1.000  windows 192
macro-F1 averaged over 4 of 4 classes

findings
26 info note(s) (WIN001/WIN002); run the check command to list them
```

Real output of `node bin/cli.js demo`:

```
evaluate tree test S05,S06: windows 192  accuracy 1.000  macro-F1 1.000  kappa 1.000  exit 0
evaluate knn  test S05,S06: windows 192  accuracy 1.000  macro-F1 1.000  kappa 1.000  exit 0
check planted defects: 12 finding(s), codes TRC001 TRC002 TRC003 TRC004 TRC005 TRC006 WIN002  exit 1
demo ok
```

Both models score macro-F1 1.000 on S05 and S06 because the synthetic classes are cleanly separated. Do not read that as a real-world result.

## Design notes

- Same rules as the original, written in JavaScript style: small CommonJS modules in `lib/`, plain objects, `Map` for counts. The command functions take an output object, so tests run the whole CLI in process.
- Leave-subjects-out: windows from one person look alike, so a random window split inflates accuracy. The split is by subject, and MDL002 stops a subject from sitting on both sides.
- Population std everywhere (divide by N). Scale stats come from training windows only and are stored in the model.
- Numbers are stored unrounded (model JSON, JSON report, features CSV). Text and CSV reports round to 3 decimals at the last print step.
- `lib/pyfmt.js` holds the small helpers that make the output equal to the original: an exact float sum (`fsum`, same method as Python `math.fsum`, so a constant window gives exact zero spread), shortest-digit float text, `%.3f` rounding with half-to-even on exact ties, and a JSON writer with the same layout. Counts in the tree keep insertion order so the float sums add in the same order as the original.
- The golden tests compare the port with output of the original (`golden/README.md`). Text, CSV, and JSON reports are equal to it.

## Differences from the original

- Added command `demo` (the spec for this port asks for it; the original has none). It runs `evaluate` for both models and `check` on the planted defects, and prints a short summary.
- Not ported: `tools/gen_samples.py` (the sample generator) and the test that regenerates the samples. The sample files are copied unchanged into `samples/`.
- Not ported: the Python unittest files. The tests here are new (`node --test`) plus golden cases.
- Not ported: `argparse` features such as abbreviated option names and the generated `--help` text. Use full option names. `-h` prints one usage line.
- Exit 2 error messages come from this port, so their wording can differ from the Python messages. The exit codes are the same.
- Float functions come from the JavaScript runtime. `m_dompow` can differ from the Python value in the last bit (1 part in 1e16) because `Math.cos` and `Math.sin` are not the same code as the C library of the original. Rounded reports are equal. Model files and the features CSV can differ in that last bit.
- No HTML, SVG, or web output exists in the original, so none was left out.

## Limits

- Fixed nominal 50 Hz rate by default; no resampling or filtering. TRC002 only warns.
- Four fixed labels. Accelerometer only (no gyroscope or magnetometer).
- The DFT is O(N^2) per window. It is fine for N = 128 and slow for long windows.
- No pruning, forests, SVM, neural networks, or hyperparameter search.
- Synthetic signals are cleaner than real ones. Real wear, sensor placement, and sampling jitter will lower scores.
- Not tested on Node versions below 20 or above 22 locally; CI runs Node 20 and 22 on Linux and Windows.

## Data

All data is synthetic. The 25 traces for subjects S01 to S06 in `samples/traces/` and the six traces with planted defects in `samples/defects/traces/` are copied from the original.

## References

- T. M. Cover and P. E. Hart, "Nearest neighbor pattern classification", IEEE Trans. Information Theory 13(1), 21-27, 1967, doi 10.1109/TIT.1967.1053964.
- L. Breiman, J. H. Friedman, R. A. Olshen, C. J. Stone, Classification and Regression Trees, Wadsworth, 1984.
- J. Cohen, "A coefficient of agreement for nominal scales", Educational and Psychological Measurement 20, 37-46, 1960, doi 10.1177/001316446002000104.
- D. Anguita et al., "A public domain dataset for human activity recognition using smartphones", ESANN 2013. Source of the 50 Hz rate and the 128 / 64 window defaults. No data from it is used.
- Standard acceleration of gravity g_n = 9.80665 m/s^2 (exact).

## License

MIT. See `LICENSE`.
