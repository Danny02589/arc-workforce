#!/usr/bin/env node
/* Turns the compact gzip+base64 pull ("YYYY-MM-DD\nP,545,<min since UTC midnight>,<pages>,<fail>,<price>" lines)
   into the trace.json that tools/daily.js reads.  node tools/unpack.js pull.b64 trace.json */
const fs=require('fs'),zlib=require('zlib');
const [inp,out]=process.argv.slice(2);
const txt=zlib.gunzipSync(Buffer.from(fs.readFileSync(inp,'utf8').trim(),'base64')).toString();
const [main,rest]=txt.split('\n#QC\n');const [qcPart,ciRest]=(rest||'').split('\n#CI\n');const [ciPart,pgRest]=(ciRest||'').split('\n#PG\n');const [pgPart,plPart]=(pgRest||'').split('\n#PL\n');const qc=qcPart?JSON.parse(qcPart):[],ci=ciPart?JSON.parse(ciPart):[],prog=pgPart?JSON.parse(pgPart):null,pal=plPart?JSON.parse(plPart):null;
const [day,...lines]=main.split('\n');const base=Date.parse(day+'T00:00:00Z');const P={P:'Press',H:'Hubble',E:'Egret',A:'Alpha'};
const rows=lines.filter(Boolean).map(l=>{const [p,st,m,pg,f,pr]=l.split(',');return [P[p]||p,'TXCA-'+st,new Date(base+ +m*60000).toISOString().slice(0,16),+pg||0,'',+f?1:0,+pr||0,'']});
fs.writeFileSync(out,JSON.stringify({header:['Project','Scan Station','Scan Time','Pages','Qc Book Status','Rejected','Book Price','Arc Barcode ID'],rows,qc,ci,prog,pal}));
console.log(rows.length+' rows from '+day);
