/* Houston (TXWH) pull, run in an arcbireports.e-arc.com/metabase tab (after opening aiscanningadmin so the session is fresh).
   Set window._from='YYYY-MM-DD' (today, Central) first; only scans from 3 AM Central that day on are kept. Houston scans Project Alpha: dashboard 48,
   Central Scan Trace dashcard 1133 / card 1191, New QC Rejection Report dashcard 1173 / card 1183.
   Result: window._gz (gzip+base64 of "YYYY-MM-DD\n<station>,<half hour since UTC midnight>,<books>,<QC fails>,<pages>" then "\n#QC\n" and a JSON list of the QC errors), status in window._pstat.
   Then: node tools/hou-daily.js pull.b64 <houston-floor-data dir> */
window._pstat='running';window._gz='';
(async()=>{try{
 const from=window._from;if(!from)throw new Error('set window._from first');
 const toUtc=new Date(Date.now()+864e5).toISOString().slice(0,10);
 const parseCSV=t=>{const rows=[];let row=[],f='',q=false;for(let i=0;i<t.length;i++){const c=t[i];if(q){if(c=='"'){if(t[i+1]=='"'){f+='"';i++}else q=false}else f+=c}else if(c=='"')q=true;else if(c==','){row.push(f);f=''}else if(c=='\n'){row.push(f);rows.push(row);row=[];f=''}else if(c!='\r')f+=c}if(f||row.length){row.push(f);rows.push(row)}return rows};
 const mq=async(dash,dc,card,vals)=>{const d=await fetch('/metabase/api/dashboard/'+dash).then(r=>r.json());const m=d.dashcards.find(c=>c.id==dc);const params=[];for(const [slug,v] of Object.entries(vals)){const p=d.parameters.find(x=>x.slug==slug);const t=p&&m.parameter_mappings.find(x=>x.parameter_id==p.id)?.target;if(t)params.push({id:p.id,type:p.type,value:v,target:t})}return fetch(`/metabase/api/dashboard/${dash}/dashcard/${dc}/card/${card}/query/csv`,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({parameters:JSON.stringify(params)})}).then(r=>r.text())};
 const toObjs=t=>{const rows=parseCSV(t);const h=rows.shift()||[];return rows.filter(r=>r.length>1).map(r=>Object.fromEntries(h.map((k,j)=>[k,r[j]])))};
 // A rejected book that QC moves to a rescan pallet (e.g. TXCA-RS01, status "103-104 missing, RS") drops off the QC Rejection Report;
 // it still counts as the scanner's QC error.
 const movedRS=r=>/-(QC)?RS\d*$/i.test(r['Pallet Number']||'')||/,\s*RS\s*$/i.test(r['Qc Book Status']||'');
 const scannerErr=s=>/missing|weird|image\s*quality/i.test(s||'')&&!/low\s*quality\s*original/i.test(s||'');
 const rep=new Map(toObjs(await mq(48,1173,1183,{location_id:['TXWH']})).filter(r=>r.ARC_BARCODE_ID).map(r=>[r.ARC_BARCODE_ID,r]));
 if(!rep.size)throw new Error('Alpha QC Rejection Report came back empty (session expired?)');
 const objs=toObjs(await mq(48,1133,1191,{location_id:['TXWH'],operation_date:from+'~'+toUtc}));
 if(objs.length&&!('Scan Time' in objs[0]))throw new Error('trace has no Scan Time column (session expired?)');
 const rows=[],seen=new Set(),qcList=[];
 for(const r of objs){const t=r['Scan Time']||'',bc=r['Arc Barcode ID']||'';const sm=String(r['Scan Station']||'').match(/^T[XH]WH[-_ ]?(?:ST(?:ATION)?)?(\d{3})(?:\D|$)/i);
  if(!sm||!t||!bc||t<from+'T09:00'||seen.has(bc))continue;seen.add(bc);
  const qc=r['Qc Book Status']||'';const fail=(/image\s*quality/i.test(qc)&&scannerErr(qc))||(rep.has(bc)&&scannerErr(rep.get(bc).QC_BOOK_STATUS))||(movedRS(r)&&scannerErr(qc));
  rows.push(['A',sm[1],t.slice(0,16),+r['Pages']||0,fail?1:0]);
  // details of each QC error for the Houston QC page: [project, station, scan time UTC, barcode, pallet, box, error, remark, QC user]
  if(fail){const j=rep.get(bc)||{};qcList.push(['A',sm[1],t.slice(0,16),bc,r['Pallet Number']||j.PALLET_NUMBER||'',r['Box Number']||j.BOX_NUMBER||'',j.QC_BOOK_STATUS||qc,j.REMARKS||r['Remarks']||'',j.QC_USER||r['Qc User']||''])}}
 // Houston scans ~7,000 books a day, so books are grouped per station per half hour (all the display needs) to keep the transfer small.
 const base=Math.floor(Date.parse(from+'T00:00:00Z')/60000),agg={};
 for(const r of rows){const k=r[1]+','+Math.floor((Math.floor(Date.parse(r[2]+':00Z')/60000)-base)/30);const o=agg[k]||(agg[k]=[0,0,0]);o[0]++;o[1]+=r[4];o[2]+=r[3]}
 const txt=from+'\n'+Object.entries(agg).map(([k,[n,f,pg]])=>k+','+n+','+f+','+pg).join('\n')+'\n#QC\n'+JSON.stringify(qcList);
 const gz=await new Response(new Blob([txt]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
 let b='';const u=new Uint8Array(gz);for(let i=0;i<u.length;i+=0x8000)b+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));window._gz=btoa(b);
 window._pstat='done rows '+rows.length+' fails '+rows.filter(r=>r[4]).length+' rep '+rep.size+' b64 '+window._gz.length;
}catch(e){window._pstat='err '+e}})();
