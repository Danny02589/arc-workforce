# Rebuilds display.html from the storage adapter in index.html + tools/display-body.html
import re,os
d=os.path.dirname(os.path.abspath(__file__));root=os.path.dirname(d)
idx=open(os.path.join(root,'index.html')).read()
shim=re.findall(r'<script>(.*?)</script>',idx,re.S)[0]
body=open(os.path.join(d,'display-body.html')).read()
html=f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ARC Scanning floor</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700;800&display=swap" rel="stylesheet">
<script>{shim}</script></head><body>
{body}
</body></html>
'''
open(os.path.join(root,'display.html'),'w').write(html)
print('display.html',len(html))

# Cutting and inventory floor displays (cut.html, inv.html) from tools/ci-display-body.html
cbody=open(os.path.join(d,'ci-display-body.html')).read()
for kind,title in (('cut','ARC Cutting'),('inv','ARC Inventory')):
    h=html.replace('<title>ARC Scanning floor</title>','<title>'+title+'</title>').replace(body,cbody.replace('__KIND__',kind))
    open(os.path.join(root,kind+'.html'),'w').write(h)
    print(kind+'.html',len(h))
