/* ARC Workforce production engine.
   Turns a Central Scan Trace into per-person daily totals using the station board.
   Used by the app (browser) and by the daily task (node: require('./attrib.js')). */
(function(root){
  const TZ='America/Chicago';
  const DAY_START=240;            // a work day runs 4:00 AM to 4:00 AM, like the punch import
  const SHIFT2=870;               // 2:30 PM: 1st shift owns scans before, 2nd shift after
  const pad=n=>String(n).padStart(2,'0');
  const MONTHS={january:1,february:2,march:3,april:4,may:5,june:6,july:7,august:8,september:9,october:10,november:11,december:12};

  // Wall-clock date and minute in Central time for a UTC instant
  const fmt=new Intl.DateTimeFormat('en-US',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function central(ms){const p={};fmt.formatToParts(new Date(ms)).forEach(x=>p[x.type]=x.value);return {d:p.year+'-'+p.month+'-'+p.day,m:(+p.hour)*60+(+p.minute)}}
  function addDay(d,n){const [y,m,dd]=d.split('-').map(Number);const t=new Date(Date.UTC(y,m-1,dd+n));return t.getUTCFullYear()+'-'+pad(t.getUTCMonth()+1)+'-'+pad(t.getUTCDate())}

  // Scan time → {d: work date, m: minutes since that date's midnight (can exceed 1440)}
  // Every trace format (API ISO, CSV/Excel export text, Excel serial) is in UTC; convert to Central.
  function utc(y,mo,d,h,mi){const c=central(Date.UTC(y,mo-1,d,h,mi));return work(c.d,c.m)}
  function when(v){
    if(v==null||v==='')return null;
    if(typeof v==='number'){const c=central(Math.round((v-25569)*864e5));return work(c.d,c.m)}
    const s=String(v).trim();let m;
    if((m=s.match(/^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::\d\d(?:\.\d+)?)?(Z|[+-]\d\d:?\d\d)?$/))){
      if(m[6]&&m[6]!='Z'){const c=central(Date.parse(s.replace(' ','T')));return work(c.d,c.m)}return utc(+m[1],+m[2],+m[3],+m[4],+m[5])}
    if((m=s.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),?\s+(\d{1,2}):(\d\d)(?::\d\d)?\s*([AaPp][Mm])$/))&&MONTHS[m[1].toLowerCase()]){
      let h=+m[4]%12;if(/p/i.test(m[6]))h+=12;return utc(+m[3],MONTHS[m[1].toLowerCase()],+m[2],h,+m[5])}
    if((m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2}):(\d\d)(?::\d\d)?\s*([AaPp][Mm])?$/))){
      let h=+m[4];if(m[6]){h%=12;if(/p/i.test(m[6]))h+=12}return utc(+m[3],+m[1],+m[2],h,+m[5])}
    return null}
  function work(d,min){return min<DAY_START?{d:addDay(d,-1),m:min+1440}:{d,m:min}}

  // Only scanner-caused results count: Pages Missing, Weird, Image Quality (not cutting errors, damage or handwriting).
  const isFail=(proj,status,rej)=>{const s=String(status||'');if(rej)return !s||(/missing|weird|image\s*quality/i.test(s)&&!/low\s*quality\s*original/i.test(s));
    if(/image\s*quality/i.test(s)&&!/low\s*quality\s*original/i.test(s))return true;
    return proj=='P'&&/missing|weird/i.test(s)}; // Hubble, Egret and Alpha fails come from their QC Rejection Reports

  // header: array of column names; rows: arrays. Returns {byDate:{date:[[proj,station,min,pages,fail,value,barcode]]}, skipped}
  function parseTrace(header,rows,opts){opts=opts||{};
    const col=re=>header.findIndex(h=>re.test(String(h).trim()));
    const cSt=col(/^scan\s*station$/i),cT=col(/^scan\s*time$/i),cPg=col(/^pages$/i),cQc=col(/qc\s*book\s*status|^qc\s*status$/i),
      cBc=col(/arc\s*barcode/i),cBox=col(/^box\s*number$/i),cPr=col(/book\s*price|^price$/i),cRj=col(/^rej(ected)?$/i),cPj=col(/^project$/i);
    if(cSt<0||cT<0)throw new Error('This file has no "Scan Station" and "Scan Time" columns. Export the Central Scan Trace.');
    const seen=new Map();let skipped=0;
    for(const r of rows){const stm=String(r[cSt]||'').match(/TXCA[-_ ]?(?:ST(?:ATION)?)?(\d{2,4})/i);if(!stm){skipped++;continue}
      const w=when(r[cT]);if(!w){skipped++;continue}
      const bc=String(cBc>=0?r[cBc]:'').trim(),box=String(cBox>=0?r[cBox]:'').trim();
      let proj=cPj>=0&&r[cPj]?(/^h/i.test(r[cPj])?'H':/^e/i.test(r[cPj])?'E':/^a/i.test(r[cPj])?'A':'P'):/^AL/i.test(bc||box)?'A':/^HB/i.test(bc||box)?'H':/^EG/i.test(bc||box)?'E':/^PR/i.test(bc||box)?'P':(opts.project||'P');
      const pg=parseInt(String(cPg>=0?r[cPg]:'').replace(/,/g,''))||0;
      const rej=cRj>=0&&/^(1|true|yes|y)$/i.test(String(r[cRj]).trim());
      const val=cPr>=0?parseFloat(String(r[cPr]).replace(/[$,]/g,''))||0:0;
      const row=[proj,stm[1],w.m,pg,isFail(proj,cQc>=0?r[cQc]:'',rej)?1:0,Math.round(val*100)/100,bc];
      seen.set(bc||(proj+stm[1]+w.d+w.m+Math.random()),{d:w.d,row})}
    const byDate={};for(const {d,row} of seen.values())(byDate[d]=byDate[d]||[]).push(row);
    for(const d in byDate)byDate[d].sort((a,b)=>a[2]-b[2]);
    return {byDate,skipped}}

  // stn: {empKey:{st,fr,st2,at} or {seg:[[st,fr,to],...]}} times "HH:MM"; emp: {empKey:{shift}}
  const toMin=t=>{if(!t)return null;const m=String(t).match(/^(\d{1,2}):(\d\d)/);if(!m)return null;let v=+m[1]*60+ +m[2];if(v<DAY_START)v+=1440;return v};
  function segments(stn,emp){const seg=[];
    for(const [k,a] of Object.entries(stn||{})){if(!a)continue;const e=emp[k]||{};
      const w0=e.shift=='2nd'?SHIFT2:DAY_START,w1=e.shift=='2nd'?DAY_START+1440:SHIFT2;
      // live assignments from the floor map: seg = [[station, from "HH:MM", to "HH:MM" or "" while still on it], ...]
      // live stations reset each shift: a 1st shift person's station ends at the shift change unless they were put on it
      // from 2:30 PM on (overtime); 2nd shift and overtime run to the end of the work day. Everything resets the next day.
      if(Array.isArray(a.seg)&&a.seg.length){for(const [st,f,t] of a.seg){if(!st)continue;const s0=toMin(f),e0=toMin(t),s=s0!=null?s0:w0;
        seg.push({k,st:String(st),s,e:e0!=null?e0:(e.shift!='2nd'&&s<SHIFT2?SHIFT2:DAY_START+1440),ex:s0!=null||e0!=null})}continue}
      if(!a.st)continue;
      const fr=toMin(a.fr),at=toMin(a.at);const s0=fr!=null?fr:w0;
      if(a.st2&&at!=null){seg.push({k,st:String(a.st),s:s0,e:at,ex:fr!=null});seg.push({k,st:String(a.st2),s:at,e:w1,ex:true})}
      else seg.push({k,st:String(a.st),s:s0,e:at!=null?at:w1,ex:fr!=null||at!=null})}
    return seg}

  // clock (optional): {empKey:[first punch, last punch or null]} in minutes of the work day. With it, scans from the other
  // shift on a one-person station only count for that person if the time clock shows they were here (KPIs screen).
  function attribute(rows,stn,emp,clock){
    const seg=segments(stn,emp);const by={},u={};
    const pick=(st,m)=>{let best=null;for(const s of seg)if(s.st==st&&m>=s.s&&m<s.e&&(!best||s.s>best.s||(s.s==best.s&&s.ex&&!best.ex)))best=s;
      if(best)return best;
      // outside every window but the station has exactly one person that day: give it to them (early start / stayed late)
      const own=[...new Set(seg.filter(s=>s.st==st).map(s=>s.k))];if(own.length!=1)return null;const mine=seg.filter(s=>s.st==st);
      if(clock&&!mine.some(s=>(s.s<SHIFT2)==(m<SHIFT2))){const c=clock[own[0]];const end=c&&(c[1]!=null?c[1]:Math.max(...mine.map(s=>s.s)));if(!c||m<c[0]||m>end)return null}
      return mine[0]};
    for(const [proj,st,m,pg,f,v] of rows){const s=pick(st,m);
      if(!s){const o=u[st]||(u[st]={n:0,pb:0,hb:0,eb:0,ab:0,fs:m,ls:m});o.n++;o[proj=='H'?'hb':proj=='E'?'eb':proj=='A'?'ab':'pb']++;o.fs=Math.min(o.fs,m);o.ls=Math.max(o.ls,m);continue}
      const o=by[s.k]||(by[s.k]={pb:0,hb:0,eb:0,ab:0,pg:0,f:0,v:0,fs:m,ls:m,sts:new Set()});
      o[proj=='H'?'hb':proj=='E'?'eb':proj=='A'?'ab':'pb']++;o.pg+=pg;o.f+=f;if(proj=='H')o.v+=v;o.fs=Math.min(o.fs,m);o.ls=Math.max(o.ls,m);o.sts.add(st)}
    const hm=m=>pad(Math.floor((m%1440)/60))+':'+pad(m%60);
    const r={};for(const [k,o] of Object.entries(by)){const span=o.ls-o.fs;const br=span>=240?60:span>=60?30:0;
      r[k]={pb:o.pb,hb:o.hb,eb:o.eb,ab:o.ab,pg:o.pg,f:o.f,v:Math.round(o.v*100)/100,m:Math.max(0,span-br),fs:hm(o.fs),ls:hm(o.ls),st:[...o.sts].join(',')}}
    const un={};for(const [st,o] of Object.entries(u))un[st]={n:o.n,pb:o.pb,hb:o.hb,eb:o.eb,ab:o.ab,fs:hm(o.fs),ls:hm(o.ls)};
    return {r,u:un,books:rows.length}}

  const api={parseTrace,attribute,when,TZ};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ARCPROD=api;
})(this);
