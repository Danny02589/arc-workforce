#!/usr/bin/env node
/* node tools/hou-daily.js pull.b64 <houston-floor-data dir> [YYYY-MM-DD]
   Writes data/trc/<date>.json for the Houston display from tools/pull-houston.js output.
   Rows: [project, station, minute of the Central day (start of its half hour), pages (the half hour's total on its first row), QC fail 0/1, 0, ''] — the same shape as Austin's. */
process.env.TZ='America/Chicago';
const fs=require('fs'),path=require('path'),zlib=require('zlib');
const [inp,repo,want]=process.argv.slice(2);
const txt=zlib.gunzipSync(Buffer.from(fs.readFileSync(inp,'utf8').trim(),'base64')).toString();
const [main,qcPart]=txt.split('\n#QC\n');const qcIn=qcPart?JSON.parse(qcPart):[];
const [day,...lines]=main.split('\n');const base=Date.parse(day+'T00:00:00Z');
const ymd=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago'}).format(d);
const by={};
for(const l of lines.filter(Boolean)){const [st,blk,n,nf,npg]=l.split(',').map(Number);const t=new Date(base+blk*30*60000);
  for(let i=0;i<n;i++){const p='A',pg=i==0?(npg||0):0,f=i<nf?1:0;
  // work day runs 4 AM to 4 AM Central, like Austin
  const sh=new Date(t.getTime()-4*3600e3),d=ymd(sh);const min=t.getHours()*60+t.getMinutes()+(ymd(t)!==d?1440:0);
  (by[d]=by[d]||[]).push([p,String(st),min,pg,f,0,''])}}
const today=ymd(new Date(Date.now()-4*3600e3));const dates=want?[want]:Object.keys(by).filter(d=>d<=today).sort();
for(const d of dates){const rows=(by[d]||[]).sort((a,b)=>a[2]-b[2]);const p=path.join(repo,'data/trc/'+d+'.json');fs.mkdirSync(path.dirname(p),{recursive:true});
  // QC errors: [project, station, minute of the work day, barcode, pallet, box, error, remark, QC user]
  const qc=qcIn.map(q=>{const u=new Date(q[2]+':00Z'),w=new Date(u.getTime()-4*3600e3);return ymd(w)==d?[q[0],q[1],(ymd(u)!==d?1440:0)+u.getHours()*60+u.getMinutes(),...q.slice(3)]:null}).filter(Boolean);
  // A QC error stays counted once seen: a reject rescanned back into its box loses its QC status and leaves the
  // rejection report. Keep errors from the earlier pull and mark a book at the same station, nearest time, as failed.
  let prev=[];try{prev=(JSON.parse(fs.readFileSync(p,'utf8'))[d]||{}).qc||[]}catch(e){}
  const have=new Set(qc.map(q=>q[3]));let kept=0;
  for(const q of prev){if(have.has(q[3]))continue;qc.push(q);have.add(q[3]);kept++;
    let best=null;for(const r of rows)if(r[1]==q[1]&&!r[4]&&(!best||Math.abs(r[2]-q[2])<Math.abs(best[2]-q[2])))best=r;if(best)best[4]=1}
  if(kept)console.log(`${d}: ${kept} rescanned QC errors kept`);
  fs.writeFileSync(p,JSON.stringify({[d]:{date:d,rows,qc,files:['houston pull'],pulled:new Date().toISOString()}}));
  console.log(`${d}: ${rows.length} books, QC fails ${rows.filter(r=>r[4]).length} (1st ${rows.filter(r=>r[4]&&r[2]<900).length}, 2nd ${rows.filter(r=>r[4]&&r[2]>=900).length}), ${new Set(rows.map(r=>r[1])).size} stations`)}
