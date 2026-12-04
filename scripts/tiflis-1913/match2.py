import sys,json,math,numpy as np
from scipy import optimize as opt
from scipy.spatial import cKDTree
S=sys.argv[1]
def dens(poly,step):
    out=[]
    for a,b in zip(poly[:-1],poly[1:]):
        n=max(1,int(math.dist(a,b)/step))
        for s in np.linspace(0,1,n,endpoint=False): out.append((a[0]+(b[0]-a[0])*s,a[1]+(b[1]-a[1])*s))
    out.append(poly[-1]); return np.array(out)
T=dens(json.load(open(S+'/trace.json')),15)
o=json.load(open(S+'/osm/osm.json',encoding='utf8'))
LAT0,LON0=41.70,44.80; kx=111320*math.cos(math.radians(LAT0)); ky=110574
segs=[]
for e in o['elements']:
    t=e.get('tags',{})
    if t.get('waterway')=='river' and t.get('name:en','').startswith('Mtk') or (t.get('waterway')=='river' and 'Mtkvari' in str(t.get('name:en'))):
        segs.append([((p['lon']-LON0)*kx,(p['lat']-LAT0)*ky) for p in e['geometry']])
O=np.vstack([dens(s,15) for s in segs])
O=O[(O[:,1]>-4500)&(O[:,1]<7000)]
print('trace pts',len(T),'osm pts',len(O))
tT=cKDTree(T)
def apply(p,P):
    if len(p)==4:
        s,th,tx,ty=p; c,sn=math.cos(th),math.sin(th)
        return np.c_[(c*P[:,0]+sn*P[:,1])/s+tx,(sn*P[:,0]-c*P[:,1])/s+ty]
    a=np.array(p).reshape(2,3); return P@a[:,:2].T+a[:,2]
def cost(p,tr=200):
    X=apply(p,O); d1,_=tT.query(X); 
    d2,_=cKDTree(X).query(T)
    # only osm pts that land within map frame count
    inside=(X[:,0]>0)&(X[:,0]<5907)&(X[:,1]>0)&(X[:,1]<5935)
    d1=np.where(inside,np.minimum(d1,tr),0)
    return (np.minimum(d2,tr)**2).mean()+ (d1**2).sum()/max(inside.sum(),1)
best=None
for s in np.linspace(0.8,1.8,21):
  for th in np.radians(np.arange(-30,31,3)):
    # anchor: Metekhi bridge osm -> trace (2420,3950)
    E,N=(44.80978-LON0)*kx,(41.69024-LAT0)*ky; c,sn=math.cos(th),math.sin(th)
    for dx in range(-600,601,150):
      for dy in range(-600,601,150):
        tx=2420+dx-(c*E+sn*N)/s; ty=3950+dy-(sn*E-c*N)/s
        v=cost((s,th,tx,ty))
        if best is None or v<best[0]: best=(v,(s,th,tx,ty))
print('grid',best[0],best[1][0],math.degrees(best[1][1]))
r=opt.minimize(cost,best[1],method='Nelder-Mead',options={'maxiter':5000,'xatol':1e-6,'fatol':1e-4})
for tr in (100,50): r=opt.minimize(lambda p:cost(p,tr),r.x,method='Nelder-Mead',options={'maxiter':5000})
s,th,tx,ty=r.x; print('sim: m/px %.4f rot %.2f deg rms %.1f px'%(s,math.degrees(th),math.sqrt(cost(r.x,50))))
# promote to affine
c,sn=math.cos(th),math.sin(th); a0=[c/s,sn/s,tx,sn/s,-c/s,ty]
r2=opt.minimize(lambda p:cost(p,50),a0,method='Nelder-Mead',options={'maxiter':20000,'xatol':1e-8,'fatol':1e-5})
r2=opt.minimize(lambda p:cost(p,50),r2.x,method='Powell')
print('affine rms %.1f px'%math.sqrt(cost(r2.x,50)), r2.x)
json.dump({'lat0':LAT0,'lon0':LON0,'kx':kx,'ky':ky,'sim':list(r.x),'aff':list(r2.x)},open(S+'/xf2.json','w'))
