'use strict';
// Command line: check, features, train, predict, evaluate, demo.
const fs = require('node:fs');
const path = require('node:path');
const feat = require('./features');
const knn = require('./knn');
const tree = require('./tree');
const scale = require('./scale');
const metrics = require('./metrics');
const report = require('./report');
const { dumps, csvLine, repr, fixed, general } = require('./pyfmt');
const { finding, checkTraces, hasError } = require('./checks');
const { loadTraces, DataError } = require('./traces');
const { makeWindows } = require('./windows');

class Usage extends Error {}

// Option tables. kind: str, int, float. Each option has a key, a kind, and a default.
const COMMON = (defaults) => ({
  rate: ['float', defaults ? 50 : null], window: ['int', defaults ? 128 : null],
  hop: ['int', defaults ? 64 : null], purity: ['float', defaults ? 0.8 : null],
});
const MODEL = { k: ['int', 5], 'max-depth': ['int', 6], 'min-leaf': ['int', 2] };

const COMMANDS = {
  check: { required: ['traces'], opts: { traces: ['str'], 'range-g': ['float', 16], format: ['str', 'text', ['text', 'json']], ...COMMON(true) } },
  features: { required: ['traces'], opts: { traces: ['str'], out: ['str'], ...COMMON(true) } },
  train: {
    required: ['traces', 'model', 'out'],
    opts: { traces: ['str'], model: ['str', undefined, ['knn', 'tree']], out: ['str'], 'train-subjects': ['str'], ...MODEL, ...COMMON(true) },
  },
  predict: {
    required: ['traces', 'model-file'],
    opts: { traces: ['str'], 'model-file': ['str'], format: ['str', 'text', ['text', 'csv', 'json']], ...COMMON(false) },
  },
  evaluate: {
    required: ['traces', 'model', 'test-subjects'],
    opts: {
      traces: ['str'], model: ['str', undefined, ['knn', 'tree']], 'test-subjects': ['str'], 'train-subjects': ['str'],
      format: ['str', 'text', ['text', 'csv', 'json']], out: ['str'], ...MODEL, ...COMMON(true),
    },
  },
  demo: { required: [], opts: {} },
};

const INT = /^[+-]?\d+$/;
const FLOAT = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

// Parse argv for one command. Throw Usage on any problem.
function parseArgs(argv) {
  if (argv.length === 0) throw new Usage('a command is required');
  const cmd = argv[0];
  const spec = COMMANDS[cmd];
  if (!spec) throw new Usage(`unknown command: ${cmd}`);
  const a = { cmd };
  for (const [name, [, def]] of Object.entries(spec.opts)) a[name] = def === undefined ? null : def;
  for (let i = 1; i < argv.length; i++) {
    let arg = argv[i];
    let value = null;
    if (arg.startsWith('--') && arg.includes('=')) {
      value = arg.slice(arg.indexOf('=') + 1);
      arg = arg.slice(0, arg.indexOf('='));
    }
    const name = arg.slice(2);
    if (!arg.startsWith('--') || !Object.hasOwn(spec.opts, name)) throw new Usage(`unrecognized argument: ${arg}`);
    if (value === null) {
      value = argv[++i];
      if (value === undefined || (value.startsWith('-') && !FLOAT.test(value))) throw new Usage(`argument --${name}: expected one argument`);
    }
    const [kind, , choices] = spec.opts[name];
    if (kind === 'int' && !INT.test(value)) throw new Usage(`argument --${name}: invalid int value: '${value}'`);
    if (kind === 'float' && !FLOAT.test(value)) throw new Usage(`argument --${name}: invalid float value: '${value}'`);
    if (choices && !choices.includes(value)) throw new Usage(`argument --${name}: invalid choice: '${value}'`);
    a[name] = kind === 'str' ? value : Number(value);
  }
  const missing = spec.required.filter((r) => a[r] === null);
  if (missing.length) throw new Usage('the following arguments are required: ' + missing.map((m) => '--' + m).join(', '));
  return a;
}

function validate(a) {
  if (a.rate <= 0 || a.window < 2 || a.hop < 1 || !(a.purity > 0 && a.purity <= 1)) {
    throw new Usage('bad --rate, --window, --hop, or --purity');
  }
  if ((a.k ?? 1) < 1 || (a['max-depth'] ?? 0) < 0 || (a['min-leaf'] ?? 1) < 1) {
    throw new Usage('bad --k, --max-depth, or --min-leaf');
  }
}

const splitList = (text) => text.split(',').map((s) => s.trim()).filter(Boolean);

// Returns { wins: [{ win, x }], info: WIN001/WIN002 findings }.
function buildWindows(traces, a) {
  const wins = [];
  const info = [];
  for (const t of traces) {
    const { windows, dropped, tail } = makeWindows(t, a.window, a.hop, a.purity);
    if (dropped) info.push(finding('WIN001', 'info', t.name, `${dropped} window(s) dropped for purity < ${general(a.purity)}`));
    if (tail) info.push(finding('WIN002', 'info', t.name, `${tail} tail sample(s) dropped`));
    for (const win of windows) wins.push({ win, x: feat.compute(win.ax, win.ay, win.az, a.rate) });
  }
  return { wins, info };
}

function buildModel(kind, X, y, a) {
  const { mean, std } = scale.fit(X);
  const Xs = X.map((x) => scale.apply(x, mean, std));
  const params = { rate: a.rate, window: a.window, hop: a.hop, purity: a.purity };
  const model = { kind, feature_names: feat.NAMES, scale: { mean, std } };
  if (kind === 'knn') {
    model.k = a.k;
    model.train = Xs.map((x, i) => ({ x, y: y[i] }));
  } else {
    Object.assign(params, { max_depth: a['max-depth'], min_leaf: a['min-leaf'] });
    model.root = tree.build(Xs, y, a['max-depth'], a['min-leaf']);
  }
  model.params = params;
  return model;
}

function predictModel(model, x) {
  const xs = scale.apply(x, model.scale.mean, model.scale.std);
  if (model.kind === 'knn') return knn.predict(model.train.map((t) => t.x), model.train.map((t) => t.y), model.k, xs);
  return tree.predict(model.root, xs);
}

// MDL001: a class has too few training windows.
function modelFindings(model, y, a) {
  const need = model.kind === 'knn' ? a.k : 2 * a['min-leaf'];
  return [...new Set(y)].sort().filter((lab) => y.filter((l) => l === lab).length < need).map((lab) =>
    finding('MDL001', 'warning', '-', `class ${lab} has ${y.filter((l) => l === lab).length} training window(s), fewer than ${need}`));
}

function checkModel(model) {
  const ok = model !== null && typeof model === 'object' && !Array.isArray(model) &&
    (model.kind === 'knn' || model.kind === 'tree') &&
    JSON.stringify(model.feature_names) === JSON.stringify(feat.NAMES) && 'scale' in model &&
    (model.kind === 'knn' ? 'train' in model : 'root' in model);
  return ok ? [] : [finding('MDL003', 'error', '-', 'model file kind or feature names do not match this version')];
}

// Each command gets (a, io) and returns an exit code. io has out(text) and err(text).
function emit(io, text, file) {
  if (file) fs.writeFileSync(file, text, 'utf8');
  else io.out(text);
}

function prep(a) {
  validate(a);
  const traces = loadTraces(a.traces);
  const checks = checkTraces(traces, a.rate, a['range-g'] ?? 16);
  const { wins, info } = buildWindows(traces, a);
  return { findings: checks.concat(info), wins };
}

function cmdCheck(a, io) {
  const traces = loadTraces(a.traces);
  validate(a);
  const findings = checkTraces(traces, a.rate, a['range-g']).concat(buildWindows(traces, a).info);
  if (a.format === 'json') emit(io, dumps(findings, 2) + '\n');
  else emit(io, report.findingsText(findings) || 'no findings\n');
  return hasError(findings) ? 1 : 0;
}

function cmdFeatures(a, io) {
  const { findings, wins } = prep(a);
  let out = csvLine(['trace', 'subject', 'start_s', 'label', ...feat.NAMES]);
  for (const { win, x } of wins) out += csvLine([win.trace, win.subject, repr(win.startS), win.label, ...x.map(repr)]);
  emit(io, out, a.out);
  io.err(report.findingsText(findings.filter((f) => f.severity !== 'info')));
  return hasError(findings) ? 1 : 0;
}

function cmdTrain(a, io) {
  const { findings, wins } = prep(a);
  const subs = a['train-subjects'] ? splitList(a['train-subjects']) : null;
  const use = wins.filter(({ win }) => subs === null || subs.includes(win.subject));
  if (!use.length) throw new Usage('no training windows');
  const X = use.map((u) => u.x);
  const y = use.map((u) => u.win.label);
  const model = buildModel(a.model, X, y, a);
  const all = findings.concat(modelFindings(model, y, a));
  fs.writeFileSync(a.out, dumps(model, null), 'utf8');
  io.out(`trained ${a.model} on ${y.length} windows -> ${a.out}\n`);
  io.out(report.findingsText(all.filter((f) => f.severity !== 'info')));
  return hasError(all) ? 1 : 0;
}

function cmdPredict(a, io) {
  const model = JSON.parse(fs.readFileSync(a['model-file'], 'utf8'));
  const bad = checkModel(model);
  if (bad.length) {
    io.out(report.findingsText(bad));
    return 1;
  }
  for (const k of ['rate', 'window', 'hop', 'purity']) if (a[k] === null) a[k] = model.params[k];
  validate(a);
  const { wins } = buildWindows(loadTraces(a.traces), a);
  const rows = wins.map(({ win, x }) => [win.trace, win.startS, predictModel(model, x)]);
  if (a.format === 'json') {
    emit(io, dumps(rows.map(([trace, start_s, predicted]) => ({ trace, start_s, predicted })), 2) + '\n');
  } else if (a.format === 'csv') {
    emit(io, 'trace,start_s,predicted\n' + rows.map((r) => `${r[0]},${fixed(r[1], 3)},${r[2]}\n`).join(''));
  } else {
    emit(io, rows.map((r) => `${r[0]} ${fixed(r[1], 3)} ${r[2]}\n`).join(''));
  }
  return 0;
}

function cmdEvaluate(a, io) {
  const { findings, wins } = prep(a);
  const test = splitList(a['test-subjects']);
  const have = new Set(wins.map((w) => w.win.subject));
  const missing = test.filter((s) => !have.has(s));
  if (missing.length) throw new Usage('no windows for test subject(s): ' + missing.join(','));
  const train = a['train-subjects'] ? splitList(a['train-subjects']) : [...have].filter((s) => !test.includes(s)).sort();
  const both = [...new Set(train.filter((s) => test.includes(s)))].sort();
  if (both.length) findings.push(finding('MDL002', 'error', '-', 'subject(s) in both train and test sets: ' + both.join(',')));
  const tr = wins.filter((w) => train.includes(w.win.subject));
  const te = wins.filter((w) => test.includes(w.win.subject));
  if (!tr.length) throw new Usage('no training windows');
  const X = tr.map((w) => w.x);
  const y = tr.map((w) => w.win.label);
  const model = buildModel(a.model, X, y, a);
  findings.push(...modelFindings(model, y, a));
  const m = metrics.compute(te.map((w) => w.win.label), te.map((w) => predictModel(model, w.x)));
  if (a.format === 'json') emit(io, report.jsonText(m, findings), a.out);
  else if (a.format === 'csv') {
    emit(io, report.csvText(m), a.out);
    io.err(report.findingsText(findings.filter((f) => f.severity !== 'info')));
  } else emit(io, report.text(m, findings), a.out);
  return hasError(findings) ? 1 : 0;
}

// Demo: the evaluate command (tree and k-NN) and the check command on the sample data.
// The root folder of the project holds samples/. Exit code 0 when the results are as expected.
function cmdDemo(a, io, root) {
  const traces = path.join(root, 'samples', 'traces');
  const defects = path.join(root, 'samples', 'defects', 'traces');
  const cap = (argv) => {
    let out = '';
    const code = main(argv, { out: (s) => { out += s; }, err: () => {} });
    return { code, out };
  };
  let ok = true;
  for (const model of ['tree', 'knn']) {
    const r = cap(['evaluate', '--traces', traces, '--model', model, '--test-subjects', 'S05,S06', '--format', 'json']);
    const m = JSON.parse(r.out);
    io.out(`evaluate ${model.padEnd(4)} test S05,S06: windows ${m.n}  accuracy ${report.f3(m.accuracy)}  macro-F1 ${report.f3(m.macro_f1)}  kappa ${report.f3(m.kappa)}  exit ${r.code}\n`);
    if (r.code !== 0 || m.macro_f1 < 0.9) ok = false;
  }
  const r = cap(['check', '--traces', defects, '--format', 'json']);
  const found = JSON.parse(r.out);
  const codes = [...new Set(found.map((f) => f.code))].sort();
  io.out(`check planted defects: ${found.length} finding(s), codes ${codes.join(' ')}  exit ${r.code}\n`);
  if (r.code !== 1 || !['TRC001', 'TRC002', 'TRC003', 'TRC004', 'TRC005', 'TRC006'].every((c) => codes.includes(c))) ok = false;
  io.out(ok ? 'demo ok\n' : 'demo failed\n');
  return ok ? 0 : 1;
}

function main(argv, io, root = path.join(__dirname, '..')) {
  try {
    if (argv[0] === '-h' || argv[0] === '--help') {
      io.out('usage: gesture-kit {check,features,train,predict,evaluate,demo} ...\n');
      return 0;
    }
    const a = parseArgs(argv);
    const run = { check: cmdCheck, features: cmdFeatures, train: cmdTrain, predict: cmdPredict, evaluate: cmdEvaluate, demo: cmdDemo };
    return run[a.cmd](a, io, root);
  } catch (e) {
    if (e instanceof Usage || e instanceof DataError || e.code || e instanceof SyntaxError) {
      io.err(`error: ${e.message}\n`);
      return 2;
    }
    throw e;
  }
}

module.exports = { main, parseArgs, buildWindows, buildModel, predictModel, checkModel, modelFindings };
