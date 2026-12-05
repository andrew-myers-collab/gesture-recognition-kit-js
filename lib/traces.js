'use strict';
// Read trace CSV files. A bad number becomes null so the checks can report it.
const fs = require('node:fs');
const path = require('node:path');
const { LABELS } = require('./labels');

const HEADER = ['trace', 'subject', 't_s', 'ax', 'ay', 'az', 'label'];
const NUMBER = /^[+-]?(\d+(_\d+)*(\.(\d+(_\d+)*)?)?|\.\d+(_\d+)*)([eE][+-]?\d+(_\d+)*)?$/;

class DataError extends Error {}

function num(text) {
  if (!NUMBER.test(text)) return null;
  const v = Number(text.replace(/_/g, ''));
  return Number.isFinite(v) ? v : null;
}

// Split CSV text into records (quotes allowed). A blank line gives an empty record.
function parseCsv(text) {
  const records = [];
  let rec = [];
  let field = '';
  let quoted = false;
  let started = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') { quoted = true; started = true; }
    else if (ch === ',') { rec.push(field); field = ''; started = true; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      if (started || field !== '') rec.push(field);
      records.push(rec);
      rec = []; field = ''; started = false;
    } else { field += ch; started = true; }
  }
  if (started || field !== '') { rec.push(field); records.push(rec); }
  return records;
}

function usableRows(rows) {
  return rows.filter((r) => r.t !== null && r.ax !== null && r.ay !== null && r.az !== null && LABELS.includes(r.label));
}

function traceFiles(p) {
  let st;
  try { st = fs.statSync(p); } catch { throw new DataError('path not found: ' + p); }
  if (st.isFile()) return [p];
  const files = fs.readdirSync(p).filter((f) => f.toLowerCase().endsWith('.csv')).sort().map((f) => path.join(p, f));
  if (files.length === 0) throw new DataError('no .csv files in ' + p);
  return files;
}

function readTrace(file) {
  let text = fs.readFileSync(file, 'utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const records = parseCsv(text);
  const header = records[0];
  if (!header || header.map((h) => h.trim()).join(',') !== HEADER.join(',') || header.length !== HEADER.length) {
    throw new DataError(`bad header in ${file} (expected ${HEADER.join(',')})`);
  }
  const rows = [];
  for (const line of records.slice(1)) {
    if (line.length === 0) continue;
    if (line.length !== HEADER.length) throw new DataError(`${file}: row ${rows.length + 1} has ${line.length} columns`);
    const [, subject, t, ax, ay, az, label] = line.map((c) => c.trim());
    rows.push({ n: rows.length + 1, subject, t: num(t), ax: num(ax), ay: num(ay), az: num(az), label });
  }
  let name = path.basename(file).replace(/\.[^.]*$/, '');
  const first = records[1];
  if (first && first.length > 0 && first[0].trim()) name = first[0].trim();
  return { name, path: file, rows, subject: rows.length ? rows[0].subject : '' };
}

function loadTraces(p) {
  return traceFiles(p).map(readTrace);
}

module.exports = { HEADER, DataError, num, parseCsv, usableRows, readTrace, loadTraces, traceFiles };
