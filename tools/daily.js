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
// A QC error stays counted once it has been seen. When a reject is rescanned back into its box, AI Scanning
// moves the book's scan time to the rescan, clears its QC status and drops it off the rejection report,
// so a fresh pull no longer shows the error. Errors from the earlier pull that are missing now are kept,
// and the station's QC count on the floor is kept by marking one of its books at the nearest time as failed.
function keepQc(qc, rows, prev) {
  const have = new Set(qc.map(q => q[3])); let n = 0;
  for (const q of prev || []) {
    if (have.has(q[3])) continue; qc.push(q); have.add(q[3]); n++;
    let best = null; for (const r of rows) if (r[0] == q[0] && r[1] == q[1] && !r[4] && (!best || Math.abs(r[2] - q[2]) < Math.abs(best[2] - q[2]))) best = r;
    if (best) best[4] = 1;
  }
  return n;
}
const out = [];
for (const d of dates) {
  const rows = byDate[d] || [];
  if (!rows.length) { out.push(d + ': no TXCA scans'); continue; }
  const stn = (rd('data/stn/' + d.slice(0, 7) + '.json')[d] || {}).r || {};
  // QC error details (pull-browser.js): [project, station, minute of the work day (Central), barcode, pallet, box, error, remark, QC user]
  const qc = (t.qc || []).map(q => { const u = new Date(q[2] + ':00Z'), w = new Date(u.getTime() - 4 * 3600e3);
    const wd = w.getFullYear() + '-' + String(w.getMonth() + 1).padStart(2, '0') + '-' + String(w.getDate()).padStart(2, '0');
    return wd == d ? [q[0], String(q[1]).replace(/^ST(?:ATION)?/i, ''), (u.getDate() != w.getDate() ? 1440 : 0) + u.getHours() * 60 + u.getMinutes(), ...q.slice(3)] : null; }).filter(Boolean);
  const kept = keepQc(qc, rows, (rd('data/trc/' + d + '.json')[d] || {}).qc);
  // books flagged "Not an error" on the Quality page come off the station's QC count (they stay listed, flagged)
  let notQc = {}; try { notQc = rd('data/notqc.json') || {}; } catch (e) {}
  for (const q of qc) { if (!notQc[q[3]]) continue; let best = null;
    for (const r of rows) if (r[0] == q[0] && r[1] == q[1] && r[4] && (!best || Math.abs(r[2] - q[2]) < Math.abs(best[2] - q[2]))) best = r;
    if (best) best[4] = 0; }
  const res = A.attribute(rows, stn, emp);
  wr('data/trc/' + d + '.json', { [d]: { date: d, rows, qc, files: ['daily pull ' + today], pulled: new Date().toISOString() } });
  const pf = 'data/prod/' + d.slice(0, 7) + '.json', pm = rd(pf);
  pm[d] = { date: d, src: 'trace', r: res.r, u: res.u };
  wr(pf, pm);
  const P = rows.filter(r => r[0] == 'P').length, E = rows.filter(r => r[0] == 'E').length, AL = rows.filter(r => r[0] == 'A').length, H = rows.length - P - E - AL, f = rows.filter(r => r[4]).length;
  const v = rows.filter(r => r[0] == 'H').reduce((a, r) => a + r[5], 0), nov = rows.filter(r => r[0] == 'H' && !r[5]).length;
  const un = Object.entries(res.u).sort((a, b) => b[1].n - a[1].n);
  out.push(`${d}: ${kept ? kept + ' rescanned QC errors kept, ' : ''}${rows.length} books (Hubble ${H}, Press ${P}, Egret ${E}, Alpha ${AL}), QC fails ${f}, Hubble value $${Math.round(v).toLocaleString()} (${nov} Hubble books without a price), ` +
    `${Object.keys(res.r).length} people credited, ${Object.keys(stn).length ? '' : 'NO STATION BOARD, '}unassigned ${un.reduce((a, [, o]) => a + o.n, 0)}` +
    (un.length ? ' [' + un.map(([s, o]) => `station ${s}: ${o.n} books ${o.fs}-${o.ls}`).join('; ') + ']' : ''));
}
// Cutting and inventory (pull-browser.js "#CI"): [c|i, project, barcode, login, UTC time, cutting error].
// Saved per work day (4 AM to 4 AM Central) as data/ci/<date>.json: {cut:[[P, barcode, login, minute, err]], inv:[[P, barcode, login, minute]]}
// with minute = minutes after midnight Central of that day (past 1440 after midnight). Merged with what is already there,
// since a pull also catches the previous day's late syncs. The app maps logins to people (Cutting & Inventory page).
// AI Scanning totals for TXCA per project [received, cut, scanned, uploaded, images], kept per day (latest pull wins) for the Planner
if (t.prog && Object.keys(t.prog).length) { const f = 'data/prog.json', pg = rd(f); pg[today] = { date: today, at: new Date().toISOString(), p: t.prog }; wr(f, pg);
  out.push('AI Scanning totals: ' + Object.entries(t.prog).map(([p, v]) => p + ' received ' + v[0] + ' scanned ' + v[2]).join(', ')); }
// Pallets: books indexed / cut / scanned per pallet per work day -> data/pal.json {pallet:{k, p, n, ship, sorted, sh, d:{date:[i,c,s]}}}.
// Today's counts replace what's there (the pull sees every book touched today); the day before only goes up (late syncs).
if (t.pal && Object.keys(t.pal).length) { const f = 'data/pal.json', pal = rd(f); let n = 0;
  for (const [k, v] of Object.entries(t.pal)) { const o = pal[k] || (pal[k] = { k, p: v.p, n: 0, d: {} }); o.d = o.d || {};
    for (const [d, x] of Object.entries(v.d)) { if (d > today) continue; const old = o.d[d] || [0, 0, 0]; o.d[d] = d == today ? x : x.map((v2, i) => Math.max(v2, old[i])); }
    o.n = Math.max(o.n || 0, Object.values(o.d).reduce((a, x) => a + x[0], 0)); n++; }
  wr(f, pal); out.push('Pallets updated: ' + n); }
// Index / cut per day with the logins that did it -> data/phist.json {date:{a:{i:{P:[books,[logins]]}, c:{...}}}} (the Productivity page)
if (t.ci && t.ci.length) { const f = 'data/phist.json', ph = rd(f), D = {};
  for (const [k, p, bc, login, utc] of t.ci) { const u = new Date(utc + ':00Z'), w = new Date(u.getTime() - 4 * 3600e3);
    const wd = w.getFullYear() + '-' + String(w.getMonth() + 1).padStart(2, '0') + '-' + String(w.getDate()).padStart(2, '0'); if (wd > today) continue;
    const y = D[wd] || (D[wd] = { i: {}, c: {} }), z = y[k == 'c' ? 'c' : 'i'], q = z[p] || (z[p] = [0, new Set()]); q[0]++; q[1].add(login); }
  for (const [d, y] of Object.entries(D)) { const e = ph[d] || (ph[d] = {}), old = e.a || { i: {}, c: {} };
    const conv = (z, o) => Object.fromEntries(Object.entries(z).map(([p, [n, s]]) => { const was = (o || {})[p]; return [p, d == today || !was || n >= was[0] ? [n, [...s]] : was]; }));
    e.a = { i: { ...old.i, ...conv(y.i, old.i) }, c: { ...old.c, ...conv(y.c, old.c) } }; }
  wr(f, ph); }
const CI_START = '2026-12-17';   // cutting & inventory tracking starts here (earlier days are not loaded)
if (t.ci && t.ci.length) {
  const byDay = {};
  for (const [k, p, bc, login, utc, err] of t.ci) {
    const u = new Date(utc + ':00Z'), w = new Date(u.getTime() - 4 * 3600e3);
    const wd = w.getFullYear() + '-' + String(w.getMonth() + 1).padStart(2, '0') + '-' + String(w.getDate()).padStart(2, '0');
    if (wd > today || wd < CI_START) continue;
    const m = (u.getDate() != w.getDate() ? 1440 : 0) + u.getHours() * 60 + u.getMinutes();
    const o = byDay[wd] || (byDay[wd] = { cut: {}, inv: {} });
    if (k == 'c') o.cut[p + bc] = [p, bc, login, m, err ? 1 : 0]; else o.inv[p + bc] = [p, bc, login, m];
  }
  for (const [d, o] of Object.entries(byDay).sort()) {
    const f = 'data/ci/' + d + '.json', old = rd(f)[d] || {};
    const cut = {}, inv = {};
    for (const r of old.cut || []) cut[r[0] + r[1]] = r; for (const r of old.inv || []) inv[r[0] + r[1]] = r;
    const n0 = Object.keys(cut).length + Object.keys(inv).length;
    Object.assign(cut, o.cut); Object.assign(inv, o.inv);
    const C = Object.values(cut).sort((a, b) => a[3] - b[3]), I = Object.values(inv).sort((a, b) => a[3] - b[3]);
    wr(f, { [d]: { date: d, cut: C, inv: I, pulled: new Date().toISOString() } });
    out.push(`${d}: cut ${C.length} (${C.filter(r => r[4]).length} cutting errors), inventoried ${I.length}${n0 ? ', ' + (C.length + I.length - n0) + ' new since last pull' : ''}`);
  }
}
console.log(out.join('\n') + (skipped ? `\n(${skipped} rows without a TXCA station or scan time were skipped)` : ''));
