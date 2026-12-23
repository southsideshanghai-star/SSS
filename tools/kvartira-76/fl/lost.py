import pickle,numpy as np,geo,flat
from collections import defaultdict
G=pickle.load(open('cache/geo.pkl','rb'));flat.build();have=defaultdict(list)
for k in 'LVN':
    for p in G[k]:have[(p['m'],p['room'])].append((p['P'].min(0),p['P'].max(0)))
def area(p):
    P=p['P'];T=p['T'];return np.linalg.norm(np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]),axis=1).sum()/2
lost=[]
for p in geo.PARTS:
    mn,mx=p['P'].min(0),p['P'].max(0);tol=max(1e-3,.12*(mx-mn).max())
    ok=any(((a>=mn-1e-4)&(b<=mx+1e-4)).all() and (np.abs(a-mn).max()<tol*4) for a,b in have[(p['m'],p['room'])])
    if not ok:lost.append((area(p),p['m'],p['room'],np.round(mn,2).tolist(),np.round(mx,2).tolist()))
print(len(lost),'of',len(geo.PARTS));[print(round(a,4),*r) for a,*r in sorted(lost,reverse=True,key=lambda x:x[0])[:60]]
