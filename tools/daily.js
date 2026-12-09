#!/usr/bin/env node
/* Daily production load for ARC Workforce.
   node tools/daily.js <trace.json> <path to arc-workforce-data clone> [YYYY-MM-DD ...]
   trace.json: {header:[...], rows:[[...]]} with Project, Scan Station, Scan Time (ISO UTC),
   Pages, Qc Book Status, Rejected (0/1), Book Price, Arc Barcode ID.
   With no dates, loads every work day in the file before today (Central).
   Writes data/trc/<date>.json and the day's entry in data/prod/<YYYY-MM>.json. */
process.env.TZ = 'America/Chicago';
const fs = require('fs'), path = require('path');
const A = require(path.join(__dirname, '..', 'attrib.js'));
const [traceFile, repo, ...want] = process.argv.slice(2);
if (!traceFile || !repo) { console.error('usage: node tools/daily.js trace.json data-repo [dates]'); process.exit(1); }
const t = JSON.parse(fs.readFileSync(traceFile, 'utf8'));
const { byDate, skipped } = A.parseTrace(t.header, t.rows);
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
const dates = want.length ? want : Object.keys(byDate).filter(d => d < today).sort();
const rd = p => { try { return JSON.parse(fs.readFileSync(path.join(repo, p), 'utf8')); } catch (e) { return {}; } };
const wr = (p, o) => { fs.mkdirSync(path.dirname(path.join(repo, p)), { recursive: true }); fs.writeFileSync(path.join(repo, p), JSON.stringify(o)); };
const emp = rd('data/emp.json');
const out = [];
for (const d of dates) {
  const rows = byDate[d] || [];
  if (!rows.length) { out.push(d + ': no TXCA scans'); continue; }
  const stn = (rd('data/stn/' + d.slice(0, 7) + '.json')[d] || {}).r || {};
  const res = A.attribute(rows, stn, emp);
  // QC error details (pull-browser.js): [project, station, minute of the work day (Central), barcode, pallet, box, error, remark, QC user]
  const qc = (t.qc || []).map(q => { const u = new Date(q[2] + ':00Z'), w = new Date(u.getTime() - 4 * 3600e3);
    const wd = w.getFullYear() + '-' + String(w.getMonth() + 1).padStart(2, '0') + '-' + String(w.getDate()).padStart(2, '0');
    return wd == d ? [q[0], String(q[1]).replace(/^ST(?:ATION)?/i, ''), (u.getDate() != w.getDate() ? 1440 : 0) + u.getHours() * 60 + u.getMinutes(), ...q.slice(3)] : null; }).filter(Boolean);
  wr('data/trc/' + d + '.json', { [d]: { date: d, rows, qc, files: ['daily pull ' + today], pulled: new Date().toISOString() } });
  const pf = 'data/prod/' + d.slice(0, 7) + '.json', pm = rd(pf);
  pm[d] = { date: d, src: 'trace', r: res.r, u: res.u };
  wr(pf, pm);
  const P = rows.filter(r => r[0] == 'P').length, E = rows.filter(r => r[0] == 'E').length, H = rows.length - P - E, f = rows.filter(r => r[4]).length;
  const v = rows.filter(r => r[0] == 'H').reduce((a, r) => a + r[5], 0), nov = rows.filter(r => r[0] == 'H' && !r[5]).length;
  const un = Object.entries(res.u).sort((a, b) => b[1].n - a[1].n);
  out.push(`${d}: ${rows.length} books (Hubble ${H}, Press ${P}, Egret ${E}), QC fails ${f}, Hubble value $${Math.round(v).toLocaleString()} (${nov} Hubble books without a price), ` +
    `${Object.keys(res.r).length} people credited, ${Object.keys(stn).length ? '' : 'NO STATION BOARD, '}unassigned ${un.reduce((a, [, o]) => a + o.n, 0)}` +
    (un.length ? ' [' + un.map(([s, o]) => `station ${s}: ${o.n} books ${o.fs}-${o.ls}`).join('; ') + ']' : ''));
}
console.log(out.join('\n') + (skipped ? `\n(${skipped} rows without a TXCA station or scan time were skipped)` : ''));
