# Golden files

Each folder holds one case that was made by running the original `gesture-recognition-kit` (Python) on the
synthetic samples in `samples/`. `case.json` has the command line (`argv`), the exit code, and the name of the
expected output file. The tests in `tests/golden.test.js` run the port with the same arguments and compare.

| Case | What it covers |
|---|---|
| `evaluate-tree-text`, `evaluate-tree-json` | clean case, decision tree, S05 and S06 held out |
| `evaluate-knn-text`, `evaluate-knn-json`, `evaluate-knn-csv` | clean case, k-NN (JSON uses `--k 3`, S04 held out) |
| `check-clean-text` | `check` on the clean samples (info notes only) |
| `check-defects-text`, `check-defects-json` | planted defects TRC001 to TRC006, exit code 1 |
| `edge-mdl002-json` | a subject on both sides of the split (MDL002), exit code 1 |
| `edge-stump-tree-text`, `edge-stump-tree-json` | depth-1 tree: undefined metrics print `n/a` and `null` |
| `edge-small-window-tree-json` | other window, hop, purity and depth options |
| `edge-mixed-trace-features` | `features` on the mixed WALK/RUN trace (purity drop WIN001) |
| `predict-tree-csv`, `predict-knn-csv` | `predict` after `train` on S01 to S04 |

Rules for the comparison:

- Text, CSV (evaluate), and JSON outputs are equal to the golden files. JSON is compared as parsed data.
- The `features` CSV is compared number by number. `m_dompow` can differ in the last bit between the two
  runtimes (see the README, section "Limits").
- Predict cases train the model with the port, then compare the predicted labels.
