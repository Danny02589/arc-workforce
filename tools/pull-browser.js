/* Run in a browser tab on https://arcbireports.e-arc.com/metabase/ (signed in through AI Scanning).
   Set window._from='YYYY-MM-DD' first (and window._prices=true for Hubble book prices from the ~225 MB manifest).
   Poll window._pstat until it starts with "done" or "err"; the result is window._gz (gzip+base64, decode with tools/unpack.js). */
window._pstat='running';window._gz='';
(async()=>{try{
 const from=window._from;if(!from)throw new Error('set window._from first');
 const toUtc=new Date(Date.now()+864e5).toISOString().slice(0,10);
 const parseCSV=t=>{const rows=[];let row=[],f='',q=false;for(let i=0;i<t.length;i++){const c=t[i];if(q){if(c=='"'){if(t[i+1]=='"'){f+='"';i++}else q=false}else f+=c}else if(c=='"')q=true;else if(c==','){row.push(f);f=''}else if(c=='\n'){row.push(f);rows.push(row);row=[];f=''}else if(c!='\r')f+=c}if(f||row.length){row.push(f);rows.push(row)}return rows};
 const splitLine=l=>{const r=[];let f='',q=false;for(let i=0;i<l.length;i++){const c=l[i];if(q){if(c=='"'){if(l[i+1]=='"'){f+='"';i++}else q=false}else f+=c}else if(c=='"')q=true;else if(c==','){r.push(f);f=''}else if(c!='\r')f+=c}r.push(f);return r};
 const mq=async(dash,dc,card,vals)=>{const d=await fetch('/metabase/api/dashboard/'+dash).then(r=>r.json());const m=d.dashcards.find(c=>c.id==dc);const params=[];for(const [slug,v] of Object.entries(vals)){const p=d.parameters.find(x=>x.slug==slug);const t=p&&m.parameter_mappings.find(x=>x.parameter_id==p.id)?.target;if(t)params.push({id:p.id,type:p.type,value:v,target:t})}return fetch(`/metabase/api/dashboard/${dash}/dashcard/${dc}/card/${card}/query/csv`,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({parameters:JSON.stringify(params)})}).then(r=>r.text())};
 const toObjs=t=>{const rows=parseCSV(t);const h=rows.shift()||[];return rows.filter(r=>r.length>1).map(r=>Object.fromEntries(h.map((k,j)=>[k,r[j]])))};
 // A scanner error is a scanner-caused QC result: Pages Missing, Weird or Image Quality.
 // Cutting errors, physical damage and handwriting are not the scanner's fault and are not counted.
 // A rejected book that QC moves to a rescan pallet (e.g. TXCA-RS01, status "103-104 missing, RS") drops off the QC Rejection Report;
 // it still counts as the scanner's QC error.
 const movedRS=r=>/-(QC)?RS\d*$/i.test(r['Pallet Number']||'')||/,\s*RS\s*$/i.test(r['Qc Book Status']||'');
 const scannerErr=s=>/missing|weird|image\s*quality/i.test(s||'')&&!/low\s*quality\s*original/i.test(s||'');
 // QC Rejection Reports (barcode -> status): Hubble (dashboard 46) and Egret (dashboard 60)
 const repMap=objs=>new Map(objs.filter(r=>r.ARC_BARCODE_ID).map(r=>[r.ARC_BARCODE_ID,r]));
 const rejH=repMap(toObjs(await mq(46,1110,1096,{location_id:['TXCA']})));
 if(!rejH.size)throw new Error('Hubble QC Rejection Report came back empty (session expired?)');
 const rejE=repMap(toObjs(await mq(60,1583,1535,{location_id:['TXCA']})));
 const rejA=repMap(toObjs(await mq(48,1173,1183,{location_id:['TXCA']})));
 const rows=[],seen=new Set(),cnt={},byIsbn={},qcList=[];
 // Cutting and inventory (indexing) by login: every book cut or inventoried since the day before `from` (late syncs land in
 // the next day's pull, since syncing updates ModifyDate). [c|i, project, barcode, login, UTC time, cutting error 0/1]
 const evFrom=new Date(Date.parse(from+'T00:00:00Z')-864e5).toISOString().slice(0,10),ev=[],evSeen=new Set();
 // pallets: books indexed / cut / scanned per work day (4 AM Central), for the Pallets and Productivity pages
 const PLD={},wdOf=s=>new Date(Date.parse(s.slice(0,19)+'Z')-10*3600e3).toISOString().slice(0,10),plSeen=new Set();
 const plAdd=(pl,P,k,t)=>{if(!pl||!t||t<evFrom||!/^((PR|HB|EG)-TXCA-\d{4}|TXCA-\d{4})$/.test(pl))return;const o=PLD[pl]||(PLD[pl]={p:P,d:{}}),d=wdOf(t),x=o.d[d]||(o.d[d]=[0,0,0]);x[k]++};
 // Central Scan Trace: Hubble 46/1720/1700, Press 51/1242/1250, Egret 60/1555/1562
 // Alpha: dashboard 48, trace 1133/1191, QC Rejection Report 1173/1183 (TXCA)
 for(const [P,dash,dc,card,rej] of [['H',46,1720,1700,rejH],['P',51,1242,1250,null],['E',60,1555,1562,rejE],['A',48,1133,1191,rejA]]){
  const objs=toObjs(await mq(dash,dc,card,{location_id:['TXCA'],operation_date:from+'~'+toUtc}));
  if(objs.length&&!('Scan Time' in objs[0]))throw new Error(P+' trace has no Scan Time column (session expired?)');
  cnt[P]=0;
  for(const r of objs){const st=r['Scan Station']||'',t=r['Scan Time']||'',bc=r['Arc Barcode ID']||'';
   if(bc&&!plSeen.has(P+bc)){plSeen.add(P+bc);const pl=(r['Pallet Number']||'').trim();plAdd(pl,P,0,r['Current Date Time']);plAdd(pl,P,1,r['Cut Date Time']);if(/TXCA/i.test(st))plAdd(pl,P,2,t)}
   if(bc){const cu=(r['Cut User']||'').trim().toUpperCase(),ct=r['Cut Date Time']||'',iu=(r['User Name']||'').trim().toUpperCase(),it=r['Current Date Time']||'';
    const cerr=/cut/i.test(r['Qc Book Status']||'')||!!(rej&&rej.has(bc)&&/cut/i.test(rej.get(bc).QC_BOOK_STATUS||''));
    if(cu&&ct>=evFrom&&!evSeen.has('c'+P+bc)){evSeen.add('c'+P+bc);ev.push(['c',P,bc,cu,ct.slice(0,16),cerr?1:0])}
    if(iu&&it>=evFrom&&!evSeen.has('i'+P+bc)){evSeen.add('i'+P+bc);ev.push(['i',P,bc,iu,it.slice(0,16),0])}}
   if(!/TXCA/i.test(st)||!t||!bc||t.slice(0,10)<from||seen.has(P+bc))continue;seen.add(P+bc);
   const qc=r['Qc Book Status']||'';
   // Press: from the trace status. Hubble/Egret: only once it is on that project's Rejection Report (or Image Quality in the trace).
   const fail=(/image\s*quality/i.test(qc)&&scannerErr(qc))||(P=='P'&&scannerErr(qc))||(rej&&rej.has(bc)&&scannerErr(rej.get(bc).QC_BOOK_STATUS))||(movedRS(r)&&scannerErr(qc));
   rows.push([P,st.replace(/^TXCA-?/i,''),t.slice(0,16),+r['Pages']||0,fail?1:0,0]);cnt[P]++;
   // details of each QC error for the app's Quality page: [project, station, scan time UTC, barcode, pallet, box, error, remark, QC user]
   if(fail){const j=(rej&&rej.get(bc))||{};qcList.push([P,st.replace(/^TXCA-?/i,''),t.slice(0,16),bc,r['Pallet Number']||j.PALLET_NUMBER||'',r['Box Number']||j.BOX_NUMBER||'',j.QC_BOOK_STATUS||qc,j.REMARKS||r['Remarks']||'',j.QC_USER||r['Qc User']||''])}
   if(P=='H'&&r['Isbn Number'])(byIsbn[r['Isbn Number']]=byIsbn[r['Isbn Number']]||[]).push(rows.length-1)}
  window._pstat='traces '+JSON.stringify(cnt)}
 // Location wise Progress (TXCA totals since the start): received, cut, scanned, uploaded, images. For the Planner.
 const prog={};for(const [P,dash,dc,card] of [['A',48,1139,1148],['H',46,1090,1093],['P',51,1271,1245],['E',60,1561,1551]]){try{const r=toObjs(await mq(dash,dc,card,{location_id:['TXCA']})).find(r=>r.LOCATION_ID=='TXCA');if(r)prog[P]=[+r.TOTAL_RECEIVED||0,+r.TOTAL_CUT||0,+r.TOTAL_SCANNED||0,+r.TOTAL_BOOKS_UPLOADED||0,+r.TOTAL_IMAGES_UPLOADED||0]}catch(e){}}
 let priced=0;
 if(window._prices){window._pstat='manifest download '+JSON.stringify(cnt);
  const man=await mq(46,1466,1449,{});const nl=man.indexOf('\n');const mh=splitLine(man.slice(0,nl));const ii=mh.indexOf('Isbn13'),pi=mh.indexOf('Price');
  if(ii>=0&&pi>=0){const pm={};let p=nl+1;while(p<man.length){let e=man.indexOf('\n',p);if(e<0)e=man.length;const line=man.slice(p,e);p=e+1;const f=line.indexOf('"')>=0?splitLine(line):line.split(',');if(byIsbn[f[ii]]){const v=parseFloat(f[pi]);if(!isNaN(v))(pm[f[ii]]=pm[f[ii]]||[]).push(v)}}
   for(const k in pm){const a=pm[k].sort((x,y)=>x-y);const med=a[Math.floor((a.length-1)/2)];for(const i of byIsbn[k]){rows[i][5]=med;priced++}}}}
 const base=Math.floor(Date.parse(from+'T00:00:00Z')/60000);
 const txt=from+'\n'+rows.map(r=>[r[0],r[1],Math.floor(Date.parse(r[2]+':00Z')/60000)-base,r[3],r[4],r[5]||''].join(',')).join('\n')+'\n#QC\n'+JSON.stringify(qcList)+'\n#CI\n'+JSON.stringify(ev)+'\n#PG\n'+JSON.stringify(prog)+'\n#PL\n'+JSON.stringify(PLD);
 const gz=await new Response(new Blob([txt]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
 let b='';const u=new Uint8Array(gz);for(let i=0;i<u.length;i+=0x8000)b+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));window._gz=btoa(b);
 window._pstat='done rows '+rows.length+' '+JSON.stringify(cnt)+' cut/inv '+ev.length+' priced '+priced+' rejH '+rejH.size+' rejE '+rejE.size+' b64 '+window._gz.length;
}catch(e){window._pstat='err '+e}})();
'started';
