# land outlines for the map: finer near Georgia, coarser far away. usage: geo_build.py <workdir with land-10m.json> <toponyms data.json> <out>
import json,math,sys
wd,top,out=sys.argv[1:4]
def arcs(f):
    T=json.load(open(f)); s=T['transform']; A=[]
    for a in T['arcs']:
        x=y=0;p=[]
        for dx,dy in a: x+=dx;y+=dy;p.append((x*s['scale'][0]+s['translate'][0],y*s['scale'][1]+s['translate'][1]))
        A.append(p)
    R=[]
    for g in T['objects']['land']['geometries']:
        for poly in (g['arcs'] if g['type']=='MultiPolygon' else [g['arcs']]):
            for ring in poly:
                r=[]
                for i in ring:
                    q=A[i] if i>=0 else A[~i][::-1]; r+=q[1:] if r else q
                R.append(r)
    return R
def dist(lon,lat):
    a,b,c,d=map(math.radians,(42.1,43.6,lat,lon)); return 6371*math.acos(max(-1,min(1,math.sin(a)*math.sin(c)+math.cos(a)*math.cos(c)*math.cos(d-b))))
def simp(p):
    keep=[0]*len(p); keep[0]=keep[-1]=1; st=[(0,len(p)-1)]
    while st:
        a,b=st.pop(); x1,y1=p[a];x2,y2=p[b]; L=math.hypot(x2-x1,y2-y1); m=0;k=-1
        for i in range(a+1,b):
            x,y=p[i]; d=abs((y2-y1)*x-(x2-x1)*y+x2*y1-y2*x1)/L if L>1e-9 else math.hypot(x-x1,y-y1)
            t=d/max(.012,min(.5,(dist(x,y)-250)/6000))
            if t>m: m=t;k=i
        if m>1: keep[k]=1; st+=[(a,k),(k,b)]
    return [q for q,z in zip(p,keep) if z]
land=[]
for r in arcs(wd+'/land-10m.json'):
    if max(y for x,y in r)<-60: continue
    s=simp(r)
    if len(s)<4: continue
    xs=[x for x,y in s]; ys=[y for x,y in s]; d=min(dist(x,y) for x,y in s)
    if (max(xs)-min(xs))*(max(ys)-min(ys))<(.02 if d<1500 else 1.2): continue
    land.append([round(v,2) for q in s for v in q])
ge=[[v for q in r for v in q] for r in json.load(open(top,encoding='utf8'))['land']]
json.dump(dict(land=land,georgia=ge),open(out,'w'),separators=(',',':'))
print(len(land),sum(map(len,land))//2,[len(g)//2 for g in ge])
