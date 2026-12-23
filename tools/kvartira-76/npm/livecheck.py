# livecheck.py <folder> <build id>: wait for the build, then compare every file on the site with the local one
import sys,os,time,urllib.request as R
from concurrent.futures import ThreadPoolExecutor as T
U='https://southsideshanghai-star.github.io/SSS/kvartira-76/';D,B=sys.argv[1:3]
def get(p):
    for _ in range(3):
        try:return R.urlopen(U+p,timeout=60).read()
        except Exception as e:x=e;time.sleep(1)
    return str(x).encode()
t=time.time()
while time.time()-t<400 and f'content="{B}"'.encode() not in get('index.html?t=%d'%time.time()):time.sleep(5)
print('waited',int(time.time()-t),'s');F=[os.path.relpath(os.path.join(a,f),D) for a,_,c in os.walk(D) for f in c]
with T(8) as p:bad=[f for f,b in zip(F,p.map(get,F)) if b!=open(os.path.join(D,f),'rb').read()]
print(len(F),'files, different:',bad or 'none')
