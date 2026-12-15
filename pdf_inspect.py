import re,zlib
b=open(r"C:\Users\User\Downloads\Relay_Links_Reference.pdf","rb").read()
# map object number -> raw object body
objs={}
for m in re.finditer(rb'(\d+)\s+0\s+obj(.*?)endobj', b, re.S):
    objs[int(m.group(1))]=m.group(2)
pages=[]
for num,body in objs.items():
    if re.search(rb'/Type\s*/Page\b', body):
        cm=re.search(rb'/Contents\s+(\d+)\s+0\s+R', body)
        pages.append((num,int(cm.group(1)) if cm else None))
print('page objects',pages)
for p,c in pages:
    raw=objs.get(c,b'')
    stream=re.search(rb'stream\r?\n(.*?)\r?\nendstream', raw, re.S)
    data=stream.group(1) if stream else b''
    try:
        dec=zlib.decompress(data)
    except Exception:
        dec=data
    print('page',p,'content bytes',len(dec),'head',dec[:80])
