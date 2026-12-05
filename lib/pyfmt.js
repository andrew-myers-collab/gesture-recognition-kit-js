'use strict';
// Number and text formatting helpers. They give the same text as the original (Python) tool.

// Exact sum of floats (Shewchuk), like Python math.fsum.
function fsum(values) {
  const partials = [];
  for (let x of values) {
    let i = 0;
    for (let y of partials) {
      if (Math.abs(x) < Math.abs(y)) [x, y] = [y, x];
      const hi = x + y;
      const lo = y - (hi - x);
      if (lo !== 0) partials[i++] = lo;
      x = hi;
    }
    partials.length = i;
    partials.push(x);
  }
  let n = partials.length;
  if (n === 0) return 0;
  let hi = partials[--n];
  let lo = 0;
  while (n > 0) {
    const x = hi;
    const y = partials[--n];
    hi = x + y;
    lo = y - (hi - x);
    if (lo !== 0) break;
  }
  if (n > 0 && ((lo < 0 && partials[n - 1] < 0) || (lo > 0 && partials[n - 1] > 0))) {
    const y = lo * 2;
    const x = hi + y;
    if (y === x - hi) hi = x;
  }
  return hi;
}

// Text of a float as Python repr() writes it (shortest round-trip digits).
function repr(x) {
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x < 0 ? '-inf' : 'inf';
  if (x === 0) return Object.is(x, -0) ? '-0.0' : '0.0';
  const [mant, expText] = x.toExponential().split('e');
  const e = Number(expText);
  const sign = mant.startsWith('-') ? '-' : '';
  const digits = mant.replace('-', '').replace('.', '');
  if (e < -4 || e >= 16) {
    const m = digits.length > 1 ? digits[0] + '.' + digits.slice(1) : digits;
    const ae = Math.abs(e);
    return sign + m + 'e' + (e < 0 ? '-' : '+') + (ae < 10 ? '0' : '') + ae;
  }
  if (e >= 0) {
    const whole = digits.padEnd(e + 1, '0');
    const frac = digits.slice(e + 1);
    return sign + whole.slice(0, e + 1) + '.' + (frac || '0');
  }
  return sign + '0.' + '0'.repeat(-e - 1) + digits;
}

// Text like Python "%.Nf": round half to even when the binary value is an exact tie.
function fixed(x, places) {
  const scaled = x * 2 ** (places + 1);
  if (Number.isInteger(scaled) && Math.abs(scaled) % 2 === 1) {
    const tenth = x * 10 ** places;
    let n = Math.trunc(tenth);
    if (Math.abs(n) % 2 === 1) n += Math.sign(tenth);
    return (n / 10 ** places).toFixed(places);
  }
  return x.toFixed(places);
}

// Text like Python "%g" (six significant digits).
function general(x) {
  if (x === 0) return '0';
  const [mant, expText] = x.toExponential(5).split('e');
  const e = Number(expText);
  if (e >= -4 && e < 6) return String(Number(x.toPrecision(6)));
  const ae = Math.abs(e);
  return String(Number(mant)) + 'e' + (e < 0 ? '-' : '+') + (ae < 10 ? '0' : '') + ae;
}

// Keys whose numbers are floats in the original JSON (so 1.0 is not written as 1).
const FLOAT_KEYS = new Set(['precision', 'recall', 'f1', 'accuracy', 'macro_f1', 'kappa',
  'mean', 'std', 'x', 'thr', 'rate', 'purity', 'start_s']);

const ESCAPES = {
  '"': '\\"', '\\': '\\\\',
  '\n': '\\n', '\r': '\\r', '\t': '\\t', '\b': '\\b', '\f': '\\f',
};
const hex4 = (n) => '\\u' + n.toString(16).padStart(4, '0');

// JSON string like Python json.dumps with ensure_ascii.
function quote(s) {
  let out = '"';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ESCAPES[ch]) out += ESCAPES[ch];
    else if (c < 0x20 || (c > 0x7e && c !== 0x7f)) {
      if (c > 0xffff) out += hex4(0xd800 + ((c - 0x10000) >> 10)) + hex4(0xdc00 + ((c - 0x10000) & 0x3ff));
      else out += hex4(c);
    } else out += ch;
  }
  return out + '"';
}

// JSON text like Python json.dumps (indent = number of spaces or null for the compact form).
function dumps(value, indent, key, level) {
  level = level || 0;
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return FLOAT_KEYS.has(key) ? repr(value) : String(value);
  if (typeof value === 'string') return quote(value);
  const nl = indent === null ? '' : '\n' + ' '.repeat(indent * (level + 1));
  const close = indent === null ? '' : '\n' + ' '.repeat(indent * level);
  const sep = indent === null ? ', ' : ',' + nl;
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return '[' + nl + value.map((v) => dumps(v, indent, key, level + 1)).join(sep) + close + ']';
  }
  const keys = Object.keys(value);
  if (keys.length === 0) return '{}';
  return '{' + nl + keys.map((k) => quote(k) + ': ' + dumps(value[k], indent, k, level + 1)).join(sep) + close + '}';
}

// One CSV line (quotes a field only when needed).
function csvLine(fields) {
  return fields.map((f) => {
    const s = String(f);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',') + '\n';
}

module.exports = { fsum, repr, fixed, general, dumps, csvLine };
