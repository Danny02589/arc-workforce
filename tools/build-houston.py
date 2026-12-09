# Builds the Houston (TXWH) floor display from the same code as Austin's display.html.
# python3 tools/build-houston.py <houston-floor repo dir>
import re,os,sys
d=os.path.dirname(os.path.abspath(__file__));root=os.path.dirname(d);out=sys.argv[1]
idx=open(os.path.join(root,'index.html')).read()
shim=re.findall(r'<script>(.*?)</script>',idx,re.S)[0]
body=open(os.path.join(d,'display-body.html')).read()
def R(s,a,b,n=1):
    assert s.count(a)==n,(a,s.count(a));return s.replace(a,b)
shim=R(shim,"const CFG_KEY='arcwf.cfg';","const CFG_KEY='hou.cfg';")
shim=R(shim,"repo:'arc-workforce-data'","repo:'houston-floor-data'")
body=R(body,"const KEY='arcwf.display.'+SCREEN;","const KEY='hou.display.'+SCREEN;")
body=R(body,"const PN={H:'Hubble',P:'Press',E:'Egret'},ORDER=['H','P','E'];","const PN={A:'Alpha'},ORDER=['A'];")
body=R(body,"({H:'Hubble',P:'Press',E:'Egret'}[CFG.project]||'')","({A:'Alpha'}[CFG.project]||'')")
body=re.sub(r'  <div class="row"><span>Project</span>.*?</div></div>\n','',body,count=1)
body=R(body,'<script src="attrib.js"></script>\n','')
body=R(body,'Scanning floor</h1>','Houston scanning floor</h1>')
body=R(body,".sh.E,.t.E,.r.E{--pc:#f1d36b}",".sh.E,.t.E,.r.E{--pc:#f1d36b}.sh.A,.t.A,.r.A{--pc:#a6dc5a}")
body=R(body,"CFG.project=(U.get('project')||'').toUpperCase().slice(0,1);","CFG.project='';")
body=body.replace("CFG,saved||{})","CFG,saved||{});CFG.project=''")
html=f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ARC Houston scanning floor</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700;800&display=swap" rel="stylesheet">
<script>{shim}</script></head><body>
{body}
</body></html>
'''
for n in ['index.html','display.html']:open(os.path.join(out,n),'w').write(html)
qb=open(os.path.join(d,'houston-qc-body.html')).read()
qhtml=f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Houston QC errors</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700;800&display=swap" rel="stylesheet">
<script>{shim}</script></head><body>
{qb}
</body></html>
'''
open(os.path.join(out,'qc.html'),'w').write(qhtml)
print('built',len(html))
