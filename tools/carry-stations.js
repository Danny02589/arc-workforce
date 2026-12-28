#!/usr/bin/env node
/* Default a shift's station assignments to where everyone was on the previous work day.
   node tools/carry-stations.js <arc-workforce-data dir> <YYYY-MM-DD> <1st|2nd>
   - Takes the latest earlier day that has station assignments for that shift.
   - Everyone active whose Roster shift is that shift and who has no station yet today gets the station they
     ended that shift on (1st shift: their station before 2:30 PM; 2nd shift: where they ended the night).
   - Skips anyone marked Absent / No Call / Vacation / OFF today, and stations someone on that shift already has today.
   - The carried station starts at the start of their shift and shows on the Floor map like any other assignment.
   People on overtime (1st shift working into 2nd) are not carried. Prints what it did; changes only data/stn. */
const fs = require('fs'), path = require('path');
const [repo, day, shift] = process.argv.slice(2);
if (!repo || !/^\d{4}-\d{2}-\d{2}$/.test(day || '') || !['1st', '2nd'].includes(shift)) { console.error('usage: carry-stations.js <repo> <YYYY-MM-DD> <1st|2nd>'); process.exit(1); }
const rd = p => { try { return JSON.parse(fs.readFileSync(path.join(repo, p), 'utf8')); } catch (e) { return {}; } };
const emp = rd('data/emp.json'), att = rd('data/att/' + day.slice(0, 7) + '.json');
// Week of Dec 28, 2026 (through Jan 3): 1st shift from 4:00 AM, 2nd shift from 11:30 AM
const WK1228 = day >= '2026-12-28' && day <= '2027-01-03';
const SPLIT = '14:30', startOf = e => (e && e.shift == '2nd') ? (WK1228 ? '11:30' : '14:30') : (WK1228 ? '04:00' : '06:00');
const segOf = a => !a ? [] : Array.isArray(a.seg) && a.seg.length ? a.seg : a.st ? (a.st2 && a.at ? [[String(a.st), a.fr || '', a.at], [String(a.st2), a.at, '']] : [[String(a.st), a.fr || '', a.at || '']]) : [];
// station files for this month and the one before
const ym = day.slice(0, 7), prevYm = (() => { const [y, m] = ym.split('-').map(Number); return m == 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); })();
const stnFile = 'data/stn/' + ym + '.json', cur = rd(stnFile), all = { ...rd('data/stn/' + prevYm + '.json'), ...cur };
const onShift = (k, f) => { const e = emp[k]; return e && e.shift == shift; };
// the previous day with assignments for people on this shift
const prev = Object.keys(all).filter(d => d < day && Object.keys((all[d] || {}).r || {}).some(k => onShift(k))).sort().pop();
if (!prev) { console.log(`No earlier day with ${shift} shift stations; nothing carried.`); process.exit(0); }
const pr = all[prev].r || {}, today = (cur[day] = cur[day] || { date: day, r: {} }), tr = today.r = today.r || {};
const OFF = ['Absent', 'No Call', 'Vacation', 'OFF'];
const offToday = k => { const a = ((att[day] || {}).r || {})[k]; return a && OFF.includes(a.s); };
// stations already taken today by someone on this shift
const taken = new Set(); for (const [k, v] of Object.entries(tr)) if (onShift(k)) for (const [st, , t] of segOf(v)) if (!t) taken.add(String(st));
const done = [], skipped = [];
for (const [k, v] of Object.entries(pr)) {
  const e = emp[k]; if (!onShift(k) || !e.active) continue;
  if (segOf(tr[k]).length) continue;                                   // already placed today
  if (offToday(k)) { skipped.push(e.name + ' (off today)'); continue; }
  const g = segOf(v).filter(([, f]) => shift == '2nd' || (f || startOf(e)) < SPLIT);
  const last = g[g.length - 1]; if (!last) continue;
  const st = String(last[0]);
  if (taken.has(st)) { skipped.push(e.name + ' (' + st + ' already taken)'); continue; }
  tr[k] = { seg: [[st, '', '']], cf: prev }; taken.add(st); done.push(e.name + ' → ' + st);
}
today.ac = { ...(today.ac || {}), [shift]: prev };   // the app's own carry-over skips this shift now
fs.mkdirSync(path.join(repo, 'data/stn'), { recursive: true });
fs.writeFileSync(path.join(repo, stnFile), JSON.stringify(cur));
console.log(`${day} ${shift} shift: ${done.length} carried over from ${prev}` + (skipped.length ? `; skipped ${skipped.join(', ')}` : ''));
if (done.length) console.log('  ' + done.join('\n  '));
