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
body=R(body,"const PALL=['H','P','E'];","const PALL=['A'];")
body=R(body,"({H:'Hubble',P:'Press',E:'Egret'})[k]","({A:'Alpha'})[k]")
body,nsub=re.subn(r'  <div class="row"><span>Projects</span>.*?</div></div>\n','',body,count=1);assert nsub==1
body=R(body,'<script src="attrib.js"></script>\n','')
# Houston shifts: 1st 7:00 AM-3:30 PM, 2nd 3:00 PM-12:00 AM; scans from 3:00 PM count as 2nd shift. Updates at 5 past the hour.
body=R(body,"const SPLIT=870,","const SPLIT=900,")
body=R(body,"const FIRST_START=6;","const FIRST_START=7;")
body=R(body,"const SHOW_NAMES=true;","const SHOW_NAMES=false;")  # Houston has no roster yet
body=R(body,"const UPD_NOTE='Next update at half past',FIRST_UPD='7:30 AM';","const UPD_NOTE='Next update at 5 past the hour',FIRST_UPD='8:05 AM';")
body=R(body,'Scanning floor</h1>','Houston scanning floor</h1>')
body=R(body,".sh.E,.t.E,.r.E{--pc:#f1d36b}",".sh.E,.t.E,.r.E{--pc:#f1d36b}.sh.A,.t.A,.r.A{--pc:#a6dc5a}")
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
