from architecture import *
import collections
rng=random.Random(211)
xx,zz=np.meshgrid((np.arange(W)+.5)*2.5-20,(np.arange(H)+.5)*2.5-10)
grid=np.zeros((H,W),dtype='u1')
def rectOf(p):
 a,b,c,d=p.bounds;u,v=cell(a,b);x,z=cell(c,d)
 return [max(0,u),max(0,v),min(W,x+1)-max(0,u),min(H,z+1)-max(0,v)]
def mask(p):
 S.prepare(p);return S.contains_xy(p,xx,zz)
def stamp(p,t):
 x,z,w,d=rectOf(p)
 if w*d>0 and w>0 and d>0:
  q=grid[z:z+d,x:x+w];q[S.contains_xy(p,xx[z:z+d,x:x+w],zz[z:z+d,x:x+w])]=t
roads=[];side=[];lanes=[];marks=[];axes=[]
for a,w,main,n,h in D['roads']:
 l=LineString(a)
 if not bounds.intersects(l):continue
 if l.length>600 and l.distance(bounds)>0:continue
 roads.append(l.buffer(w/2,quad_segs=3))
 if main:
  axes.append(l);lanes.append(l.buffer(w*.5+.41,quad_segs=3))
  if n=='Shota Rustaveli Avenue':
   for off in [-1.61,1.61]:
    sub=l.offset_curve(off)
    for i in np.arange(.4,sub.length-2.2,6.25):
     a1=sub.interpolate(i);a2=sub.interpolate(i+2.14)
     marks.append(LineString([a1,a2]).buffer(.103,cap_style=2))
paths=[LineString(a) for a in D['paths']]
road=S.union_all(roads).intersection(bounds).simplify(.205)
mainRoad=S.union_all(lanes).intersection(bounds).simplify(.154)
route=S.union_all(axes);S.prepare(road)
lawns=S.union_all([shape(p) for p in D['greens']]).intersection(bounds)
trail=S.union_all([l.buffer(1.229,quad_segs=2) for l in paths if l.intersects(bounds)]).intersection(bounds).simplify(.275)
walk=S.union_all([road.buffer(4.76,quad_segs=2),trail])
water=S.union_all([shape(p) for p in D['water']]).intersection(bounds)
surfaces=[(walk,.016,'dac5ad'),(lawns,.026,'879857'),(trail,.04,'e5ceb2'),(road.buffer(.375,quad_segs=2),.053,'f1d4ac'),(road,.065,'71777e'),(mainRoad,.078,'545e69'),(S.union_all(marks).intersection(bounds),.087,'e8d9ba'),(water,.105,'54a7a9')]
for z in range(-10,550,80):
 for x in range(-20,1820,80):
  m=Mesh();b=rect(x,z,x+80,z+80)
  m.box(x+40,z+40,-.48,80,80,.96,rng.choice(['c1aa95','c8b59e','c8b59e','c4b099']))
  for s,y,col in surfaces:
   if s.intersects(b):m.sheet(b.intersection(s),y,col)
  m.export('tile_%s_%s'%((x+20)//80,(z+10)//80),x+40,z+40,terrain=True)
print('terrain',len(instances),flush=True)
rmap=mask(mainRoad)
bw={};specials={'59151604','r1020718','65299828','r19590982','1299930496','r19640815','174296550','r19590971','56677915','1362020659','75312921','1185163208','r7108262','559446309','r14879364','r22206269','r14069191','25699483'}
allp=[]
for k,geom,n,h,d in D['houses']:
 p=shape(geom)
 if p.geom_type!='Polygon':p=max(parts(p),key=lambda q:q.area)
 if k in ['r19590982','1299930496']:h=8.36
 if k=='r1020718':h=19.64
 if k=='174296550':h=6.1
 if k=='59151604':h=13.87
 if k=='65299828':h=9
 if k=='r19640819':h=26
 if k=='r19640823':h=23
 if k=='44709683':h=25
 if k=='75312921':h=12.8
 if k=='1362020659':h=20
 if k=='r14879364':h=22.2
 h=h or rng.choice([7,8,10.5,12.74,14.21] if p.area>191 else [3.62,6.5,7.11])
 allp.append(p);stamp(p.buffer(.255),2)
 x,z=p.centroid.coords[0];key=(int((x+20)//80),int((z+10)//80))
 custom=k in specials
 m=Mesh() if custom else bw.setdefault(key,Mesh())
 color=rng.choice(['dba778','e0c09a','d4bb97','b68d74','e4c3a0','dcb197','d9be92','c8ac8c','dab28a','e7ccac'])
 if k=='r1020718':color='d6ad6a'
 elif k=='59151604':color='eaad56'
 elif k=='65299828':color=ivory
 elif k in ['r14879364','r22206269','1299930496','44709683']:color='7697a1' if k!='r14879364' else '87a8ae'
 elif k=='1185163208':color='b69577'
 roof=rng.choice(['805c51','8c6353','795d56','9e5644','985847','706e70','658087','7c8083','9e7561','a4614c'])
 if p.area>1220 or h>22:roof='818588'
 orig=p
 if k in ['59151604','174296550','65299828','r19640815','56677915']:
  cx,cz,ang={'59151604':(721.9,159.79,-.042),'174296550':(110.9,330.824,pi+.774),'65299828':(1151.12,150,.241),'r19640815':(919.4,165.62,-.031),'56677915':(1092,177.196,.232)}[k]
  p=p.intersection(S.affinity.rotate(rect(cx-65,cz-103,cx+65,cz),ang,origin=(cx,cz),use_radians=True))
 if k=='174296550':roof='847b68'
 m.walls(p,h,color);m.sheet(p,h,roof)
 if d<75 or p.area>490:
  trim=p.buffer(.237,join_style=2,mitre_limit=2).simplify(.32)
  m.walls(trim,h+.389,ivory,h-.239);m.sheet(trim,h+.389,'dcc1a4')
  if d<110 and h>9 and p.area>480 and k not in specials:
   a,b,c,d0=p.bounds
   for t in range(4):
    px=a+(.187+.19*t)*(c-a);pz=b+(.33 if t<2 else .693)*(d0-b)
    if p.contains(rect(px-1.644,pz-1.332,px+1.644,pz+1.332)):
     m.box(px,pz,h+.86,2.849,1.93,.905,'a09989')
     m.box(px,pz,h+1.409,2.907,1.991,.193,'77685d')
  inner=p.buffer(-.688,join_style=2).simplify(.32);m.sheet(inner,h+.413,roof)
 elif p.area>129:
  q=p.buffer(-.8,join_style=2).simplify(.686)
  m.walls(q,h+.572,roof,h);m.sheet(q,h+.572,roof)
 if p.geom_type=="Polygon" and d<51 and k not in ['174296550','59151604','65299828','r19590982','1299930496']:
  v=list(S.orient_polygons(p).exterior.coords)
  for (a,b),(u,v2) in zip(v,v[1:]):
   size=hypot(u-a,v2-b)
   if size<4.4 or route.distance(Point((u+a)*.5,(v2+b)*.5))>85:continue
   if k=='r1020718' and (b+v2)/2<295:continue
   m.frame(u,v2,math.atan2(b-v2,a-u))
   rows=max(1,min(12,round(h/3.77)))
   cols=max(1,round(size/3.472))
   floor=h/rows
   modern=k in ['559446309','r14879364','r22206269','44709683']
   for j in range(rows):
    y=(j+.519)*floor
    if modern:
     m.plane(size/2,.129,y,size,.73*floor,'335d6d')
     for i in range(cols):m.plane((i+.5)*size/cols,.15,y,.116,.73*floor,ivory)
    else:
     if j==0 or j==rows-1:m.plane(size/2,.074,(j+.932)*floor,size,.196,ivory)
     for i in range(cols):
      px=(i+.5)*size/cols;wx=.463*size/cols
      if j==0 and d<25 and k not in ['r1020718','25699483']:wx*=1.35
      if size>10 and d<26:m.plane(px,.118,y,wx+.281,floor*.669,'eccfa7')
      m.plane(px,.142,y,wx,floor*.567,rng.choice(['384956','4c5a63','564a45','3d4246']))
      if j==1 and i%2==0 and d<24 and k not in specials:m.box(px,.502,y-floor*.247,wx*1.2,1.12,.279,'473b35')
   m.frame()
 if custom:
  special(m,k)
  m.export('site_'+k,x,z,rect=rectOf(orig),osm=k,blocksSight=True)
for (i,j),m in bw.items():m.export('block_%d_%d'%(i,j),20+i*80,30+j*80,urban=True)
print('buildings',len(allp),flush=True)
houses=S.union_all(allp)
S.prepare(houses);stamp(water,1)
place('liberty',1657.08,348.97,0,.825,rect=rectOf(Point(1657,349).buffer(9)))
stamp(Point(1657,349).buffer(9),2)
# Planting follows the edges of the carriageways. Retain views across the main forecourts.
avoid=houses.buffer(1.25);S.prepare(avoid);S.prepare(mainRoad)
trees=[]
def tree(x,z,size=1):
 u,v=cell(x,z)
 if not(0<=u<W and 0<=v<H) or grid[v,u] or road.contains(Point(x,z)) or avoid.contains(Point(x,z)):return
 if any((x-a)**2+(z-b)**2<27 for a,b in trees):return
 if 1161<x<1246 and 231<z<291 or 711<x<734 and 164<z<190:return
 if 1620<x<1695 and 310<z<390:return
 trees.append((x,z));place('plane_tree',x,z,rng.randrange(360),round(size,3));grid[v,u]=2
for p in parts(mainRoad.buffer(3.079,quad_segs=3)):
 l=p.exterior
 for d in np.arange(2,l.length,12.1):
  x,z=l.interpolate(d).coords[0]
  if rng.random()>.088:tree(x,z,rng.uniform(.502,.779))
for p in parts(lawns):
 a,b,c,d=p.bounds
 for j in range(int(p.area/62)):
  x=rng.uniform(a,c);z=rng.uniform(b,d)
  if p.contains(Point(x,z)) and not trail.contains(Point(x,z)):tree(x,z,rng.uniform(.42,.824))
for i in range(800):
 x=rng.uniform(-17,1817);z=rng.uniform(-6,546)
 if route.distance(Point(x,z))>42:tree(x,z,rng.uniform(.358,.651))
for a,w,main,n,h in D['roads']:
 if not main:continue
 l=LineString(a)
 for u in np.arange(rng.uniform(5,50),l.length-9,58):
  x,z=l.interpolate(u).coords[0];xx1,zz1=l.interpolate(u+2).coords[0]
  ix,iz=cell(x,z)
  if not (2<=ix<W-2 and 2<=iz<H-2) or grid[iz,ix]:continue
  if n=='Freedom Square':continue
  k=rng.choice(['sedan','sedan','van','sedan','bus']);yaw=math.degrees(math.atan2(xx1-x,zz1-z));sc=.475 if k!='bus' else .426
  msk=S.affinity.rotate(rect(x-1.2,z-(5 if k=='bus' else 2.47),x+1.2,z+(5 if k=='bus' else 2.47)),-yaw)
  stamp(msk,2);place(k,x,z,yaw,sc,rect=rectOf(msk))
for p in parts(mainRoad.buffer(1.61)):
 l=p.exterior
 for d in np.arange(0,l.length,29):
  x,z=l.interpolate(d).coords[0];ix,iz=cell(x,z)
  if 0<=ix<W and 0<=iz<H and grid[iz,ix]==0 and not road.contains(Point(x,z)) and not avoid.contains(Point(x,z)):place('lamp',x,z,0,.594)
for p in parts(lawns):
 if p.distance(Point(1657,349))<30:continue
 l=p.exterior
 for s in np.arange(6,l.length,39):
  x,z=l.interpolate(s).coords[0];xx1,zz1=l.interpolate(s+1).coords[0];ix,iz=cell(x,z)
  if 0<=ix<W and 0<=iz<H and not grid[iz,ix] and not road.contains(Point(x,z)) and not avoid.contains(Point(x,z)):
   place('bench',x,z,-math.degrees(math.atan2(zz1-z,xx1-x)),.543);grid[iz,ix]=1
print(len(trees),'trees',len(instances),'instances',flush=True)
exec(Path('source/game.py').read_text())
